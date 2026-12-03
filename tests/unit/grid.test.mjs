// F-28c 판정 숫자 조합 시험 (GRID-1~6)
// 카드: tasks/F-28c.md — E(인접 여유각)·D(거리 구간)·G(등급 경계)를 선택 인자로만 받고, 인자가 없으면 지금 상수 그대로.
// 조합 계산은 (나) 점만: 시간 × 측정소 × 사업장 점의 φ·Δ·거리를 한 번 구해 두고 점수·등급만 다시 매긴다.
// fixture: none (합성 입력 — 판정 경로가 runValidationRows와 같은지 보는 테스트라 실제 응답이 필요 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need, CFG_V06 } from './_helpers.mjs';
import { destination } from '../../js/core/geo.js';

const rulesMod = await load('js/core/rules.js');
const R = rulesMod.mod || {};
const gradeMod = await load('js/core/grade.js');
const GR = gradeMod.mod || {};
const vMod = await load('tools/lib/validate-core.js');
const V = vMod.mod || {};

const HOME = { lat: 35.5, lng: 129.3 };
const ring = (p) => [p];

// ---------- GRID-1 ----------
test('GRID-1 인자가 없으면 scoreFacility·judge 결과가 지금 상수와 같음, 지금 값 export', () => {
  assert.deepEqual(R.SCORE_DEFAULTS, { adjacentExtraDeg: 30, distKm: [5, 10, 10] });
  assert.deepEqual(GR.GRADE_DEFAULTS, { high: 6, mid: 3 });
  assert.ok(Object.isFrozen(R.SCORE_DEFAULTS) && Object.isFrozen(R.SCORE_DEFAULTS.distKm), 'SCORE_DEFAULTS는 고정');
  assert.ok(Object.isFrozen(GR.GRADE_DEFAULTS), 'GRADE_DEFAULTS는 고정');
  // 거리·각도·φ·배출 수준 격자 — 인자 없음 = 지금 값을 명시한 인자
  for (const d of [0, 2.5, 3, 3.01, 5, 5.01, 7, 7.01, 10, 10.01]) {
    for (const delta of [0, 30, 45, 60, 75, 90, 120]) {
      for (const phi of [22.5, 30, 45, 60]) {
        for (const p of [null, 10, 50, 80]) {
          const input = { distanceKm: d, deltaDeg: delta, phi, levelPct: p };
          assert.deepEqual(R.scoreFacility(input), R.scoreFacility(input, R.SCORE_DEFAULTS), JSON.stringify(input));
          assert.deepEqual(R.scoreFacility(input), R.scoreFacility(input, {}), JSON.stringify(input));
        }
      }
    }
  }
  // judge: 북쪽 2km 점 사업장, 북풍(VEC 0) → 일치 3 + 거리 3 = 6 높음
  const facilities = [{ id: 0, name: null, levelPct: null, rings: [ring(destination(HOME, 0, 2))] }];
  const args = { facilities, home: HOME, wind: { vec: 0, wsd: 4 }, phi: 30, stagnation: null, station: null, radiusKm: 10 };
  const a = GR.judge(args);
  assert.equal(a.total, 6);
  assert.equal(a.grade, '높음');
  assert.deepEqual(GR.judge({ ...args, gradeBounds: GR.GRADE_DEFAULTS }), a);
});

