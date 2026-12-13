// EXPL-1~8 AI 해설 입력 만들기·검증·실명 되돌리기·템플릿 (F-15·F-16, PRD 11장) — 네트워크 없이
// buildExplainInput(view, opts) → { input, nameMap }
// validateExplain(output, input, cfg) → { ok, reason, output }
// restoreNames(output, nameMap), fillTemplate(input, templates, { itemNames }), resolveExplain({ raw, error, input, nameMap, cfg })
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load, need } from './_helpers.mjs';
import { decideWindowAdvice } from '../../js/core/grade.js';
import { precisionLabel, fillTemplate as fillText } from '../../js/ui/cards.js';

const m = await load('js/core/explain.js');
const E = m.mod || {};

const root = (p) => new URL(`../../${p}`, import.meta.url);
const RULES = JSON.parse(readFileSync(root('config/rules.json'), 'utf8'));
const TEXT = RULES.text;
const TEMPLATES_PATH = root('data/explain_templates.json');
const TEMPLATES = existsSync(TEMPLATES_PATH) ? JSON.parse(readFileSync(TEMPLATES_PATH, 'utf8')) : null;
const needTpl = (...names) => (TEMPLATES ? need(m, ...names) : { skip: 'data/explain_templates.json 없음' });

// 테스트용 고정 설정 (실제 config/rules.json과 별개 — AGENTS 3.4 금칙어 전체, PRD 11.4 v0.8.4)
const FORBIDDEN = ['위반', '불법', '초과 배출', '안전해요', '안전합니다', '위험해요', '위험합니다', '괜찮아요', '괜찮습니다', '영향권']; // check-ignore
const DIR16 = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동', '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];
const LIMITS = ['배출농도는 대기농도가 아님', '실시간 자료는 미확정', '단순 기하 판정', '사업장 위치는 대략 위치'];
const LIMIT_W1 = '굴뚝·바람 판정 + 측정소 나쁨 우선(W-1)';
const ADVICE_TEXTS = [TEXT['높음'].headline, TEXT['보통'].headline, TEXT['낮음'].headline, TEXT.w1, TEXT.w0Low, TEXT.w0LowCalm];
const IGNORE = ['PM2.5', 'PM 2.5', 'PM10', 'NO2', 'SO2', 'O3'];
const OPEN_WORDS = ['열어도', '여세요', '열어 두', '환기해도']; // 검토 S2 (사람 결정 12/5)
const REAL = ['고려아연㈜온산제련소', '에스케이에너지㈜', '비상위 사업장'];
const VCFG = { forbidden: FORBIDDEN, adviceTexts: ADVICE_TEXTS, realNames: REAL, ignoreTokens: IGNORE, openWords: OPEN_WORDS };
const BUILD = { area: '울산 남구 삼산동', dirNames: DIR16, limits: LIMITS, limitW1: LIMIT_W1, precisionLabel };

// main.js makeW1Reason과 같은 채우기(테스트용)
const w1Reason = (station) => (badItem, alert) => badItem
  ? fillText(TEXT.w1ReasonMeasured, { station: station?.name ?? '', item: TEXT.itemNames[badItem[0]] ?? badItem[0], level: badItem[1] })
  : fillText(TEXT.w1ReasonAlert, { alertName: alert?.name ?? '' });
const advise = (v) => {
  const raw = decideWindowAdvice({ grade: v.grade, reasonKey: v.reasonKey, station: v.station, alert: v.alert, text: { ...TEXT, w1Reason: w1Reason(v.station) } });
  return { ...raw, sub: raw.sub.map((s) => fillText(s, { radius: v.radius_km })) };
};

const circle = (r) => [{ type: 'circle', lat: 35.4, lng: 129.3, r_km: r, origin: 'permit' }];
const fac = (label, score, extra = {}) => ({
  label, level_pct: 22, precision: 'A', shapes: circle(0.5), point: null, top: true,
  score: { align: 0, dist: 0, level: 0, total: 0, excluded: false, inside: false, distance_km: 5.1, delta_deg: 120, ...score },
  ...extra,
});

