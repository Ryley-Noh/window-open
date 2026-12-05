// F-27 검토 반영(12/4) — 동시 실행 제한기(js/util/limit.js)와 브이월드 조회 중단 규칙(js/api/vworld.js, PRD v0.8.4 10.2.8)
// JSONP(script 삽입)는 node에서 돌릴 수 없으므로 fetchComplexParcels의 request 주입점에 가짜 응답 함수를 넘긴다.
// 가짜 응답은 docs/api-facts.md 11절(✅) 모양만 흉내 낸다 — 실제 필지·좌표·키는 없다(약관 제19조 ⑥).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const l = await load('js/util/limit.js');
const v = await load('js/api/vworld.js');
const L = l.mod || {};
const V = v.mod || {};

const tickMs = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 제한기 ----------
test('createLimiter: 동시에 n개까지만, 결과는 각자 돌려받음', need(l, 'createLimiter'), async () => {
  const run = L.createLimiter(2);
  let active = 0, peak = 0;
  const job = (x) => run(async () => { active++; peak = Math.max(peak, active); await tickMs(5); active--; return x * 10; });
  const out = await Promise.all([1, 2, 3, 4, 5].map(job));
  assert.deepEqual(out, [10, 20, 30, 40, 50]);
  assert.equal(peak, 2);
});

test('createLimiter: 실패한 작업이 자리를 막지 않음(다음 작업 계속), 동기 throw도 거부로', need(l, 'createLimiter'), async () => {
  const run = L.createLimiter(1);
  const r = await Promise.allSettled([
    run(async () => { throw new Error('a'); }),
    run(() => { throw new Error('b'); }),
    run(async () => 'ok'),
  ]);
  assert.deepEqual(r.map((x) => x.status), ['rejected', 'rejected', 'fulfilled']);
  assert.equal(r[2].value, 'ok');
});

test('createLimiter: n이 1 이상 정수가 아니면 오류', need(l, 'createLimiter'), () => {
  assert.throws(() => L.createLimiter(0), TypeError);
  assert.throws(() => L.createLimiter(1.5), TypeError);
});

// ---------- 조회 중단 (검토 B1) ----------
const PARAMS = { tile_km: 1.4, max_pages: 3, timeout_ms: 8000, concurrency: 1 };
// 단지 A(경도 128.0)·B(경도 129.0), 각각 2×2 = 타일 4개
const A = { site_id: 'test-a', label: '가짜 A', members: ['가짜A'], center: { lat: 34.0, lng: 128.0 }, grid: 2 };
const B = { site_id: 'test-b', label: '가짜 B', members: ['가짜B'], center: { lat: 34.0, lng: 129.0 }, grid: 2 };
const feature = (id) => ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [] }, properties: { pnu: `TEST${id}`, jibun: `${id}장` } });
const ok = (page, total, feats) => ({ response: { status: 'OK', page: { current: String(page), total: String(total), size: '1000' }, result: { featureCollection: { features: feats } } } });
const err = (code) => ({ response: { status: 'ERROR', error: { level: '1', code, text: '가짜 오류 문장' } } });
// 요청 URL → 어느 단지·몇 쪽인지
const who = (url) => {
  const q = new URL(url).searchParams;
  const lng = Number(q.get('geomFilter').slice(4).split(',')[0]);
  return { complex: lng < 128.5 ? 'A' : 'B', page: Number(q.get('page')), key: q.get('key') };
};
const fetchAll = (request) => V.fetchComplexParcels([A, B], { key: 'TESTKEY', domain: 'http://127.0.0.1:5500', params: PARAMS, request });

test('B1 정상: 단지마다 타일 4개를 모두 받고 쪽을 이어 붙임(page.total 2)', need(v, 'fetchComplexParcels'), async () => {
  let n = 0;
  const out = await fetchAll(async (url) => { const w = who(url); n++; return ok(w.page, 2, [feature(n)]); });
  assert.equal(out.calls, 16); // 단지 2 × 타일 4 × 2쪽
  assert.equal(out.stopped, null);
  assert.deepEqual(out.results.map((r) => [r.ok, r.features.length]), [[true, 8], [true, 8]]);
});

