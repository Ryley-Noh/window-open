// PRD v0.8 8.4, 8.4.1 — 창문 안내 결정 decideWindowAdvice (W-1 → W-0 → W-2~W-4)
// v0.8.1 권장안 (가): 작은 글씨는 등급이 아니라 판정 경로(reasonKey)로 고른다.
//   reasonKey: 'noFacility'(반경 내 0곳) | 'calmStagnant'(정온+3km+정체 높음) | 'calm'(정온) | 'default'
//   정온이면 "지금은 주변 굴뚝 쪽 바람이 아니에요"를 붙이지 않는다(방향 판정 불가와 모순되므로).
// 입력: { grade, reasonKey, station: { ok, grades: { pm10, pm25, o3, no2, so2, co } }, alert, text }
// 출력: { rule, headline, sub: string[], badge }
// 문구는 앱에서 config/rules.json으로 받는다. 테스트는 PRD 문구를 그대로 쓴 TEXT로 고정한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const gradeMod = await load('js/core/grade.js');
const GR = gradeMod.mod || {};

const TEXT = {
  '높음': { headline: '지금은 닫아 두는 걸 권해요', reason: '지금 바람 기준, 주변 사업장의 풍하에 놓일 가능성이 높아요' },
  '보통': { headline: '환기는 짧게 하는 걸 권해요', reason: '일부 사업장의 풍하 방향과 가까워요' },
  '낮음': { headline: '창문 열어도 좋아요', reason: '지금은 주변 굴뚝 쪽 바람이 아니에요' },
  reasons: {
    noFacility: '반경 10km 안에 굴뚝 자동측정 사업장이 없어요',
    calmStagnant: '바람이 약하고 대기가 정체돼 주변 배출원의 영향을 받기 쉬운 조건이에요',
  },
  calmNote: '바람이 거의 없어 방향 판정은 어려워요',
  w1: '닫아 두는 걸 권해요',
  w1Reason: (item, alert) => (alert?.active ? `${alert.name} 발령 중이에요` : `근처 측정소의 ${item[0]}이 '${item[1]}'으로 측정됐어요`),
  w0Low: '굴뚝 쪽 바람은 아니에요',
  w0LowCalm: '바람이 거의 없어요',
  w0LowCalmReason: '방향 판정이 어렵고, 측정소 공기 상태도 확인하지 못했어요',
  noStation: '측정소 공기 상태는 확인하지 못했어요',
};

const OK = { ok: true, grades: { pm10: '보통', pm25: '보통', o3: '좋음', no2: '좋음', so2: '좋음', co: '좋음' } };
const GOOD = { ok: true, grades: { pm10: '좋음', pm25: '좋음', o3: '좋음', no2: '좋음', so2: '좋음', co: '좋음' } };
const FAIL = { ok: false, grades: {} };
const advise = (o) => GR.decideWindowAdvice({ reasonKey: 'default', alert: null, text: TEXT, ...o });
const n = need(gradeMod, 'decideWindowAdvice');

// ---------- W-4 / W-3 / W-2 (측정소 확인됨) ----------

test('T1 사업장 0곳 + 측정소 확인 → W-4 "창문 열어도 좋아요" / 반경 안 사업장 없음', n, () => {
  const r = advise({ grade: '낮음', reasonKey: 'noFacility', station: OK });
  assert.equal(r.rule, 'W-4');
  assert.equal(r.headline, '창문 열어도 좋아요');
  assert.deepEqual(r.sub, [TEXT.reasons.noFacility]);
  assert.equal(r.badge, 'stackWind');
});

test('T3 낮음(바람 위쪽) + 측정소 확인 → W-4 / "지금은 주변 굴뚝 쪽 바람이 아니에요"', n, () => {
  const r = advise({ grade: '낮음', station: OK });
  assert.equal(r.rule, 'W-4');
  assert.equal(r.headline, '창문 열어도 좋아요');
  assert.deepEqual(r.sub, ['지금은 주변 굴뚝 쪽 바람이 아니에요']);
});