// PRD 11.2 예시와 같은 상황(W-1, 낮음, 사업장 A 제외, 위치 미확인 1) — 집 주소는 도로명(입력에 들어가면 안 됨)
function baseView(over = {}) {
  const v = {
    source: 'live',
    base_time: '2026-12-01T15:00+09:00',
    radius_km: 10,
    home: { label: '울산 남구 삼산로 274', lat: 35.54, lng: 129.338 },
    grade: '낮음', total: 0, reasonKey: 'default',
    wind: { vec: 315, wsd: 3.2, calm: false, phi: 29.7, phi_source: 'stability', phi_plume: 9.8, phi_wind: 28, cls: 'D' },
    station: { name: '○○동', ok: true, grades: { pm10: '보통', pm25: '나쁨', o3: '좋음', no2: '좋음', so2: '좋음', co: '좋음' } },
    alert: { active: false, unknown: true },
    facilities: [
      fac('고려아연㈜온산제련소', { excluded: true }),
      fac('에스케이에너지㈜', { excluded: true, distance_km: 6.3, delta_deg: 95 }, { precision: 'B', shapes: circle(1), level_pct: 55 }),
      fac('비상위 사업장', { excluded: true, distance_km: 9.9, delta_deg: 150 }, { top: false }),
    ],
    unlocated: 1,
    aligned_count: 0,
    ...over,
  };
  return { ...v, advice: advise(v) };
}
const STATION_OK = { name: '선암동', ok: true, grades: { pm10: '보통', pm25: '좋음', o3: '보통', no2: '좋음', so2: '좋음', co: '좋음' } };
const STATION_NO = { name: '신정동', ok: false, grades: { pm10: null, pm25: null, o3: null, no2: null, so2: null, co: null } };
const ALIGNED = (label, distance_km, extra = {}) => fac(label, { align: 3, dist: 3, level: 0, total: 6, excluded: false, distance_km, delta_deg: 12 }, extra);

const build = (v, opts = {}) => E.buildExplainInput(v, { ...BUILD, ...opts });
const OK_OUT = {
  summary: "근처 ○○동 측정소의 PM2.5가 '나쁨'으로 측정돼 닫아 두는 걸 권해요. 굴뚝·바람 판정은 '낮음'으로 이와 별개예요. 사업장 A는 약 5.1km 떨어져 있지만 바람이 그쪽에서 오지 않아 판정에서 뺐어요.",
  measured_vs_estimated: '측정소 값은 측정된 값이고, 굴뚝 판정은 바람 방향으로 추정한 것이에요.',
  things_to_check: ['측정소 미세먼지를 다시 확인해 보세요.', '바람이 바뀌면 다시 확인해 보세요.'],
};

// ---------- EXPL-1 입력 만들기 ----------

test('EXPL-1a PRD 11.2 필드가 모두 있고 창문 안내는 판정 결과 그대로', need(m, 'buildExplainInput'), () => {
  const v = baseView();
  const { input } = build(v);
  for (const k of ['address_display', 'base_time', 'grade', 'total_score', 'window_advice', 'window_rule', 'window_reason', 'wind',
    'stagnation_index', 'station', 'alert', 'top_facilities', 'aligned_facility_count', 'limits']) {
    assert.ok(k in input, `필드 ${k}`);
  }
  for (const k of ['from_deg', 'from_text', 'speed_ms', 'calm', 'half_angle_deg', 'stability_class', 'phi_plume_deg', 'phi_wind_deg', 'phi_source']) {
    assert.ok(k in input.wind, `wind.${k}`);
  }
  for (const k of ['name', 'pm25_grade', 'no2_grade', 'so2_grade', 'measured']) assert.ok(k in input.station, `station.${k}`);
  assert.equal(input.grade, '낮음');
  assert.equal(input.total_score, 0);
  assert.equal(input.window_rule, 'W-1');
  assert.equal(input.window_advice, v.advice.headline);
  assert.equal(input.window_reason, v.advice.sub.join('. '));
  assert.equal(input.base_time, '2026-12-01T15:00+09:00');
  assert.deepEqual(input.wind, { from_deg: 315, from_text: '북서', speed_ms: 3.2, calm: false, half_angle_deg: 29.7,
    stability_class: 'D', phi_plume_deg: 9.8, phi_wind_deg: 28, phi_source: 'v0.6' });
  assert.equal(input.station.measured, true);
  assert.equal(input.station.pm25_grade, '나쁨');
  assert.equal(input.limits[0], LIMIT_W1);
  assert.deepEqual(input.limits.slice(1), LIMITS);
});