// ---------- GRID-2 ----------
test('GRID-2 E·D·G 인자를 주면 경계값에서 점수·등급이 바뀜', need(gradeMod, 'gradeOf', 'judge'), () => {
  const s = (input, opts) => R.scoreFacility({ levelPct: null, ...input }, opts);
  // D: 2.5km — 지금(5/10/10) 3점, 2/5/10이면 2점
  assert.equal(s({ distanceKm: 2.5, deltaDeg: 10, phi: 30 }).dist, 3);
  assert.equal(s({ distanceKm: 2.5, deltaDeg: 10, phi: 30 }, { distKm: [2, 5, 10] }).dist, 2);
  // D: 9km — 지금(5/10/10) 2점, 옛 값 3/7/10이면 1점. 10.01km는 어느 쪽이든 0점
  assert.equal(s({ distanceKm: 9, deltaDeg: 10, phi: 30 }).dist, 2);
  assert.equal(s({ distanceKm: 9, deltaDeg: 10, phi: 30 }, { distKm: [3, 7, 10] }).dist, 1);
  assert.equal(s({ distanceKm: 9, deltaDeg: 10, phi: 30 }, { distKm: [5, 10, 10] }).dist, 2);
  assert.equal(s({ distanceKm: 10.01, deltaDeg: 10, phi: 30 }, { distKm: [5, 10, 10] }).dist, 0);
  // D 경계 포함(≤): 4/8/10에서 4km → 3점, 8km → 2점
  assert.equal(s({ distanceKm: 4, deltaDeg: 10, phi: 30 }, { distKm: [4, 8, 10] }).dist, 3);
  assert.equal(s({ distanceKm: 8, deltaDeg: 10, phi: 30 }, { distKm: [4, 8, 10] }).dist, 2);
  // E: Δ 50°, φ 30° — 지금(30) 인접 1, E 15면 제외(50 > 45), E 0이면 제외, E 45면 인접. 경계 Δ = φ + E는 인접(≤)
  assert.equal(s({ distanceKm: 2, deltaDeg: 50, phi: 30 }).align, 1);
  assert.equal(s({ distanceKm: 2, deltaDeg: 50, phi: 30 }, { adjacentExtraDeg: 15 }).excluded, true);
  assert.equal(s({ distanceKm: 2, deltaDeg: 50, phi: 30 }, { adjacentExtraDeg: 0 }).excluded, true);
  assert.equal(s({ distanceKm: 2, deltaDeg: 50, phi: 30 }, { adjacentExtraDeg: 45 }).align, 1);
  assert.equal(s({ distanceKm: 2, deltaDeg: 45, phi: 30 }, { adjacentExtraDeg: 15 }).align, 1);
  // E 0이어도 Δ ≤ φ면 일치 3
  assert.equal(s({ distanceKm: 2, deltaDeg: 30, phi: 30 }, { adjacentExtraDeg: 0 }).align, 3);
  // E·D만 바꾸고 나머지는 지금 값
  assert.equal(s({ distanceKm: 5, deltaDeg: 50, phi: 30 }, { adjacentExtraDeg: 45 }).dist, 3);
  // G: gradeOf
  assert.equal(GR.gradeOf(5), '보통');
  assert.equal(GR.gradeOf(5, { high: 5, mid: 2 }), '높음');
  assert.equal(GR.gradeOf(2), '낮음');
  assert.equal(GR.gradeOf(2, { high: 5, mid: 2 }), '보통');
  assert.equal(GR.gradeOf(6, { high: 7, mid: 4 }), '보통');
  assert.equal(GR.gradeOf(3, { high: 6, mid: 4 }), '낮음');
  // G: judge — T = 6은 지금 높음, 7/4면 보통. 점수(total)는 그대로
  const facilities = [{ id: 0, name: null, levelPct: null, rings: [ring(destination(HOME, 0, 2))] }];
  const args = { facilities, home: HOME, wind: { vec: 0, wsd: 4 }, phi: 30, stagnation: null, station: null, radiusKm: 10 };
  const r = GR.judge({ ...args, gradeBounds: { high: 7, mid: 4 } });
  assert.equal(r.total, 6);
  assert.equal(r.grade, '보통');
});

