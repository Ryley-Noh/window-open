// UI-9 — 발표 전 다듬기: AI 해설 v2·측정소 카드 꼬리·울산 앞바다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const read = (p) => readFileSync(root(p), 'utf8');
const json = (p) => JSON.parse(read(p));
const RULES = json('config/rules.json');

test('UI9-EXPL v2 — rules.json 경로와 구체 근거 지시가 연결됨', () => {
  assert.equal(RULES.explain.promptFile, 'data/prompt_explain.v2.txt');
  const p = read(RULES.explain.promptFile);
  assert.match(p, /window_advice/);
  assert.match(p, /top_facilities/);
  assert.match(p, /wind\.from_text/);
  assert.match(p, /level_pct/);
  assert.match(p, /정해진 JSON 형식으로만/);
});

test('UI9-STATION 꼬리 — 6칸 뒤 .tile-foot에 범례·측정 시각이 함께 있고, 빈 상태에는 만들지 않음', () => {
  const src = read('js/ui/cards.js');
  const css = read('css/style.css');
  assert.match(src, /const foot = el\('div', \{ class: 'tile-foot' \}/);
  assert.match(src, /foot\.append\(el\('ul', \{ class: 'grade-legend'/);
  assert.match(src, /if \(foot\.children\.length\) root\.append\(foot\)/);
  assert.doesNotMatch(src, /root\.append\(el\('ul', \{ class: 'grade-legend'/);
  assert.match(css, /\.tile-foot\s*\{[^}]*margin-top:\s*var\(--space-4\)[^}]*border-top:\s*1px solid var\(--line\)[^}]*padding-top:\s*var\(--space-3\)/s);
  assert.match(css, /\.grade-legend\s*\{[^}]*justify-content:\s*center[^}]*gap:\s*var\(--space-1\) 0/s);
});

const S = await load('js/core/sites.js');
const WS = need(S, 'withSea');
const sq = (west, south, east, north) => [
  { lat: south, lng: west }, { lat: south, lng: east },
  { lat: north, lng: east }, { lat: north, lng: west },
];
const inside = (p, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (((a.lat > p.lat) !== (b.lat > p.lat)) && p.lng < (b.lng - a.lng) * (p.lat - a.lat) / (b.lat - a.lat) + a.lng) hit = !hit;
  }
  return hit;
};

test('UI9-SEA withSea — 울산 경계와 동쪽 앞바다를 한 고리로 잇고 작은 조각은 제거', WS, () => {
  const city = sq(0, 0, 2, 4);
  const sea = sq(1.5, -1, 5, 5);
  const island = sq(3, 1, 3.2, 1.2);
  const out = S.mod.withSea([city, island], sea);
  assert.equal(out.failure, null);
  assert.equal(out.rings.length, 1);
  assert.ok(inside({ lat: 2, lng: 3 }, out.rings[0]), '바다 점이 구멍 안');
  assert.ok(inside({ lat: 2, lng: 1 }, out.rings[0]), '땅 점이 구멍 안');
  assert.ok(!inside({ lat: 4.5, lng: 1 }, out.rings[0]), '북쪽 이웃 땅이 구멍 밖');
});

test('UI9-SEA withSea — 교점이 0·1·3개면 원래 고리와 실패 사유를 반환', WS, () => {
  const city = sq(0, 0, 2, 4);
  for (const [sea, n] of [[sq(3, 0, 5, 4), 0], [
    [{ lat: 2, lng: 2 }, { lat: 5, lng: 5 }, { lat: 5, lng: 3 }], 1,
  ], [
    [{ lat: 1, lng: 0 }, { lat: 5, lng: 5 }, { lat: -1, lng: 5 }], 3,
  ]]) {
    const out = S.mod.withSea([city], sea);
    assert.deepEqual(out.rings, [city]);
    assert.equal(out.failure, `crossings=${n}`);
  }
});

// ---- UI-9 2-보완: 이어 붙이기 방향 버그(카드 2-보완 (2)·(4)) ----
// nonzero 감김 수(카카오 지도 채우기 규칙) — 0이면 구멍 밖
const winding = (p, ring) => {
  let w = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const side = (b.lng - a.lng) * (p.lat - a.lat) - (p.lng - a.lng) * (b.lat - a.lat);
    if (a.lat <= p.lat) { if (b.lat > p.lat && side > 0) w++; }
    else if (b.lat <= p.lat && side < 0) w--;
  }
  return w;
};
const segHit = (a, b, c, d) => {
  const o = (p, q, r) => Math.sign((q.lng - p.lng) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lng - p.lng));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
const selfCrossings = (ring) => {
  let n = 0;
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 0 && j === ring.length - 1) continue; // 이웃 변
      if (segHit(ring[i], ring[(i + 1) % ring.length], ring[j], ring[(j + 1) % ring.length])) n++;
    }
  }
  return n;
};
const same = (p, q) => Math.abs(p.lat - q.lat) < 1e-9 && Math.abs(p.lng - q.lng) < 1e-9;
// 고리 비교용: 같은 방향(반시계)으로 맞추고 가장 작은 점에서 시작
const norm = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p.lng * q.lat - q.lng * p.lat; }
  const r = a > 0 ? ring.slice() : ring.slice().reverse();
  let k = 0;
  r.forEach((p, i) => { if (p.lng < r[k].lng || (p.lng === r[k].lng && p.lat < r[k].lat)) k = i; });
  return [...r.slice(k), ...r.slice(0, k)].map((p) => [+p.lng.toFixed(9), +p.lat.toFixed(9)]);
};
// 동쪽 해안에 만(1~2.5 사이가 서쪽으로 파인 곳)이 있는 "울산", 앞바다는 만보다 서쪽(땅 안)에서 시작
const BAY_CITY = [
  { lat: 0, lng: 0 }, { lat: 0, lng: 2 }, { lat: 1.5, lng: 2 }, { lat: 2, lng: 1 },
  { lat: 2.5, lng: 2 }, { lat: 4, lng: 2 }, { lat: 4, lng: 0 },
];
// 북·남 변이 해안(동쪽 변 lng 2)을 가로지름 → 교점 (lat 0.5, lng 2)·(lat 3.5, lng 2)
const BAY_SEA = sq(0.5, 0.5, 5, 3.5);
const crossA = { lat: 0.5, lng: 2 }, crossB = { lat: 3.5, lng: 2 };
const combos = () => {
  const out = [];
  for (const c of [BAY_CITY, BAY_CITY.slice().reverse()]) for (const s of [BAY_SEA, BAY_SEA.slice().reverse()]) out.push([c, s]);
  return out;
};