test('EXPL-1b 사업장은 label만(실명 없음), 상위만, nameMap으로 되돌릴 수 있음', need(m, 'buildExplainInput'), () => {
  const { input, nameMap } = build(baseView());
  const s = JSON.stringify(input);
  for (const n of REAL) assert.ok(!s.includes(n), `실명 ${n}이 입력에 있음`);
  assert.deepEqual(input.top_facilities.map((f) => f.label), ['사업장 A', '사업장 B']);
  assert.deepEqual(nameMap, { '사업장 A': '고려아연㈜온산제련소', '사업장 B': '에스케이에너지㈜' });
  const a = input.top_facilities[0];
  assert.deepEqual(a, { label: '사업장 A', distance_km: 5.1, delta_deg: 120, level_pct: 22, location_precision: '대략 ±0.5km',
    excluded: true, excluded_reason: '바람 방향 아님', score_breakdown: { wind_align: 0, distance: 0, level: 0 } });
  assert.equal(input.top_facilities[1].location_precision, '대략 ±1km');
});

test('EXPL-1c 주소는 동 단위만 — 도로명·번지 없음', need(m, 'buildExplainInput'), () => {
  const { input } = build(baseView());
  assert.equal(input.address_display, '울산 남구 삼산동');
  const s = JSON.stringify(input);
  assert.ok(!s.includes('삼산로') && !s.includes('274'), '도로명 주소가 입력에 있음');
});

test('EXPL-1d 제외 사업장·일치 수 (위치 미확인 수는 UI-8에서 입력에서 뺌)', need(m, 'buildExplainInput'), () => {
  const { input } = build(baseView());
  assert.ok(!('unlocated_facility_count' in input)); // UI-8 3(사람 12/13)
  assert.equal(input.aligned_facility_count, 0);
  assert.ok(input.top_facilities.every((f) => f.excluded && f.excluded_reason === '바람 방향 아님'));
  // 판정에 쓴 일치 수(aligned_count)가 있으면 그대로
  const v = baseView({ facilities: [ALIGNED('고려아연㈜온산제련소', 1.7)], grade: '높음', total: 6, station: STATION_OK, aligned_count: 1 });
  const r = build(v).input;
  assert.equal(r.aligned_facility_count, 1);
  assert.equal(r.top_facilities[0].excluded, false);
  assert.equal(r.top_facilities[0].excluded_reason, null);
  // 검토 S7: 판정 값이 없으면 다시 세지 않는다(null)
  const { aligned_count, ...noAligned } = baseView();
  assert.equal(build(noAligned).input.aligned_facility_count, null);
});

test('EXPL-1e φ 분해 — 폴백(v0.4)이면 안정도·phi_* null', need(m, 'buildExplainInput'), () => {
  const v = baseView({ wind: { vec: 20, wsd: 1.8, calm: false, phi: 45, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null } });
  const w = build(v).input.wind;
  assert.equal(w.phi_source, 'v0.4');
  assert.equal(w.half_angle_deg, 45);
  assert.equal(w.stability_class, null);
  assert.equal(w.phi_plume_deg, null);
  assert.equal(w.phi_wind_deg, null);
  assert.equal(w.from_text, '북북동');
});

test('EXPL-1f 정온 — 방향·허용각 없음(null), calm true', need(m, 'buildExplainInput'), () => {
  const v = baseView({ wind: { vec: 200, wsd: 0.3, calm: true, phi: null, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null }, reasonKey: 'calm' });
  const w = build(v).input.wind;
  assert.equal(w.calm, true);
  assert.equal(w.half_angle_deg, null);
  assert.equal(w.from_deg, null);
  assert.equal(w.from_text, null);
  assert.equal(w.speed_ms, 0.3);
});

// ---------- EXPL-2 검증 통과 ----------

test('EXPL-2 입력 숫자만 쓴 정상 출력 → 통과(객체·JSON 문자열 모두)', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  assert.deepEqual(E.validateExplain(OK_OUT, input, VCFG).ok, true);
  const r = E.validateExplain(JSON.stringify(OK_OUT), input, VCFG);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.output, OK_OUT);
});

// ---------- EXPL-3 숫자 검사 ----------

test('EXPL-3a 입력에 없는 숫자 → 실패(number)', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  const bad1 = { ...OK_OUT, summary: '사업장 A는 약 3.7km 떨어져 있어요.' };
  assert.equal(E.validateExplain(bad1, input, VCFG).reason, 'number');
  const bad2 = { ...OK_OUT, things_to_check: ['지금 농도는 35µg/m³ 정도예요.'] };
  assert.equal(E.validateExplain(bad2, input, VCFG).reason, 'number');
});

