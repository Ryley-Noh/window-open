// PRD 10.3 기상청 초단기실황 파서 — parseNcst(json) → { vec, wsd, baseDate, baseTime, nx, ny } (F-REAL, NCST-1~8)
// fixture: tests/fixtures/kma_ncst.sample.json (2026-11-29 08:00 울산 남구 nx 102, ny 84)
// 결정(F-REAL 2026-11-29): 결과 코드 ≠ "00"이면 오류를 던진다. VEC·WSD가 없거나 숫자가 아니면 null
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const ncstMod = await load('js/api/kmaNcst.js');
const N = ncstMod.mod || {};
const n = need(ncstMod, 'parseNcst');
const gradeMod = await load('js/core/grade.js');
const GR = gradeMod.mod || {};
const zoneMod = await load('js/core/zone.js');
const Z = zoneMod.mod || {};
const rulesMod = await load('js/core/rules.js');
const RL = rulesMod.mod || {};
const needAll = (...opts) => opts.find((o) => o.skip) ?? {};

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/kma_ncst.sample.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(FIXTURE);
const rows = (j) => j.response.body.items.item;
// 실제 fixture를 복사해 일부 행만 바꾼 입력
const without = (cat) => { const j = clone(); j.response.body.items.item = rows(j).filter((r) => r.category !== cat); return j; };
const withValue = (cat, v) => { const j = clone(); rows(j).find((r) => r.category === cat).obsrValue = v; return j; };

test('NCST-1 fixture → VEC 329, WSD 2.3, 20261129 0800, nx 102, ny 84', n, () => {
  assert.deepEqual(N.parseNcst(FIXTURE), { vec: 329, wsd: 2.3, baseDate: '20261129', baseTime: '0800', nx: 102, ny: 84 });
});

test('NCST-2 obsrValue 문자열 → 숫자', n, () => {
  const r = N.parseNcst(FIXTURE);
  assert.equal(typeof r.vec, 'number');
  assert.equal(typeof r.wsd, 'number');
});

test('NCST-3 VEC 행 없음 → vec null, wsd 유지', n, () => {
  const r = N.parseNcst(without('VEC'));
  assert.equal(r.vec, null);
  assert.equal(r.wsd, 2.3);
});

test('NCST-4 WSD 행 없음 → wsd null', n, () => {
  const r = N.parseNcst(without('WSD'));
  assert.equal(r.wsd, null);
  assert.equal(r.vec, 329);
});

test('NCST-5 obsrValue가 숫자가 아님("", "-", null) → null', n, () => {
  for (const v of ['', '-', null, '3.2m']) {
    assert.equal(N.parseNcst(withValue('VEC', v)).vec, null, `VEC ${JSON.stringify(v)}`);
    assert.equal(N.parseNcst(withValue('WSD', v)).wsd, null, `WSD ${JSON.stringify(v)}`);
  }
});

test('NCST-6 resultCode ≠ "00" → 오류', n, () => {
  const j = clone();
  j.response.header.resultCode = '03';
  j.response.header.resultMsg = 'NO_DATA';
  assert.throws(() => N.parseNcst(j), /03/);
});

test('NCST-7 items.item 빈 배열 → vec·wsd 모두 null (오류 아님)', n, () => {
  const j = clone();
  j.response.body.items.item = [];
  const r = N.parseNcst(j);
  assert.equal(r.vec, null);
  assert.equal(r.wsd, null);
});

test('NCST-8 연결: fixture → judge() 정상 / wsd null → judge()가 던짐(F-07 결정 B)', needAll(n, need(gradeMod, 'judge'), need(zoneMod, 'circleRing'), need(rulesMod, 'legacyHalfAngle')), () => {
  const home = { lat: 35.5285, lng: 129.3345 };
  const facilities = [{ id: 'A', name: 'A', rings: [Z.circleRing({ lat: 35.50, lng: 129.35 }, 1)], levelPct: 50 }];
  const base = { facilities, home, stagnation: null, station: { ok: true, grades: {} }, radiusKm: 10 };
  const w = N.parseNcst(FIXTURE);
  assert.doesNotThrow(() => GR.judge({ ...base, wind: { vec: w.vec, wsd: w.wsd }, phi: RL.legacyHalfAngle(w.wsd) }));
  const miss = N.parseNcst(without('WSD'));
  assert.throws(() => GR.judge({ ...base, wind: { vec: miss.vec, wsd: miss.wsd }, phi: null }));
});

// F-LIVE 1시간 전 정시로 다시 부를지 (PRD 10.3, 12/03 사람 결정 S1-B)
// 받은 행 0 또는 JSON resultCode 오류(22 한도·30 미등록 키 제외)일 때만 true. xml·network·timeout·http·parse는 false
// 정시 직후 실제 응답 모양이 확인되면 그 코드만 남기도록 좁힌다(보고서 "미룬 것")
test('LIVE-2h 실황 대체 시각 조건 — empty·resultCode(22·30 제외)만 true', need(ncstMod, 'shouldTryEarlierBase'), () => {
  for (const e of [{ kind: 'empty' }, { kind: 'resultCode', code: '03' }, { kind: 'resultCode', code: '10' }, { kind: 'resultCode', code: null }]) {
    assert.equal(N.shouldTryEarlierBase(e), true, JSON.stringify(e));
  }
  for (const e of [{ kind: 'resultCode', code: '22' }, { kind: 'resultCode', code: '30' },
    { kind: 'xml', code: '03' }, { kind: 'xml', code: '30' }, { kind: 'network' }, { kind: 'timeout' }, { kind: 'http' }, { kind: 'parse' },
    { kind: 'noKey' }, null, new Error('x')]) {
    assert.equal(N.shouldTryEarlierBase(e), false, JSON.stringify(e));
  }
});