test('T7 정온 + 낮음 + 측정소 확인 → W-4 / 작은 글씨는 정온 문구만 (굴뚝 쪽 바람 아니라고 단정하지 않음)', n, () => {
  const r = advise({ grade: '낮음', reasonKey: 'calm', station: OK });
  assert.equal(r.rule, 'W-4');
  assert.equal(r.headline, '창문 열어도 좋아요');
  assert.deepEqual(r.sub, [TEXT.calmNote]);
  assert.ok(!r.sub.join(' ').includes('굴뚝 쪽 바람이 아니에요'), '방향 판정 불가와 모순');
});

test('T6 정온 + 3km 이내 + 정체 높음 → W-3 "환기는 짧게 하는 걸 권해요" / 정체 이유', n, () => {
  const r = advise({ grade: '보통', reasonKey: 'calmStagnant', station: OK });
  assert.equal(r.rule, 'W-3');
  assert.equal(r.headline, '환기는 짧게 하는 걸 권해요');
  assert.deepEqual(r.sub, [TEXT.reasons.calmStagnant]);
});

test('T12 높음 + 측정소 전 항목 좋음 → W-2 "지금은 닫아 두는 걸 권해요" + 굴뚝·바람 배지', n, () => {
  const r = advise({ grade: '높음', station: GOOD });
  assert.equal(r.rule, 'W-2');
  assert.equal(r.headline, '지금은 닫아 두는 걸 권해요');
  assert.equal(r.badge, 'stackWind');
});

// ---------- W-1 (측정값 우선) ----------

test('T11 판정 낮음 + PM2.5 나쁨 → W-1 "닫아 두는 걸 권해요" + 측정값 배지', n, () => {
  const r = advise({ grade: '낮음', station: { ok: true, grades: { ...OK.grades, pm25: '나쁨' } } });
  assert.equal(r.rule, 'W-1');
  assert.equal(r.headline, '닫아 두는 걸 권해요');
  assert.equal(r.badge, 'measured');
});

test('T14 판정 낮음 + 측정소 보통 + 오존주의보 → W-1', n, () => {
  const r = advise({ grade: '낮음', station: OK, alert: { active: true, name: '오존주의보' } });
  assert.equal(r.rule, 'W-1');
  assert.ok(r.sub.join(' ').includes('오존주의보'));
});

test('T15 SO₂ 매우나쁨(나머지 좋음), 판정 보통 → W-1 (6개 항목 중 하나라도)', n, () => {
  const r = advise({ grade: '보통', station: { ok: true, grades: { ...GOOD.grades, so2: '매우나쁨' } } });
  assert.equal(r.rule, 'W-1');
});

// ---------- W-0 (측정소 확인 불가) ----------

test('T13 판정 보통 + 측정소 실패 → W-0 "환기는 짧게 하는 걸 권해요" + 확인 불가 배지', n, () => {
  const r = advise({ grade: '보통', station: FAIL });
  assert.equal(r.rule, 'W-0');
  assert.equal(r.headline, '환기는 짧게 하는 걸 권해요');
  assert.equal(r.badge, 'stackWind+noStation');
  assert.ok(r.sub.includes(TEXT.noStation));
});

test('T36 판정 낮음 + 측정소 실패 → W-0 "굴뚝 쪽 바람은 아니에요", "열어도" 없음', n, () => {
  const r = advise({ grade: '낮음', station: FAIL });
  assert.equal(r.rule, 'W-0');
  assert.equal(r.headline, '굴뚝 쪽 바람은 아니에요');
  assert.deepEqual(r.sub, ['지금은 주변 굴뚝 쪽 바람이 아니에요', TEXT.noStation]);
  assert.ok(!(r.headline + r.sub.join('')).includes('열어도'));
});

test('T37 정온 + 낮음 + 측정소 실패 → W-0 "바람이 거의 없어요"', n, () => {
  const r = advise({ grade: '낮음', reasonKey: 'calm', station: FAIL });
  assert.equal(r.rule, 'W-0');
  assert.equal(r.headline, '바람이 거의 없어요');
  assert.deepEqual(r.sub, [TEXT.w0LowCalmReason]);
});

test('W-0 + 사업장 0곳 → "굴뚝 쪽 바람은 아니에요" / 사업장 없음 + 확인 불가', n, () => {
  const r = advise({ grade: '낮음', reasonKey: 'noFacility', station: FAIL });
  assert.equal(r.headline, '굴뚝 쪽 바람은 아니에요');
  assert.deepEqual(r.sub, [TEXT.reasons.noFacility, TEXT.noStation]);
});