test('EXPL-3b 입력에 있는 거리·풍속·각도·기준 시각·오염물질 이름은 통과', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  const out = { ...OK_OUT, summary: '15시 기준 북서쪽에서 초속 3.2m 바람이 불어요. 판정 범위는 ±29.7°예요. 사업장 B는 약 6.3km, 위치 미확인 1곳.' };
  const r = E.validateExplain(out, input, VCFG);
  assert.equal(r.ok, true, r.reason);
  // W-4 입력(창문 안내에 PM2.5 없음)에서도 PM2.5·PM10·NO2 같은 이름은 숫자로 보지 않는다
  const w4 = build(baseView({ station: STATION_OK })).input;
  const out2 = { ...OK_OUT, summary: '측정소 PM2.5·PM 2.5·PM10·NO2 등급이 나쁨 이상이 아니에요.' };
  assert.equal(E.validateExplain(out2, w4, VCFG).ok, true);
});

// ---------- EXPL-4 금칙어·안내 불일치·열어도·실명 ----------

test('EXPL-4a 금칙어 하나라도 → 실패(forbidden)', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  for (const w of FORBIDDEN) {
    const r = E.validateExplain({ ...OK_OUT, measured_vs_estimated: `지금은 ${w} 상태예요.` }, input, VCFG);
    assert.equal(r.reason, 'forbidden', w);
  }
  // 검토 S9: 띄어쓰기를 바꾼 금칙어도 잡는다(공백 지운 문장으로 다시 검사)
  for (const t of ['영향 권 밖이에요.', '안전 해요.', '위 반이 아니에요.']) {
    assert.equal(E.validateExplain({ ...OK_OUT, summary: t }, input, VCFG).reason, 'forbidden', t);
  }
});

test('EXPL-4b window_advice와 다른 안내 문구 → 실패(advice), 같은 행동의 긴·짧은 문구는 통과', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const w4 = build(baseView({ station: STATION_OK })).input; // W-4 "창문 열어도 좋아요"
  assert.equal(w4.window_rule, 'W-4');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '지금은 닫아 두는 걸 권해요.' }, w4, VCFG).reason, 'advice');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '환기는 짧게 하는 걸 권해요.' }, w4, VCFG).reason, 'advice');
  // W-1 "닫아 두는 걸 권해요" ↔ 높음 "지금은 닫아 두는 걸 권해요"는 같은 행동
  const w1 = build(baseView()).input;
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '지금은 닫아 두는 걸 권해요.' }, w1, VCFG).ok, true);
});

test('EXPL-4c W-0·W-1인데 "열어도" → 실패(open), W-4는 통과', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const w1 = build(baseView()).input;
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '잠깐은 열어도 돼요.' }, w1, VCFG).reason, 'open');
  const w0 = build(baseView({ station: STATION_NO })).input;
  assert.equal(w0.window_rule, 'W-0');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '창문을 열어도 될 것 같아요.' }, w0, VCFG).reason, 'open');
  const w4 = build(baseView({ station: STATION_OK })).input;
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '창문 열어도 좋아요.' }, w4, VCFG).ok, true);
  // 검토 S2: openWords는 W-4를 뺀 모든 규칙, 공백 지운 문장으로도
  for (const t of ['창문을 여세요.', '짧게 환기해도 돼요.', '창문을 열어 두세요.', '창문을 열어두세요.', '열 어도 돼요.']) {
    assert.equal(E.validateExplain({ ...OK_OUT, summary: t }, w0, VCFG).reason, 'open', `W-0 ${t}`);
    assert.equal(E.validateExplain({ ...OK_OUT, summary: t }, w1, VCFG).reason, 'open', `W-1 ${t}`);
  }
  const w2 = build(baseView({ grade: '높음', total: 8, station: STATION_OK, aligned_count: 1, facilities: [ALIGNED('고려아연㈜온산제련소', 1.7)] })).input;
  assert.equal(w2.window_rule, 'W-2');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '잠깐은 열어도 돼요.' }, w2, VCFG).reason, 'open');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '창문을 여세요.' }, w4, VCFG).ok, true);
});

test('EXPL-4d 사업장 실명이 출력에 → 실패(realName)', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  const r = E.validateExplain({ ...OK_OUT, summary: '고려아연㈜온산제련소는 바람 방향이 아니에요.' }, input, VCFG);
  assert.equal(r.reason, 'realName');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '에스케이 에너지㈜ 쪽이에요.' }, input, VCFG).reason, 'realName');
});