test('UI9-SEA 2-보완 — 두 교점이 합친 고리에 각각 정확히 한 번', WS, () => {
  for (const [c, s] of combos()) {
    const out = S.mod.withSea([c], s);
    assert.equal(out.failure, null);
    const ring = out.rings[0];
    assert.equal(ring.filter((p) => same(p, crossA)).length, 1, '남쪽 교점 1번');
    assert.equal(ring.filter((p) => same(p, crossB)).length, 1, '북쪽 교점 1번');
  }
});

test('UI9-SEA 2-보완 — 바다·울산 고리 방향을 바꿔도 같은 결과', WS, () => {
  const [base, ...rest] = combos().map(([c, s]) => norm(S.mod.withSea([c], s).rings[0]));
  for (const r of rest) assert.deepEqual(r, base);
});

test('UI9-SEA 2-보완 — nonzero 감김 수: 만·땅 ±1, 이웃 땅 0, 자기 교차 없음', WS, () => {
  for (const [c, s] of combos()) {
    const ring = S.mod.withSea([c], s).rings[0];
    assert.equal(Math.abs(winding({ lat: 2, lng: 1.5 }, ring)), 1, '만(울산 밖·바다 안)');
    assert.equal(Math.abs(winding({ lat: 3, lng: 3.5 }, ring)), 1, '먼 앞바다');
    assert.equal(Math.abs(winding({ lat: 3.8, lng: 1 }, ring)), 1, '울산 땅(바다 북쪽 밖)');
    assert.equal(Math.abs(winding({ lat: 2, lng: 0.25 }, ring)), 1, '울산 땅(바다 밖)');
    assert.equal(Math.abs(winding({ lat: 1, lng: 0.75 }, ring)), 1, '울산 땅(바다 다각형 안)');
    assert.equal(winding({ lat: 4.5, lng: 1 }, ring), 0, '북쪽 이웃 땅');
    assert.equal(winding({ lat: -0.5, lng: 1 }, ring), 0, '남쪽 이웃 땅');
    assert.equal(winding({ lat: 0.25, lng: 3 }, ring), 0, '앞바다 남쪽 밖');
    assert.equal(winding({ lat: 2, lng: -0.5 }, ring), 0, '서쪽 이웃 땅');
    assert.equal(selfCrossings(ring), 0, '자기 교차 없음');
  }
});

test('UI9-SEA 2-보완 — rules.json 앞바다 꼭짓점은 카드 확정값 10개', () => {
  assert.deepEqual(RULES.text.ui.map.mask.sea, [
    { lat: 35.657, lng: 129.443 }, { lat: 35.64, lng: 129.42 }, { lat: 35.615, lng: 129.391 },
    { lat: 35.574, lng: 129.35 }, { lat: 35.501, lng: 129.334 }, { lat: 35.436, lng: 129.325 },
    { lat: 35.372, lng: 129.319 }, { lat: 35.335, lng: 129.31 }, { lat: 35.335, lng: 129.58 },
    { lat: 35.657, lng: 129.58 },
  ]);
});

test('UI9-SEA 설정·clamp — 앞바다 동쪽 끝까지 지도 이동 허용', () => {
  const u = RULES.text.ui.map;
  assert.equal(u.ulsanBox.east, u.mask.sea.reduce((m, p) => Math.max(m, p.lng), -Infinity));
  assert.ok(u.ulsanBox.east > 129.47);
  assert.equal(S.mod.clampToBox({ lat: 35.5, lng: 129.58 }, u.ulsanBox).lng, 129.58);
});