// ---------- 합성 입력 (GRID-3·6) ----------
const pad2 = (n) => String(n).padStart(2, '0');
const keyOf = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:00`; };
const akDateOf = (ms) => {
  const d = new Date(ms);
  if (d.getUTCHours() === 0) { const p = new Date(ms - 86400000); return `${p.getUTCFullYear()}-${pad2(p.getUTCMonth() + 1)}-${pad2(p.getUTCDate())} 24`; }
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}`;
};
const WD = ['20', '50', '70', '90', '110', '140', '160', '180', '200', '230', '250', '270', '290', '320', '340', '360'];
const WS = ['0.8', '1.5', '2.5', '4'];
const CLOUD = ['0', '7', '10'];
const ST2 = [
  { name: '가상1', lat: HOME.lat, lng: HOME.lng },
  { name: '가상2', ...destination(HOME, 90, 3) },
];
// 2023-11-01 01:00부터 120일: 11월(홀)·12월(짝)·1월(홀)·2월(짝), 2023·2024 두 해. 정온·결측 몇 시간 섞음
function synthGrid() {
  const start = Date.UTC(2023, 10, 1, 1);
  const hours = 24 * 120;
  const asosRows = [], akRows = [];
  for (let i = 0; i < hours; i++) {
    const ms = start + i * 3600000;
    const calm = i % 97 === 0;
    asosRows.push({
      '일시': keyOf(ms), '풍속(m/s)': calm ? '0.2' : WS[(i >> 4) % WS.length], '풍속 QC플래그': '',
      '풍향(16방위)': calm ? '0' : WD[(i * 7) % WD.length], '풍향 QC플래그': '', '전운량(10분위)': CLOUD[i % CLOUD.length],
    });
    for (const [k, st] of ST2.entries()) {
      const v = i % 211 === 0 ? '' : String((((i * (37 + k * 11)) % 100) + 1) / 10000);
      akRows.push({ '날짜': akDateOf(ms), '측정소명': st.name, '아황산가스': v });
    }
  }
  return { asosRows, akRows };
}
// 사업장 점 6곳(반경 안 5곳 + 반경 밖 1곳): 2km 북, 2.5km 북북동, 5km 동, 8km 남서, 9.5km 서, 12km 남
const FAC = { facilities: [
  [0, 2], [22.5, 2.5], [90, 5], [225, 8], [270, 9.5], [180, 12],
].map(([b, km], i) => { const p = destination(HOME, b, km); return { tms_name: `f${i}`, grade: 'B', shapes: [{ type: 'circle', lat: p.lat, lng: p.lng, r_km: 1 }] }; }) };
const SYN_RULES = { ...CFG_V06, version: 'test' };
const SMALL = { E: [0, 30], D: [[3, 7, 10], [5, 10, 10]], G: [[5, 2], [6, 3]] };

// ---------- GRID-3 ----------
test('GRID-3 캐시 + 다시 매기기의 지금 값 조합 = runValidationRows (나)·v0.6 등급표(측정소별·합산·연도별)',
  need(vMod, 'runValidationRows', 'runGridRows'), async () => {
    const input = synthGrid();
    const common = { ...input, facilitiesJson: FAC, rulesCfg: SYN_RULES, stations: ST2, radiusKm: 10, generatedAt: 'test', batch: 'L-3y' };
    const base = await V.runValidationRows({ ...common, offsets: [] });
    const g = await V.runGridRows({ ...common, candidates: SMALL });
    assert.equal(g.combos.length, 2 * 2 * 2);
    const cur = g.combos.find((c) => c.id === g.current.id);
    assert.ok(cur, '지금 값 조합이 있음');
    assert.deepEqual([cur.E, cur.D, cur.G], [30, [5, 10, 10], [6, 3]]);
    for (const part of ['all', 'even', 'odd']) {
      assert.deepEqual(cur.pooled[part], base.pooled['b-v0.6'][part], `합산 ${part}`);
    }
    for (const s of base.stations) {
      const gs = g.stations.find((x) => x.name === s.name);
      assert.equal(gs.usedHours, s.usedHours);
      for (const part of ['all', 'even', 'odd']) {
        assert.deepEqual(gs.tables[cur.id][part], s.tables['b-v0.6'][part], `${s.name} ${part}`);
      }
    }
    assert.deepEqual(Object.keys(cur.years).sort(), Object.keys(base.pooledYearly).sort());
    for (const y of Object.keys(base.pooledYearly)) {
      assert.deepEqual(cur.years[y].all, base.pooledYearly[y].tables['b-v0.6'].all, `연도 ${y}`);
    }
    // 등급 분포가 조합마다 달라야 시험이 의미 있음(E·D·G가 실제로 결과를 바꿈)
    assert.ok(new Set(g.combos.map((c) => JSON.stringify(c.pooled.all.rows))).size > 1);
    // 점이 아닌 도형(원 r > 0)이 들어오면 멈춘다
    assert.throws(() => V.buildGridCache({ home: HOME, rows: [], facilities: V.buildFacilities(FAC, 'a'), cfg: SYN_RULES, radiusKm: 10 }), /점/);
  });