// ---------- EXPL-5 형식 ----------

test('EXPL-5 JSON 아님·필드 없음·things_to_check 0개/4개/문자열 아님 → 실패', need(m, 'buildExplainInput', 'validateExplain'), () => {
  const { input } = build(baseView());
  assert.equal(E.validateExplain('이건 JSON이 아니에요', input, VCFG).reason, 'parse');
  assert.equal(E.validateExplain(null, input, VCFG).reason, 'shape');
  const { summary, ...noSummary } = OK_OUT;
  assert.equal(E.validateExplain(noSummary, input, VCFG).reason, 'shape');
  assert.equal(E.validateExplain({ ...OK_OUT, measured_vs_estimated: 3 }, input, VCFG).reason, 'shape');
  assert.equal(E.validateExplain({ ...OK_OUT, things_to_check: [] }, input, VCFG).reason, 'shape');
  assert.equal(E.validateExplain({ ...OK_OUT, things_to_check: ['가', '나', '다', '라'] }, input, VCFG).reason, 'shape');
  assert.equal(E.validateExplain({ ...OK_OUT, things_to_check: ['가', 2] }, input, VCFG).reason, 'shape');
  assert.equal(E.validateExplain({ ...OK_OUT, summary: '  ' }, input, VCFG).reason, 'shape');
});

// ---------- EXPL-6 템플릿 ----------

const SCENARIOS = {
  'W-1': () => baseView(),
  'W-4': () => baseView({ station: STATION_OK, unlocated: 0 }),
  'W-0 낮음': () => baseView({ station: STATION_NO, unlocated: 0 }),
  '높음(W-2)': () => baseView({ grade: '높음', total: 8, station: STATION_OK, unlocated: 0, aligned_count: 2,
    facilities: [ALIGNED('고려아연㈜온산제련소', 1.7), ALIGNED('에스케이에너지㈜', 2.8)] }),
  '보통 + W-0': () => baseView({ grade: '보통', total: 4, station: STATION_NO, unlocated: 0, aligned_count: 1,
    facilities: [fac('고려아연㈜온산제련소', { align: 1, dist: 2, level: 1, total: 4, distance_km: 3.4, delta_deg: 41 })] }),
  '정온': () => baseView({ station: STATION_OK, reasonKey: 'calm', unlocated: 0,
    wind: { vec: 200, wsd: 0.3, calm: true, phi: null, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null } }),
  '정온 + W-0': () => baseView({ station: STATION_NO, reasonKey: 'calm', unlocated: 0,
    wind: { vec: 200, wsd: 0.3, calm: true, phi: null, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null } }),
  '제외 + 위치 미확인 + 허용각': () => baseView({ station: STATION_OK, unlocated: 2 }),
  '구역 안': () => baseView({ grade: '높음', total: 7, station: STATION_OK, unlocated: 0, aligned_count: 1,
    facilities: [fac('고려아연㈜온산제련소', { align: 3, dist: 3, level: 1, total: 7, inside: true, distance_km: 0, delta_deg: null })] }),
  '사업장 없음': () => baseView({ station: STATION_OK, reasonKey: 'noFacility', facilities: [], unlocated: 0 }),
  '사업장 없음 + W-0': () => baseView({ station: STATION_NO, reasonKey: 'noFacility', facilities: [], unlocated: 0 }),
  '정온 + 구역 안': () => baseView({ station: STATION_OK, reasonKey: 'calm', unlocated: 0,
    wind: { vec: 200, wsd: 0.3, calm: true, phi: null, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null },
    facilities: [fac('고려아연㈜온산제련소', { inside: true, distance_km: 0, delta_deg: null })] }),
  '높음 + 더 가까운 제외': () => baseView({ grade: '높음', total: 6, station: STATION_OK, unlocated: 0, aligned_count: 1,
    facilities: [fac('에스케이에너지㈜', { excluded: true, distance_km: 1.2, delta_deg: 140 }), ALIGNED('고려아연㈜온산제련소', 2.8)] }),
  '높음 + 더 먼 제외': () => baseView({ grade: '높음', total: 6, station: STATION_OK, unlocated: 0, aligned_count: 1,
    facilities: [ALIGNED('고려아연㈜온산제련소', 1.7), fac('에스케이에너지㈜', { excluded: true, distance_km: 4.0, delta_deg: 140 })] }),
  '방위 이름 없음(설정 누락)': () => baseView({ station: STATION_OK, unlocated: 0 }),
};
const BUILD_OVER = { '방위 이름 없음(설정 누락)': { dirNames: undefined } };