test('B1 한 단지의 타일이 실패하면 그 단지의 남은 타일은 보내지 않고, 다른 단지는 계속', need(v, 'fetchComplexParcels'), async () => {
  const seen = { A: 0, B: 0 };
  const out = await fetchAll(async (url) => {
    const w = who(url);
    seen[w.complex]++;
    if (w.complex === 'A') { const e = new Error('시간 초과'); e.code = 'TIMEOUT'; throw e; }
    return ok(1, 1, [feature(seen.B)]);
  });
  assert.equal(seen.A, 1); // 첫 타일만 보내고 멈춤
  assert.equal(seen.B, 4);
  assert.equal(out.calls, 5);
  assert.equal(out.stopped, null);
  assert.deepEqual(out.results.map((r) => r.ok), [false, true]);
  assert.equal(out.results[0].code, 'TIMEOUT');
});

test('B1 키·도메인 오류(INCORRECT_KEY)면 모든 단지가 남은 요청을 보내지 않음, 오류 문장·키는 결과에 없음', need(v, 'fetchComplexParcels'), async () => {
  let calls = 0;
  const out = await fetchAll(async () => { calls++; return err('INCORRECT_KEY'); });
  assert.equal(calls, 1);
  assert.equal(out.calls, 1);
  assert.equal(out.stopped, 'INCORRECT_KEY');
  assert.deepEqual(out.results.map((r) => [r.ok, r.code]), [[false, 'INCORRECT_KEY'], [false, 'INCORRECT_KEY']]);
  const text = JSON.stringify(out);
  assert.ok(!text.includes('TESTKEY') && !text.includes('가짜 오류 문장'));
});

test('B1 max_pages를 넘는 타일 → 그 단지 전체 실패(TOO_MANY_PAGES), 남은 타일은 안 보냄', need(v, 'fetchComplexParcels'), async () => {
  const seen = { A: 0, B: 0 };
  const out = await fetchAll(async (url) => {
    const w = who(url);
    seen[w.complex]++;
    return w.complex === 'A' ? ok(w.page, 99, [feature(w.page)]) : ok(1, 1, []);
  });
  assert.equal(seen.A, PARAMS.max_pages); // 첫 타일에서 3쪽 받고 4쪽째에서 멈춤
  assert.equal(out.results[0].code, 'TOO_MANY_PAGES');
  assert.equal(out.results[1].ok, true);
});

test('재확인 1 타일을 모두 받은 단지는 다른 단지의 전체 중단(OVER_REQUEST_LIMIT) 뒤에도 성공으로 남음', need(v, 'fetchComplexParcels'), async () => {
  // concurrency 1: A의 타일 4개가 먼저 끝나고, B의 첫 요청이 한도 오류 → 전체 중단
  const seen = { A: 0, B: 0 };
  const out = await fetchAll(async (url) => {
    const w = who(url);
    seen[w.complex]++;
    return w.complex === 'A' ? ok(1, 1, [feature(seen.A)]) : err('OVER_REQUEST_LIMIT');
  });
  assert.equal(out.stopped, 'OVER_REQUEST_LIMIT');
  assert.deepEqual([seen.A, seen.B], [4, 1]);
  assert.equal(out.results[0].ok, true);
  assert.equal(out.results[0].features.length, 4);
  assert.deepEqual([out.results[1].ok, out.results[1].code], [false, 'OVER_REQUEST_LIMIT']);
});

test('재확인 1 전체 중단 때문에 타일을 다 못 받은 단지는 실패(부분 결과로 구역을 만들지 않음)', need(v, 'fetchComplexParcels'), async () => {
  // A의 둘째 타일에서 한도 오류 → A 실패, B는 보내지 않음
  let n = 0;
  const out = await fetchAll(async () => { n++; return n === 2 ? err('OVER_REQUEST_LIMIT') : ok(1, 1, [feature(n)]); });
  assert.equal(n, 2);
  assert.deepEqual(out.results.map((r) => [r.ok, r.code]), [[false, 'OVER_REQUEST_LIMIT'], [false, 'OVER_REQUEST_LIMIT']]);
});
