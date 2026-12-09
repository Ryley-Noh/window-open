// F-UI2 근거 표 위 계산식·등급 구간 (PRD 9장 "계산식 펼치기", 8.3 (8)(9), 8.4, Q-22)
// FORMULA-1~6: 경로별 문장 / FORMULA-W: W-1·W-0 이음 / FORMULA-BAND: 구간 줄 숫자 = GRADE_DEFAULTS
// FORMULA-SUM: 화면 함수는 점수를 더하거나 빼지 않는다 — total ≠ maxS + 가산이면 문장을 만들지 않고 경고
// 문구는 config/rules.json text.formula.* (사람 --accept-rules)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const TEXT = JSON.parse(readFileSync(new URL('../../config/rules.json', import.meta.url), 'utf8')).text;
const cards = await load('js/ui/cards.js');
const grade = await load('js/core/grade.js');
const B = grade.mod?.GRADE_DEFAULTS;
const N = need(cards, 'formulaText');
const f = (vm, bounds = B) => cards.mod.formulaText(vm, TEXT, bounds);

const ST_OK = { ok: true, grades: { pm10: '보통', pm25: '보통', o3: '좋음', no2: '좋음', so2: '좋음', co: '좋음' } };
const W3 = { rule: 'W-3', headline: TEXT['보통'].headline };
const vm = (o) => ({
  reasonKey: 'default', grade: '낮음', total: 0, max_s: 0,
  bonus: { stagnation: 0, station: 0, stationItems: [] },
  stagnation: null, stagnation_text: null, station: ST_OK, advice: { rule: 'W-4', headline: TEXT['낮음'].headline }, ...o,
});
const stag = (level) => ({ stagnation: { level }, stagnation_text: level });

test('FORMULA-1 default — 사업장 최고 5 + 대기정체 높음 1 = 6 → 높음', N, () => {
  const r = f(vm({ grade: '높음', total: 6, max_s: 5, bonus: { stagnation: 1, station: 0, stationItems: [] }, ...stag('높음'), advice: { rule: 'W-2', headline: TEXT['높음'].headline } }));
  assert.equal(r.line, '사업장 최고 5 + 대기정체 높음 1 = 6 → 높음');
});

test('FORMULA-2 가산 없음 — 사업장 최고 2 = 2 → 낮음 (대기정체 보통 0은 쓰지 않음)', N, () => {
  const r = f(vm({ grade: '낮음', total: 2, max_s: 2, ...stag('보통') }));
  assert.equal(r.line, '사업장 최고 2 = 2 → 낮음');
});

test('FORMULA-3 측정소 가산 — 사업장 최고 4 + 측정소 SO₂ 나쁨 1 = 5 → 보통 (NO₂는 좋음이라 쓰지 않음)', N, () => {
  const station = { ok: true, grades: { ...ST_OK.grades, so2: '나쁨' } };
  const r = f(vm({ grade: '보통', total: 5, max_s: 4, bonus: { stagnation: 0, station: 1, stationItems: ['so2'] }, station, advice: W3 }));
  assert.equal(r.line, '사업장 최고 4 + 측정소 아황산가스 나쁨 1 = 5 → 보통'); // UI-6 itemNames 쉬운 이름
  // 둘 다 나쁨 이상이면 둘 다 적되 가산은 1
  const both = { ok: true, grades: { ...ST_OK.grades, no2: '매우나쁨', so2: '나쁨' } };
  const r2 = f(vm({ grade: '보통', total: 5, max_s: 4, bonus: { stagnation: 0, station: 1, stationItems: ['no2', 'so2'] }, station: both, advice: W3 }));
  assert.equal(r2.line, '사업장 최고 4 + 측정소 이산화질소 매우나쁨·아황산가스 나쁨 1 = 5 → 보통');
});

test('FORMULA-4 calm — 바람이 거의 없어 사업장 점수 0 + 대기정체 보통 0 = 0 → 낮음', N, () => {
  const r = f(vm({ reasonKey: 'calm', grade: '낮음', total: 0, max_s: 0, ...stag('보통') }));
  assert.equal(r.line, '바람이 거의 없어 사업장 점수 0 + 대기정체 보통 0 = 0 → 낮음');
  // 대기정체 확인 불가면 그 항은 빠진다
  assert.equal(f(vm({ reasonKey: 'calm' })).line, '바람이 거의 없어 사업장 점수 0 = 0 → 낮음');
});

test('FORMULA-5 calmStagnant — 합계·구간 대신 규칙 이름', N, () => {
  const r = f(vm({ reasonKey: 'calmStagnant', grade: '보통', total: 1, max_s: 0, bonus: { stagnation: 1, station: 0, stationItems: [] }, ...stag('높음'), advice: W3 }));
  assert.equal(r.line, '정온 규칙(바람 거의 없음 · 3km 안 사업장 · 대기정체 높음) → 보통');
  assert.equal(r.band, null, '구간 줄 없음');
});