// ---------- GRID-4·5 도우미 ----------
// 등급표 모양(finishTable 결과와 같은 키)
const table = (rows) => {
  const out = { rows: {}, n: 0, discrimination: null };
  for (const [g, [n, share]] of Object.entries(rows)) { out.rows[g] = { n, high: Math.round(n * (share ?? 0)), share }; out.n += n; }
  const hi = out.rows['높음'].share, lo = out.rows['낮음'].share;
  out.discrimination = hi != null && lo != null && lo > 0 ? hi / lo : null;
  return out;
};
const T = (hi, mid, lo, n = [100, 100, 100]) => table({ '높음': [n[0], hi], '보통': [n[1], mid], '낮음': [n[2], lo] });
const LENS = { E: 4, D: 4, G: 5 };
const combo = (id, idx, { even, odd = even, years = {}, held = 5 } = {}) => ({ id, idx, even, odd, years, held });
const CUR_IDX = { E: 2, D: 1, G: 2 };

// ---------- GRID-4 ----------
test('GRID-4 고르기: 조건 ①②③ 위반은 탈락, 짝수 달 구분력 최대, 동점이면 지금 값에 가까운 쪽',
  need(vMod, 'gridEligibility', 'pickGrid'), () => {
    const cur = combo('cur', CUR_IDX, { even: T(0.2, 0.1, 0.04), held: 5 });
    // ① 순서 깨짐(보통 > 높음) → 탈락
    const c1 = combo('c1', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.4, 0.01) });
    assert.deepEqual(V.gridEligibility(c1, cur).failed, ['①']);
    // ① 판단 불가(낮음 칸 비율 없음)도 탈락
    const c1b = combo('c1b', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.1, null, [100, 100, 10]) });
    assert.ok(V.gridEligibility(c1b, cur).failed.includes('①'));
    // ② 낮음 시간이 합산의 10% 미만(20 / 220 = 9.1%) → 탈락. 경계 10%(20 / 200)는 통과
    const c2 = combo('c2', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.1, 0.01, [90, 90, 20]) });
    assert.deepEqual(V.gridEligibility(c2, cur).failed, []);
    const c2b = combo('c2b', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.1, 0.01, [100, 100, 20]) });
    assert.deepEqual(V.gridEligibility(c2b, cur).failed, ['②']);
    // ③ 순서가 지켜진 측정소 수가 지금 값보다 적음 → 탈락
    const c3 = combo('c3', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.1, 0.01), held: 4 });
    assert.deepEqual(V.gridEligibility(c3, cur).failed, ['③']);
    assert.deepEqual(V.gridEligibility(cur, cur).failed, []);

    // 고르기: 탈락 조합(c1 구분력 30)은 빼고, 통과 중 최대(c2 = 30, c3 탈락)
    const p = V.pickGrid([cur, c1, c2, c2b, c3], cur);
    assert.equal(p.chosen.id, 'c2');
    assert.deepEqual(p.failed.c1, ['①']);
    // 동점: 같은 구분력이면 지금 값과 칸 차이 합이 작은 쪽(먼 쪽이 목록 앞이어도)
    const far = combo('far', { E: 0, D: 3, G: 4 }, { even: T(0.3, 0.1, 0.01) });
    const near = combo('near', { E: 2, D: 1, G: 3 }, { even: T(0.3, 0.1, 0.01) });
    assert.equal(V.pickGrid([cur, far, near], cur).chosen.id, 'near');
    // 칸 차이도 같으면 목록 앞
    const nearB = combo('nearB', { E: 2, D: 2, G: 2 }, { even: T(0.3, 0.1, 0.01) });
    assert.equal(V.pickGrid([cur, near, nearB], cur).chosen.id, 'near');
    // 지금 값과 동점이면 지금 값
    const tie = combo('tie', { E: 3, D: 1, G: 2 }, { even: T(0.2, 0.1, 0.04) });
    assert.equal(V.pickGrid([tie, cur], cur).chosen.id, 'cur');
    // 모두 탈락이면 null
    assert.equal(V.pickGrid([c1, c2b], cur).chosen, null);
  });