// ---------- T38 '확인됨' 경계 ----------

test('T38① 응답 있음 + PM2.5 등급 결측 → 확인 안 됨 → W-0', n, () => {
  const r = advise({ grade: '낮음', station: { ok: true, grades: { ...OK.grades, pm25: null } } });
  assert.equal(r.rule, 'W-0');
});

test('T38② PM10·PM2.5 보통, O₃ 결측 → 확인됨 → W-4', n, () => {
  const r = advise({ grade: '낮음', station: { ok: true, grades: { ...OK.grades, o3: null } } });
  assert.equal(r.rule, 'W-4');
  assert.equal(r.headline, '창문 열어도 좋아요');
});

test('T38③ PM10·PM2.5 보통, SO₂ 나쁨 → W-1 (W-1이 W-0보다 먼저)', n, () => {
  const r = advise({ grade: '낮음', station: { ok: true, grades: { ...OK.grades, so2: '나쁨' } } });
  assert.equal(r.rule, 'W-1');
});

test('stationConfirmed: ok·PM10·PM2.5 모두 있어야 true', need(gradeMod, 'stationConfirmed'), () => {
  assert.equal(GR.stationConfirmed(OK), true);
  assert.equal(GR.stationConfirmed(FAIL), false);
  assert.equal(GR.stationConfirmed(null), false);
  assert.equal(GR.stationConfirmed({ ok: true, grades: { pm10: '보통' } }), false);
  assert.equal(GR.stationConfirmed({ ok: false, grades: OK.grades }), false);
});

// ---------- 불변 조건: 모든 조합 ----------

test('불변: W-0·W-1이면 "열어도"가 절대 나오지 않고, W-4일 때만 "창문 열어도 좋아요"', n, () => {
  const stations = [OK, GOOD, FAIL, { ok: true, grades: { ...OK.grades, pm25: '나쁨' } }, { ok: true, grades: { ...OK.grades, pm10: null } }];
  for (const grade of ['낮음', '보통', '높음']) {
    for (const reasonKey of ['default', 'calm', 'noFacility']) {
      for (const station of stations) {
        for (const alert of [null, { active: true, name: '미세먼지 주의보' }]) {
          const r = advise({ grade, reasonKey, station, alert });
          const all = r.headline + ' ' + r.sub.join(' ');
          if (r.rule === 'W-0' || r.rule === 'W-1') assert.ok(!all.includes('열어도'), `${grade}/${reasonKey}/${r.rule}: ${all}`);
          if (r.headline === '창문 열어도 좋아요') assert.equal(r.rule, 'W-4');
          if (reasonKey === 'calm') assert.ok(!all.includes('굴뚝 쪽 바람이 아니에요'), `정온 모순: ${all}`);
        }
      }
    }
  }
});

// ---------- 판정 종합 (함수 이름이 PRD에 없음 — 만들 때 이름을 정하고 실제 테스트로 바꾼다) ----------
const todo = (name) => test(name, { todo: '판정 종합 함수(T = max(S) + 지역 가산 → 등급·reasonKey) 이름 확정 후 작성' }, () => {});
todo('T15(점수) 측정소 SO₂ 매우나쁨 → 지역 가산 +1');
todo('T27(정온) 집이 구역 안 + WSD=0.3 → 정온 규칙 우선 S=0');
todo('reasonKey 결정: 사업장 0곳 → noFacility / 정온+3km+정체 높음 → calmStagnant / 정온 → calm / 그 외 default');
todo('등급 경계: T=6 높음, T=5 보통, T=3 보통, T=2 낮음');

// ---------- 판정 종합 judge (PRD Q-22) ----------
const RL = (await load('js/core/rules.js')).mod || {};
const Z = (await load('js/core/zone.js')).mod || {};
const G = (await load('js/core/geo.js')).mod || {};
const J = need(gradeMod, 'judge');

const HOME = { lat: 35.54, lng: 129.31 };
// VEC=0(북풍)이면 D=180. 집에서 방위 Δ, 거리 d인 점 사업장 → 풍향 일치도 Δ
const pointFac = (id, dKm, deltaDeg, levelPct) =>
  ({ id, name: id, rings: [Z.circleRing(G.destination(HOME, deltaDeg, dKm), 0)], levelPct });