test('FORMULA-6 noFacility — 반경 안 사업장 없음 → 낮음', N, () => {
  const r = f(vm({ reasonKey: 'noFacility', grade: '낮음', total: 0, max_s: 0 }));
  assert.equal(r.line, '반경 안 사업장 없음 → 낮음');
  assert.equal(r.band, null);
  // 가산이 있어도 등급은 규칙대로 낮음 — 문장도 받은 grade 그대로
  const r2 = f(vm({ reasonKey: 'noFacility', grade: '낮음', total: 2, max_s: 0, bonus: { stagnation: 2, station: 0, stationItems: [] }, ...stag('매우높음') }));
  assert.equal(r2.line, '반경 안 사업장 없음 → 낮음');
});

test('FORMULA-W W-1·W-0이면 계산식 뒤에 창문 안내 규칙을 잇는다 — W-1은 PRD 9장대로 항목·경보 이름 포함 (등급·점수는 그대로)', N, () => {
  const W1 = { rule: 'W-1', headline: TEXT.w1 };
  const pm = { ok: true, grades: { ...ST_OK.grades, pm25: '나쁨' } };
  const w1 = f(vm({ grade: '낮음', total: 2, max_s: 2, station: pm, advice: W1 }));
  assert.equal(w1.line, `사업장 최고 2 = 2 → 낮음 · 측정소 초미세먼지 나쁨 → W-1 측정값 기준으로 "${TEXT.w1}"`);
  // 경보만(측정소는 보통 이하) → 경보 이름
  const alert = { active: true, name: '초미세먼지(PM2.5) 주의보' };
  const wa = f(vm({ grade: '낮음', total: 0, max_s: 0, alert, advice: W1 }));
  assert.equal(wa.line, `사업장 최고 0 = 0 → 낮음 · 초미세먼지(PM2.5) 주의보 발령 중 → W-1 측정값 기준으로 "${TEXT.w1}"`);
  // 둘 다 + 여러 항목(PRD 9장 항목 이름 순서)
  const two = { ok: true, grades: { ...ST_OK.grades, pm10: '매우나쁨', so2: '나쁨' } };
  const wb = f(vm({ grade: '보통', total: 4, max_s: 3, bonus: { stagnation: 0, station: 1, stationItems: ['so2'] }, station: two, alert, advice: W1 }));
  assert.ok(wb.line.endsWith(` → 보통 · 측정소 미세먼지 매우나쁨·아황산가스 나쁨 · 초미세먼지(PM2.5) 주의보 발령 중 → W-1 측정값 기준으로 "${TEXT.w1}"`), wb.line);
  // W-0은 그대로(정온 + W-0 문장도 그대로 — 사람 결정 12/6)
  const w0 = f(vm({ grade: '낮음', total: 1, max_s: 1, station: { ok: false, grades: {} }, advice: { rule: 'W-0', headline: TEXT.w0Low } }));
  assert.equal(w0.line, `사업장 최고 1 = 1 → 낮음 → W-0 측정소 값 확인 불가로 "${TEXT.w0Low}"`);
  // W-2~W-4는 잇지 않는다
  assert.ok(!f(vm({ total: 2, max_s: 2 })).line.includes('→ W-'));
  // 규칙 이름 경로에도 잇는다
  const cs = f(vm({ reasonKey: 'calmStagnant', grade: '보통', total: 1, max_s: 0, bonus: { stagnation: 1, station: 0, stationItems: [] }, ...stag('높음'), station: pm, advice: W1 }));
  assert.ok(cs.line.endsWith(`→ 보통 · 측정소 초미세먼지 나쁨 → W-1 측정값 기준으로 "${TEXT.w1}"`), cs.line);
});

test('FORMULA-BAND 구간 줄 숫자 = GRADE_DEFAULTS (화면에 6·3을 직접 쓰지 않음)', N, () => {
  const r = f(vm({ total: 2, max_s: 2 }));
  assert.equal(r.band, `높음 ${B.high} 이상 · 보통 ${B.mid}~${B.high - 1} · 낮음 ${B.mid - 1} 이하`);
  assert.equal(r.band, '높음 6 이상 · 보통 3~5 · 낮음 2 이하');
  // 다른 경계를 넘기면 그대로 따라간다(숫자를 문구에 박지 않았다는 확인)
  assert.equal(f(vm({ total: 2, max_s: 2 }), { high: 7, mid: 4 }).band, '높음 7 이상 · 보통 4~6 · 낮음 3 이하');
  assert.ok(!/\d/.test(TEXT.formula.band), 'text.formula.band에 숫자 없음');
});

test('FORMULA-SUM total ≠ maxS + 가산이면 문장을 만들지 않고 콘솔 경고 (어긋남을 숨기지 않음)', N, (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(f(vm({ total: 6, max_s: 5 })), null);
  assert.equal(warn.mock.callCount(), 1);
  // maxS·bonus가 없는 뷰(옛 저장 데이터)도 만들지 않는다
  assert.equal(f(vm({ max_s: undefined })), null);
  assert.equal(f(vm({ bonus: null })), null);
  assert.equal(warn.mock.callCount(), 3);
});