// ---------- GRID-5 ----------
test('GRID-5 채택 제안: 끝값·홀수 달 10% 미만·연도 3/4 미만이면 유지, 모두 맞으면 채택 제안',
  need(vMod, 'adoptionDecision'), () => {
    const yrs = (...d) => Object.fromEntries(d.map((v, i) => [String(2023 + i), T(v * 0.04, 0.05, 0.04)]));
    const cur = combo('cur', CUR_IDX, { even: T(0.2, 0.1, 0.04), odd: T(0.2, 0.1, 0.04), years: yrs(5, 5, 5, 5) });
    // 홀수 달 구분력: 지금 5.0, 고른 값 5.6(+12%)면 통과, 5.4(+8%)면 미달
    const ok = combo('ok', { E: 1, D: 1, G: 2 }, { even: T(0.3, 0.1, 0.04), odd: T(0.224, 0.1, 0.04), years: yrs(6, 6, 6, 4) });
    const d1 = V.adoptionDecision({ chosen: ok, current: cur, lens: LENS });
    assert.equal(d1.adopt, true);
    assert.equal(d1.verdict, '채택 제안');
    assert.equal(d1.yearsHigher, 3);
    assert.equal(d1.yearsNeed, 3);

    const lowOdd = { ...ok, id: 'lowOdd', odd: T(0.216, 0.1, 0.04) }; // 5.4 = +8%
    const d2 = V.adoptionDecision({ chosen: lowOdd, current: cur, lens: LENS });
    assert.equal(d2.adopt, false);
    assert.equal(d2.verdict, '지금 값 유지');
    assert.ok(d2.reasons.some((r) => /홀수/.test(r)));

    // 홀수 달 순서가 깨지면 구분력이 커도 유지
    const brokenOdd = { ...ok, id: 'brokenOdd', odd: T(0.3, 0.4, 0.04) };
    assert.equal(V.adoptionDecision({ chosen: brokenOdd, current: cur, lens: LENS }).adopt, false);

    // 연도 2/4만 높음 → 유지 (같은 값은 높은 것이 아님)
    const fewYears = { ...ok, id: 'fewYears', years: yrs(6, 6, 5, 4) };
    const d3 = V.adoptionDecision({ chosen: fewYears, current: cur, lens: LENS });
    assert.equal(d3.adopt, false);
    assert.equal(d3.yearsHigher, 2);
    assert.ok(d3.reasons.some((r) => /연도/.test(r)));

    // 끝값(E 첫 칸, G 마지막 칸)은 다른 조건이 맞아도 "범위 끝 — 유지"
    for (const idx of [{ E: 0, D: 1, G: 2 }, { E: 2, D: 1, G: 4 }, { E: 2, D: 3, G: 2 }]) {
      const d = V.adoptionDecision({ chosen: { ...ok, id: 'end', idx }, current: cur, lens: LENS });
      assert.equal(d.adopt, false);
      assert.equal(d.verdict, '범위 끝 — 유지');
    }
    // 고른 값 = 지금 값, 고른 것 없음 → 유지
    assert.equal(V.adoptionDecision({ chosen: cur, current: cur, lens: LENS }).verdict, '지금 값 유지');
    assert.equal(V.adoptionDecision({ chosen: null, current: cur, lens: LENS }).verdict, '지금 값 유지');
  });