const judge = (o) => GR.judge({ home: HOME, station: OK, stagnation: 25, radiusKm: 10, ...o });

test('T6(판정) WSD=0.3, d=2km, 대기정체 75 → 정온 규칙 → 보통 / calmStagnant', J, () => {
  const r = judge({ facilities: [pointFac('A', 2, 10, 20)], wind: { vec: 0, wsd: 0.3 }, phi: null, stagnation: 75 });
  assert.equal(r.calm, true);
  assert.equal(r.grade, '보통');
  assert.equal(r.reasonKey, 'calmStagnant');
  assert.ok(r.top.every((f) => f.total === 0), '정온 → 모든 S = 0');
  assert.equal(r.total, 1); // 결정 A: 가산만(대기정체 높음 +1)
});

test('T10 사업장 2곳 S=5, S=6 / 대기정체 매우높음 → 6+2 = 8 → 높음 (합산 아님)', J, () => {
  const r = judge({
    facilities: [pointFac('S5', 5, 20, 10), pointFac('S6', 2, 10, 20)], // 3+2+0=5, 3+3+0=6
    wind: { vec: 0, wsd: 3 }, phi: RL.legacyHalfAngle(3), stagnation: 100,
  });
  assert.deepEqual(r.top.map((f) => [f.id, f.total]), [['S6', 6], ['S5', 5]]);
  assert.equal(r.total, 8);
  assert.equal(r.grade, '높음');
  assert.equal(r.reasonKey, 'default');
});

test('T18 d=2km, Δ=150°, WSD=3, 대기정체 매우높음 → 관문 제외 0 + 2 = 2 → 낮음', J, () => {
  const r = judge({ facilities: [pointFac('A', 2, 150, 20)], wind: { vec: 0, wsd: 3 }, phi: RL.legacyHalfAngle(3), stagnation: 100 });
  assert.equal(r.top[0].excluded, true);
  assert.equal(r.total, 2);
  assert.equal(r.grade, '낮음');
  assert.equal(r.reasonKey, 'default'); // 반경 안에 사업장이 있으므로 noFacility 아님
});

test('T26 위치 미확인 사업장 1곳 → 판정 제외, T 불변, 미확인 1곳', J, () => {
  const wind = { vec: 0, wsd: 3 }, phi = RL.legacyHalfAngle(3);
  const located = pointFac('A', 2, 10, 20); // T2 입력 → 6
  const base = judge({ facilities: [located], wind, phi });
  const r = judge({ facilities: [located, { id: 'U', name: 'U', rings: null, levelPct: 80 }], wind, phi });
  assert.equal(r.unlocated, 1);
  assert.equal(r.total, base.total);
  assert.equal(r.total, 6);
  assert.ok(!r.top.some((f) => f.id === 'U'));
});

// ---------- judge 출력 확장: scored (F-REAL 결정 5 제안 A, 2026-11-29) ----------
// 지도용 반경 안 전체 사업장 점수. top과 같은 모양·같은 정렬이며 top = scored 앞 3곳
const FIVE = () => [
  pointFac('A', 2, 10, 20),   // 3+3+0 = 6
  pointFac('B', 4.999, 20, 80), // 3+3+2 = 8 (v0.8.2 d ≤ 5km = 3점. 정확히 5km는 destination→haversine 왕복이 1e-13km 넘어 2점 — F-POLISH 측정)
  pointFac('C', 2, 150, 90),  // 관문 제외 0
  pointFac('D', 8, 50, 40),   // 인접 1+2+1 = 4 (v0.8.2 거리 5~10km = 2점)
  pointFac('E', 12, 0, 90),   // 반경 밖
];

test('judge scored: 반경 안 전체 → scored.length === inRadius', J, () => {
  const r = judge({ facilities: FIVE(), wind: { vec: 0, wsd: 3 }, phi: RL.legacyHalfAngle(3) });
  assert.ok(Array.isArray(r.scored), 'scored 배열');
  assert.equal(r.inRadius, 4);
  assert.equal(r.scored.length, r.inRadius);
  assert.ok(!r.scored.some((f) => f.id === 'E'), '반경 밖 제외');
});