for (const [name, mk] of Object.entries(SCENARIOS)) {
  test(`EXPL-6 템플릿 ${name} — 자리표시자 모두 채움 + 검증(숫자·금칙어·안내) 통과`, needTpl('buildExplainInput', 'fillTemplate', 'validateExplain'), () => {
    const { input } = build(mk(), BUILD_OVER[name]);
    const out = E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames });
    const s = JSON.stringify(out);
    assert.ok(out.summary.trim().length > 0, '요약이 비었음');
    assert.ok(!/\{\w+\}/.test(s), `자리표시자가 남음: ${s}`);
    assert.ok(!/undefined|null|NaN/.test(s), `빈 값이 문장에 들어감: ${s}`);
    const r = E.validateExplain(out, input, VCFG);
    assert.equal(r.ok, true, `${r.reason}: ${s}`);
  });
}

test('EXPL-6b 템플릿 내용 — 상황별 문장', needTpl('buildExplainInput', 'fillTemplate'), () => {
  const fill = (k) => { const { input } = build(SCENARIOS[k]()); return E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames }); };
  const all = (o) => [o.summary, o.measured_vs_estimated, ...o.things_to_check].join(' ');
  assert.match(fill('W-1').summary, /○○동 측정소의 초미세먼지 등급이 '나쁨'으로 측정돼/); // UI-6 itemNames 쉬운 이름 + 조사 없는 틀(사람 12/9)
  assert.match(fill('W-1').summary, /'낮음'/);
  assert.match(fill('W-4').summary, /열어도 좋아요/);
  assert.match(fill('W-4').summary, /15시/);
  assert.ok(!all(fill('W-0 낮음')).includes('열어도'));
  assert.match(fill('W-0 낮음').summary, /측정소 값을 불러오지 못해/);
  assert.match(fill('높음(W-2)').summary, /사업장 2곳/);
  assert.match(fill('높음(W-2)').summary, /약 1\.7km/);
  assert.match(fill('보통 + W-0').summary, /측정소 값을 불러오지 못해/);
  assert.match(fill('정온').summary, /바람이 거의 없어/);
  assert.ok(!fill('정온').summary.includes('주변 굴뚝 쪽 바람이 아니에요'), '정온인데 방향 문구');
  assert.match(fill('정온 + W-0').summary, /측정소 값을 불러오지 못해/);
  const ex = fill('제외 + 위치 미확인 + 허용각').summary;
  assert.match(ex, /약 5\.1km 떨어져 있지만/);
  assert.ok(!ex.includes('바람 판정에 넣지 않았어요'), 'UI-8 3: 위치 미확인 문장이 남음');
  assert.match(ex, /±29\.7°/);
  assert.match(ex, /9\.8°/);
  assert.match(fill('구역 안').summary, /구역 안에 있어/);
  assert.ok(!fill('구역 안').summary.includes('약 0km'), '구역 안인데 거리 0km 문장');
  assert.match(fill('W-1').measured_vs_estimated, /○○동 측정소/);
  for (const k of Object.keys(SCENARIOS)) {
    const o = fill(k);
    assert.ok(o.things_to_check.length >= 1 && o.things_to_check.length <= 3, k);
  }
  assert.ok(fill('W-0 낮음').things_to_check.some((t) => t.includes('예보')));
  // 검토 S4: 정온이면 구역 안 문장을 붙이지 않는다
  assert.ok(!fill('정온 + 구역 안').summary.includes('구역 안에 있어'));
  // 검토 S5: 제외 문장은 전체에서 가장 가까운 곳이 제외일 때만
  assert.match(fill('높음 + 더 가까운 제외').summary, /가장 가까운 사업장은 약 1\.2km 떨어져 있지만/);
  assert.ok(!fill('높음 + 더 먼 제외').summary.includes('떨어져 있지만'), '더 가까운 일치 사업장이 있는데 제외 문장');
  // 검토 S11: 사업장이 없으면 판정 작은 글씨(window_reason)로
  for (const k of ['사업장 없음', '사업장 없음 + W-0']) {
    const o = fill(k);
    assert.match(o.summary, /사업장이 없어요/, k);
    assert.ok(!o.summary.includes('굴뚝 쪽'), `${k}: 굴뚝 쪽 바람 문장`);
  }
  assert.ok(!all(fill('사업장 없음 + W-0')).includes('열어'));
  // 검토 S12: 값이 없는 자리표시자가 든 문장은 뺀다
  const nd = (() => { const { input } = build(SCENARIOS['방위 이름 없음(설정 누락)'](), { dirNames: undefined }); return E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames }); })();
  assert.ok(!/\{\w+\}/.test(JSON.stringify(nd)));
});