// ---------- GRID-6 ----------
test('GRID-6 결과·보고서 맨 위: L 확정자료 · 짝수 달로 고름 · 홀수 달·연도별로 확인 · 조합 80개',
  need(vMod, 'runGridRows', 'gridMarkdown'), async () => {
    const input = synthGrid();
    const g = await V.runGridRows({
      ...input, facilitiesJson: FAC, rulesCfg: SYN_RULES, stations: ST2, radiusKm: 10, generatedAt: 'test', batch: 'L-3y',
    });
    assert.equal(g.combos.length, 80);
    for (const w of ['L 확정자료', '짝수 달로 고름', '홀수 달·연도별로 확인', '조합 80개', '측정소 2곳']) {
      assert.ok(g.headline.includes(w), `headline에 "${w}"`);
    }
    assert.equal(g.adopted, null, '채택값은 항상 null — 채택은 사람이 정함');
    assert.equal(g.appliedToRules, false);
    const md = V.gridMarkdown(g);
    const top = md.split('\n').filter((l) => l.trim()).slice(0, 3).join('\n');
    assert.ok(top.includes(g.headline), '보고서 맨 위 3줄 안에 headline');
    assert.match(md, /결론/);
    assert.match(md, /한 가지씩/);
    // L 묶음만
    await assert.rejects(V.runGridRows({ ...input, facilitiesJson: FAC, rulesCfg: SYN_RULES, stations: ST2, radiusKm: 10, generatedAt: 'test', batch: 'R-90d' }), /L/);
  });

// ---------- GRID-2차 ----------
test('GRID-2차 후보 75개와 끝값 규칙: E는 90°(위쪽 끝)만, G는 양쪽 끝, D 5/10/10은 끝값 아님', async () => {
    assert.deepEqual(V.GRID_CANDIDATES_L2, {
      E: [30, 45, 60, 75, 90],
      D: [[3, 7, 10], [4, 8, 10], [5, 10, 10]],
      G: [[5, 2], [5, 3], [6, 3], [6, 4], [7, 4]],
    });
    // 카드 2차 시험: "E 90° 또는 G 5/2·7/4가 뽑히면 범위 끝". E 30°는 1차에서 0·15°를 시험했으므로 끝이 아님(리뷰 2)
    assert.deepEqual(V.GRID_ENDPOINTS_L2, { E: 'high', G: 'both' });
    const input = synthGrid();
    const g = await V.runGridRows({
      ...input, facilitiesJson: FAC, rulesCfg: SYN_RULES, stations: ST2, radiusKm: 10,
      generatedAt: 'test', batch: 'L-3y', candidates: V.GRID_CANDIDATES_L2, endpointAxes: V.GRID_ENDPOINTS_L2,
    });
    assert.equal(g.combos.length, 75);
    assert.deepEqual(g.endpointAxes, { E: 'high', G: 'both' });
    const cur = g.combos.find((c) => c.id === g.current.id);
    assert.ok(cur, '2차 현재 값 조합이 있어야 함');
    // D 5/10/10은 마지막 칸이어도 끝값으로 판정하지 않는다.
    const base = { ...cur, odd: cur.pooled?.odd ?? { discrimination: 2 }, years: {} };
    const L2 = { lens: { E: 5, D: 3, G: 5 }, endpointAxes: V.GRID_ENDPOINTS_L2 };
    const dEnd = V.adoptionDecision({ chosen: { ...base, id: 'd-end', idx: { E: 1, D: 2, G: 2 } }, current: cur, ...L2 });
    assert.notEqual(dEnd.verdict, '범위 끝 — 유지');
    const eEnd = V.adoptionDecision({ chosen: { ...base, id: 'e-end', idx: { E: 4, D: 1, G: 2 } }, current: cur, ...L2 });
    assert.equal(eEnd.verdict, '범위 끝 — 유지');
    assert.deepEqual(eEnd.endpoints, ['E']);
    // E 30°(0번 칸)는 끝값이 아님 — 리뷰 2
    const eLow = V.adoptionDecision({ chosen: { ...base, id: 'e-low', idx: { E: 0, D: 2, G: 2 } }, current: cur, ...L2 });
    assert.notEqual(eLow.verdict, '범위 끝 — 유지');
    assert.deepEqual(eLow.endpoints, []);
    // G는 양쪽 끝(5/2·7/4) 모두 끝값
    for (const gi of [0, 4]) {
      const gEnd = V.adoptionDecision({ chosen: { ...base, id: `g-${gi}`, idx: { E: 1, D: 2, G: gi } }, current: cur, ...L2 });
      assert.equal(gEnd.verdict, '범위 끝 — 유지');
      assert.deepEqual(gEnd.endpoints, ['G']);
    }
  });