test('judge scored: top은 scored 앞 3곳과 같다(정렬 규칙 그대로)', J, () => {
  const r = judge({ facilities: FIVE(), wind: { vec: 0, wsd: 3 }, phi: RL.legacyHalfAngle(3) });
  assert.deepEqual(r.top, r.scored.slice(0, 3));
  assert.deepEqual(r.scored.map((f) => f.id), ['B', 'A', 'D', 'C']);
  assert.deepEqual(r.scored.map((f) => f.total), [8, 6, 4, 0], '주석 점수 그대로(B 3+3+2 · A 3+3+0 · D 1+2+1 · C 관문 제외)');
});

// ---------- F-UI2 judge 출력 추가: maxS · bonus.stationItems (Q-22 출력 1개 추가, 사람 승인 12/6) ----------
// 계산·등급·reasonKey는 그대로 — 내부 값(maxS)과 측정소 가산 이유(stationItems)만 돌려준다
const STN = (no2, so2) => ({ ok: true, grades: { ...OK.grades, no2, so2 } });

test('GRADE-MAXS maxS = 사업장 점수 최댓값, total = maxS + bonus.stagnation + bonus.station', J, () => {
  const wind = { vec: 0, wsd: 3 }, phi = RL.legacyHalfAngle(3);
  const r = judge({ facilities: FIVE(), wind, phi, stagnation: 75, station: STN('나쁨', '좋음') });
  assert.equal(r.maxS, Math.max(...r.scored.map((s) => s.total)));
  assert.equal(r.maxS, r.top[0].total, '정렬 첫 사업장 점수');
  assert.equal(r.total, r.maxS + r.bonus.stagnation + r.bonus.station);
  assert.equal(r.total, r.maxS + 2, '대기정체 높음 +1 + 측정소 NO₂ 나쁨 +1');
  // 사업장 0곳 → maxS 0 / 정온 → maxS 0(가산만)
  const none = judge({ facilities: [], wind, phi, stagnation: 100 });
  assert.equal(none.maxS, 0);
  assert.equal(none.total, none.bonus.stagnation);
  const calm = judge({ facilities: [pointFac('A', 2, 10, 20)], wind: { vec: 0, wsd: 0.3 }, phi: null, stagnation: 75 });
  assert.equal(calm.maxS, 0);
  assert.equal(calm.total, calm.maxS + calm.bonus.stagnation + calm.bonus.station);
});

test('GRADE-MAXS bonus.stationItems — NO₂만 / SO₂만 / 둘 다 / 없음 / 측정소 실패', J, () => {
  const wind = { vec: 0, wsd: 3 }, phi = RL.legacyHalfAngle(3);
  const run = (station) => judge({ facilities: [pointFac('A', 2, 10, 20)], wind, phi, station }).bonus;
  assert.deepEqual(run(STN('나쁨', '좋음')), { stagnation: 0, station: 1, stationItems: ['no2'] });
  assert.deepEqual(run(STN('보통', '매우나쁨')), { stagnation: 0, station: 1, stationItems: ['so2'] });
  assert.deepEqual(run(STN('매우나쁨', '나쁨')), { stagnation: 0, station: 1, stationItems: ['no2', 'so2'] }, '둘 다여도 +1');
  assert.deepEqual(run(STN('좋음', '보통')), { stagnation: 0, station: 0, stationItems: [] });
  assert.deepEqual(run({ ok: false, grades: { no2: '나쁨' } }), { stagnation: 0, station: 0, stationItems: [] }, '응답 실패면 가산·이유 없음');
  assert.deepEqual(run(null), { stagnation: 0, station: 0, stationItems: [] });
  // PM2.5 나쁨은 W-1 판단용이지 판정 가산이 아니다
  assert.deepEqual(run({ ok: true, grades: { ...OK.grades, pm25: '나쁨' } }).stationItems, []);
});

// ---------- F-POLISH: '나쁨' 이상 등급 이름 하나로(cards.js BAD_LEVELS 중복 정리, 값 그대로) ----------
test('GRADE-BAD BAD_GRADES = [나쁨, 매우나쁨] 고정 배열로 내보낸다', { skip: Array.isArray(GR.BAD_GRADES) ? false : '미구현: BAD_GRADES' }, () => {
  assert.deepEqual([...GR.BAD_GRADES], ['나쁨', '매우나쁨']);
  assert.ok(Object.isFrozen(GR.BAD_GRADES), '바꿀 수 없게 고정');
});