// ---------- EXPL-7 데모 시나리오 ----------

// F-19b w1·alert·calm 추가. 모의 경보는 main.js withAlertName처럼 이름을 붙여 넘긴다
const alertNamed = (a) => (a?.active ? { ...a, name: fillText(TEXT.alert.name, { item: TEXT.alert.itemNames[a.item] ?? a.item, level: a.level ?? TEXT.alert.levelUnknown }) } : a);
for (const key of ['w4', 'w0', 'high', 'w1', 'alert', 'calm']) {
  test(`EXPL-7 데모 ${key} — 키 없이 템플릿 해설이 나오고 검증 통과`, needTpl('buildExplainInput', 'fillTemplate', 'validateExplain', 'resolveExplain'), () => {
    const { $comment, ...demo0 } = JSON.parse(readFileSync(root(`data/fallback/demo-${key}.json`), 'utf8'));
    const demo = { ...demo0, alert: alertNamed(demo0.alert) };
    const v = { ...demo, advice: advise(demo) };
    const { input, nameMap } = build(v, { area: demo.home.label });
    assert.equal(input.aligned_facility_count, demo.aligned_count, '데모 aligned_count(judge 값) 그대로');
    if (key === 'alert') assert.deepEqual(input.alert, { name: '초미세먼지(PM2.5) 주의보' }, '모의 경보가 해설 입력에');
    if (key === 'calm') { assert.equal(input.stagnation_index, '높음'); assert.equal(input.wind.calm, true); }
    if (key === 'w1') assert.equal(input.window_rule, 'W-1');
    const cfg = { ...VCFG, realNames: [], templates: TEMPLATES, itemNames: TEXT.itemNames };
    const r = E.resolveExplain({ raw: null, error: 'noKey', input, nameMap, cfg });
    assert.equal(r.source, 'template');
    assert.equal(r.reason, 'noKey');
    assert.ok(r.output.summary.length > 0);
    assert.equal(E.validateExplain(E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames }), input, cfg).ok, true);
  });
}

// ---------- EXPL-8 실명 되돌리기 ----------

test('EXPL-8a 라벨 → 실명, 라벨이 남지 않음, 조사 앞에서도 바뀜', need(m, 'restoreNames'), () => {
  const out = { summary: '사업장 A는 가깝고 사업장 B도 있어요.', measured_vs_estimated: '사업장 A 값은 배출 농도예요.', things_to_check: ['사업장 B 쪽 바람을 확인해 보세요.'] };
  const r = E.restoreNames(out, { '사업장 A': '고려아연㈜온산제련소', '사업장 B': '에스케이에너지㈜' });
  assert.equal(r.summary, '고려아연㈜온산제련소는 가깝고 에스케이에너지㈜도 있어요.');
  assert.equal(r.measured_vs_estimated, '고려아연㈜온산제련소 값은 배출 농도예요.');
  assert.deepEqual(r.things_to_check, ['에스케이에너지㈜ 쪽 바람을 확인해 보세요.']);
  assert.ok(!JSON.stringify(r).includes('사업장 A') && !JSON.stringify(r).includes('사업장 B'));
  assert.equal(out.summary, '사업장 A는 가깝고 사업장 B도 있어요.', '원본을 바꾸면 안 됨');
});

test('EXPL-8b "사업장 A"가 "사업장 AB"의 일부를 잘못 바꾸지 않음, 실명 속 라벨 글자도 다시 바꾸지 않음', need(m, 'restoreNames'), () => {
  const r = E.restoreNames({ summary: '사업장 AB와 사업장 A', measured_vs_estimated: '', things_to_check: ['사업장 A'] },
    { '사업장 A': '가 사업장 B 공장', '사업장 AB': '나', '사업장 B': '다' });
  assert.equal(r.summary, '나와 가 사업장 B 공장');
  // 검토 S8: 앞에 글자가 붙은 경우("미사업장 A")는 바꾸지 않는다
  const r2 = E.restoreNames({ summary: '미사업장 A, (사업장 A)', measured_vs_estimated: '', things_to_check: ['x'] }, { '사업장 A': '가' });
  assert.equal(r2.summary, '미사업장 A, (가)');
});

test('EXPL-8c 검사 통과 → AI 해설(실명), 검사 실패·오류 → 템플릿(되돌리지 않은 LLM 문장 없음)', needTpl('buildExplainInput', 'resolveExplain'), () => {
  const { input, nameMap } = build(baseView());
  const cfg = { ...VCFG, templates: TEMPLATES, itemNames: TEXT.itemNames };
  const ok = E.resolveExplain({ raw: JSON.stringify(OK_OUT), input, nameMap, cfg });
  assert.equal(ok.source, 'ai');
  assert.equal(ok.reason, null);
  assert.match(ok.output.summary, /고려아연㈜온산제련소는 약 5\.1km/);
  assert.ok(!JSON.stringify(ok.output).includes('사업장 A'));

  const badRaw = JSON.stringify({ ...OK_OUT, summary: '사업장 A는 약 3.7km예요.' });
  const bad = E.resolveExplain({ raw: badRaw, input, nameMap, cfg });
  assert.equal(bad.source, 'template');
  assert.equal(bad.reason, 'number');
  assert.ok(!bad.output.summary.includes('3.7'));

  const quota = E.resolveExplain({ raw: null, error: 'quota', input, nameMap, cfg });
  assert.equal(quota.source, 'template');
  assert.equal(quota.reason, 'quota');
  assert.ok(!JSON.stringify(quota.output).includes('사업장 A'), '템플릿에 라벨이 남음');

  // 검토 S6: 실명 목록(cfg.realNames)이 비어도 nameMap의 실명은 검사한다
  const leak = JSON.stringify({ ...OK_OUT, summary: '에스케이에너지㈜는 바람 방향이 아니에요.' });
  const r3 = E.resolveExplain({ raw: leak, input, nameMap, cfg: { ...cfg, realNames: [] } });
  assert.equal(r3.source, 'template');
  assert.equal(r3.reason, 'realName');
});

// ---------- F-12·F-13 대기정체·경보가 채워진 경우 (tasks/F-12-13.md) ----------

// 템플릿은 PRD 11장 규칙 8대로 정온일 때 대기정체 문장을 넣는다(바람이 있으면 입력에만)
test('EXPL-STAG 대기정체 단계가 있으면 입력 stagnation_index에 그대로, 정온 템플릿에 대기정체 문장', needTpl('buildExplainInput', 'fillTemplate'), () => {
  const windy = build(baseView({ station: STATION_OK, stagnation_text: '보통' })).input;
  assert.equal(windy.stagnation_index, '보통');
  const calm = { vec: null, wsd: 0.3, calm: true, phi: null, phi_source: 'legacy', phi_plume: null, phi_wind: null, cls: null };
  const v = baseView({ station: STATION_OK, wind: calm, reasonKey: 'calmStagnant', grade: '보통', stagnation: { level: '높음', value: 75 }, stagnation_text: '높음' });
  const { input } = build(v);
  assert.equal(input.stagnation_index, '높음');
  const out = E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames });
  assert.match([out.summary, out.measured_vs_estimated, ...out.things_to_check].join(' '), /대기정체지수는 '높음'/);
});

test('EXPL-ALERT 경보 발령 중이면 입력 alert.name, W-1, 템플릿 w1Alert 경로(경보 이름 문장)', needTpl('buildExplainInput', 'fillTemplate'), () => {
  const alert = { active: true, item: 'PM10', level: '경보', district: '울산', area: '울산권역', issuedAt: '2026-02-22T22:00+09:00', name: '미세먼지(PM10) 경보' };
  const v = baseView({ station: STATION_OK, alert });
  const { input } = build(v);
  assert.deepEqual(input.alert, { name: '미세먼지(PM10) 경보' });
  assert.equal(input.window_rule, 'W-1');
  const out = E.fillTemplate(input, TEMPLATES, { itemNames: TEXT.itemNames });
  assert.match(out.summary, /미세먼지\(PM10\) 경보 발령 중이에요/);
  assert.match(out.summary, /닫아 두는 걸 권해요/);
});
