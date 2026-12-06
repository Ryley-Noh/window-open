// DEMO — 시연 시나리오 파일(data/fallback/demo-*.json) 검사 (F-19b, PRD 18.1 D2-1·준비 규칙, 8.4·8.4.1, T6·T11·T14)
// DEMO-J: 파일의 grade·total·reasonKey·aligned_count가 같은 입력으로 judge()를 다시 돌린 값과 같다(파일과 코드가 어긋나면 실패)
// DEMO-1~3: 새 시나리오 3종(w1·alert·calm)의 decideWindowAdvice 결과(rule·headline·badge·reasonKey)
// DEMO-A·DEMO-S: 모의 경보·대기정체가 alertState()·pickStagnation() 결과 모양 그대로(실제 경로와 같은 코드를 타게)
// DEMO-SIM: 모의 표시는 simulated:true일 때만, 실제 alertState() 결과에는 붙지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(root(p), 'utf8'));
const TEXT = readJson('config/rules.json').text;

const g = await load('js/core/grade.js');
const r = await load('js/core/rules.js');
const z = await load('js/core/zone.js');
const al = await load('js/core/alert.js');
const sg = await load('js/core/stagnation.js');
const cards = await load('js/ui/cards.js');

const OLD = ['w4', 'w0', 'high'];
const NEW = ['w1', 'alert', 'calm'];
const demoPath = (k) => `data/fallback/demo-${k}.json`;
const demo = (k) => {
  const { $comment, ...d } = readJson(demoPath(k));
  return d;
};
const has = (k) => existsSync(root(demoPath(k)));

// 데모 파일 → judge 입력. 원은 zone.js circleRing(앱 facilityRings와 같은 16각형), 다각형은 링 그대로.
// φ는 halfAngle()로 다시 정한다(데모 파일은 안정도 없이 v0.4 폴백) — 파일의 wind.phi와도 맞춰 본다
function rejudge(d) {
  const rings = (f) => f.shapes.flatMap((s) => (s.type === 'circle'
    ? [z.mod.circleRing({ lat: s.lat, lng: s.lng }, s.r_km)] : s.rings));
  const facilities = d.facilities.map((f) => ({ id: f.label, name: f.label, rings: rings(f), levelPct: f.level_pct }));
  const h = r.mod.halfAngle(d.wind.wsd, null, null);
  const out = g.mod.judge({
    facilities, home: { lat: d.home.lat, lng: d.home.lng }, wind: { vec: d.wind.vec, wsd: d.wind.wsd }, phi: h.phi,
    stagnation: d.stagnation?.value ?? null, station: d.station, radiusKm: d.radius_km,
  });
  return { h, out };
}

// main.js makeW1Reason·withAlertName과 같은 채우기(테스트용)
const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const alertName = (a) => fill(TEXT.alert.name, { item: TEXT.alert.itemNames[a.item] ?? a.item, level: a.level ?? TEXT.alert.levelUnknown });
const w1Reason = (station) => (badItem, alert) => (badItem
  ? fill(TEXT.w1ReasonMeasured, { station: station?.name ?? '', item: TEXT.itemNames[badItem[0]] ?? badItem[0], level: badItem[1] })
  : fill(TEXT.w1ReasonAlert, { alertName: alert?.name ?? '' }));
function advise(d) {
  const a = d.alert?.active ? { ...d.alert, name: alertName(d.alert) } : d.alert;
  return g.mod.decideWindowAdvice({ grade: d.grade, reasonKey: d.reasonKey, station: d.station, alert: a, text: { ...TEXT, w1Reason: w1Reason(d.station) } });
}

const NJ = need(g, 'judge');
const NR = need(r, 'halfAngle');

// ---------- DEMO-J 파일 = judge() ----------
for (const k of [...OLD, ...NEW]) {
  test(`DEMO-J ${k} — grade·total·reasonKey·aligned_count가 judge() 결과와 같다`, has(k) ? (NJ.skip ? NJ : NR) : { skip: `${demoPath(k)} 없음` }, () => {
    const d = demo(k);
    const { h, out } = rejudge(d);
    assert.equal(d.wind.phi, h.phi, 'wind.phi = halfAngle() 결과');
    assert.equal(d.wind.calm, !!h.calm, 'wind.calm = halfAngle() 정온 여부');
    assert.equal(d.grade, out.grade, 'grade');
    assert.equal(d.total, out.total, 'total');
    assert.equal(d.reasonKey, out.reasonKey, 'reasonKey');
    assert.equal(d.aligned_count, out.alignedCount, 'aligned_count');
  });
}

// F-UI2 DEMO-J 확장 — 계산식 줄(formulaText)이 쓰는 max_s·bonus도 judge() 값 그대로(파일과 코드가 어긋나면 실패, 고치지 말고 보고)
for (const k of [...OLD, ...NEW]) {
  test(`DEMO-J ${k} — max_s·bonus가 judge() maxS·bonus와 같다 (F-UI2)`, has(k) ? NJ : { skip: `${demoPath(k)} 없음` }, () => {
    const d = demo(k);
    const { out } = rejudge(d);
    assert.equal(d.max_s, out.maxS, 'max_s');
    assert.deepEqual(d.bonus, out.bonus, 'bonus');
    assert.equal(d.total, d.max_s + d.bonus.stagnation + d.bonus.station, 'total = max_s + 가산');
  });
}

// 새 시나리오는 사업장 목록(순서·점수·top)까지 judge() 그대로
for (const k of NEW) {
  test(`DEMO-J ${k} — 사업장 순서·점수·top이 judge() scored 그대로`, has(k) ? NJ : { skip: `${demoPath(k)} 없음` }, () => {
    const d = demo(k);
    const { out } = rejudge(d);
    assert.deepEqual(d.facilities.map((f) => f.label), out.scored.map((s) => s.id), '순서');
    out.scored.forEach((s, i) => {
      const f = d.facilities[i];
      for (const key of ['align', 'dist', 'level', 'total', 'excluded', 'inside']) assert.equal(f.score[key], s[key], `${s.id} ${key}`);
      assert.equal(f.score.distance_km, Math.round(s.distanceKm * 100) / 100, `${s.id} distance_km`);
      assert.equal(f.score.delta_deg, s.deltaDeg == null ? null : Math.round(s.deltaDeg * 10) / 10, `${s.id} delta_deg`);
      assert.equal(f.top, i < out.top.length, `${s.id} top`);
    });
  });
}

// ---------- DEMO-1~3 창문 안내 ----------
const NA = need(g, 'decideWindowAdvice');
test('DEMO-1 w1 — 판정 낮음 + PM2.5 나쁨 → W-1 "닫아 두는 걸 권해요" + 측정값 배지 (D2-1, T11)', has('w1') ? NA : { skip: 'demo-w1 없음' }, () => {
  const d = demo('w1');
  assert.equal(d.grade, '낮음');
  assert.equal(d.reasonKey, 'default');
  assert.equal(d.alert, null, '경보 없음');
  assert.equal(d.station.grades.pm25, '나쁨');
  const bad = Object.entries(d.station.grades).filter(([, v]) => v === '나쁨' || v === '매우나쁨');
  assert.deepEqual(bad, [['pm25', '나쁨']], '나쁨은 PM2.5 하나');
  const a = advise(d);
  assert.equal(a.rule, 'W-1');
  assert.equal(a.headline, TEXT.w1);
  assert.equal(a.badge, 'measured');
  assert.deepEqual(a.sub, [fill(TEXT.w1ReasonMeasured, { station: d.station.name, item: TEXT.itemNames.pm25, level: '나쁨' })]);
});
test('DEMO-2 alert — 판정 낮음 + 측정소 보통 이하 + PM2.5 주의보(모의) → W-1 경보 문구 (F-12, T14)', has('alert') ? NA : { skip: 'demo-alert 없음' }, () => {
  const d = demo('alert');
  assert.equal(d.grade, '낮음');
  assert.equal(d.reasonKey, 'default');
  assert.ok(Object.values(d.station.grades).every((v) => v === '좋음' || v === '보통'), '측정소 전 항목 보통 이하');
  assert.equal(d.alert.active, true);
  assert.equal(d.alert.item, 'PM25');
  const a = advise(d);
  assert.equal(a.rule, 'W-1');
  assert.equal(a.headline, TEXT.w1);
  assert.equal(a.badge, 'measured');
  assert.deepEqual(a.sub, [fill(TEXT.w1ReasonAlert, { alertName: '초미세먼지(PM2.5) 주의보' })]);
});
test('DEMO-3 calm — WSD 0.3 + 3km 이내 + 대기정체 75 → 보통·calmStagnant → W-3 "환기는 짧게" (8.4 정온, T6)', has('calm') ? NA : { skip: 'demo-calm 없음' }, () => {
  const d = demo('calm');
  assert.equal(d.wind.wsd, 0.3);
  assert.equal(d.wind.calm, true);
  assert.equal(d.wind.phi, null, '정온이면 φ 없음(부채꼴 없음)');
  assert.equal(d.stagnation.value, 75);
  assert.equal(d.stagnation_text, '높음');
  assert.ok(d.facilities.some((f) => f.score.distance_km <= 3 && !f.score.inside), '3km 이내 사업장(도형 밖)');
  assert.ok(d.facilities.every((f) => !f.score.inside), '집은 사업장 도형 밖(18.1 준비 규칙)');
  assert.equal(d.grade, '보통');
  assert.equal(d.reasonKey, 'calmStagnant');
  const a = advise(d);
  assert.equal(a.rule, 'W-3');
  assert.equal(a.headline, TEXT['보통'].headline);
  assert.equal(a.badge, 'stackWind');
  assert.deepEqual(a.sub, [TEXT.reasons.calmStagnant]);
  assert.ok(!a.sub.includes(TEXT['낮음'].reason), '정온이면 "굴뚝 쪽 바람이 아니에요"를 붙이지 않는다');
});

// 기존 3종은 이미 정해진 안내 그대로(회귀)
test('DEMO-0 기존 w4·w0·high 안내 그대로 (W-4·W-0·W-2)', NA, () => {
  assert.equal(advise(demo('w4')).rule, 'W-4');
  assert.equal(advise(demo('w0')).rule, 'W-0');
  assert.equal(advise(demo('high')).rule, 'W-2');
});

// ---------- DEMO-A·DEMO-S 실제 경로와 같은 모양 ----------
const PM25_ROW = readJson('tests/fixtures/airkorea_alarm_2026_pm25.sample.json').response.body.items.find((x) => x.districtName === '울산');

test('DEMO-A alert — 모의 경보 = 같은 시각의 alertState() 결과 + simulated:true (해제 없음, base_time보다 앞서 발령)', has('alert') ? need(al, 'alertState', 'normalizePmAlarm') : { skip: 'demo-alert 없음' }, () => {
  const d = demo('alert');
  const { simulated, ...rest } = d.alert;
  assert.equal(simulated, true);
  // 울산 PM2.5 fixture 행 모양에서 발령 날짜·시각만 모의 값으로, 해제 빈칸(발령 중)
  const [date, time] = [rest.issuedAt.slice(0, 10), rest.issuedAt.slice(11, 16)];
  const row = { ...PM25_ROW, issueDate: date, dataDate: date, issueTime: time, clearDate: '', clearTime: '', clearVal: '' };
  const state = al.mod.alertState([{ ok: true, rows: [al.mod.normalizePmAlarm(row, 'PM25')] }], new Date(d.base_time), '울산');
  assert.deepEqual(rest, state);
  assert.ok(Date.parse(rest.issuedAt) < Date.parse(d.base_time), '발령 시각 < base_time');
});

test('DEMO-S calm — 대기정체 = 같은 시각의 pickStagnation() 결과 그대로', has('calm') ? need(sg, 'pickStagnation') : { skip: 'demo-calm 없음' }, () => {
  const d = demo('calm');
  const item = { date: d.stagnation.issuedAt, [d.stagnation.slot]: String(d.stagnation.value) };
  assert.deepEqual(d.stagnation, sg.mod.pickStagnation(item, new Date(d.base_time)));
  assert.equal(d.stagnation_text, d.stagnation.level);
});

test('DEMO-B base_time은 기존 시나리오와 같다', () => {
  for (const k of NEW.filter(has)) assert.equal(demo(k).base_time, demo('w4').base_time, k);
});

// ---------- DEMO-SIM 모의 표시 ----------
const NS = need(cards, 'alertDemoTag');
test('DEMO-SIM simulated:true인 경보에만 모의 표시, 실제 alertState() 결과·경보 없음에는 붙지 않음', NS, () => {
  const tag = TEXT.alert.demoTag;
  assert.ok(typeof tag === 'string' && tag.length > 0, 'rules.json text.alert.demoTag');
  if (has('alert')) assert.equal(cards.mod.alertDemoTag(demo('alert').alert, TEXT.alert), tag);
  // 실제 경로: fixture 울산 PM2.5 주의보가 발령 중이던 시각의 alertState() 결과
  const real = al.mod.alertState([{ ok: true, rows: [al.mod.normalizePmAlarm(PM25_ROW, 'PM25')] }], new Date('2026-03-24T10:00+09:00'), '울산');
  assert.equal(real.active, true);
  assert.equal(cards.mod.alertDemoTag(real, TEXT.alert), null);
  assert.equal(cards.mod.alertDemoTag({ ...real, simulated: 'true' }, TEXT.alert), null, '불리언 true만');
  assert.equal(cards.mod.alertDemoTag(null, TEXT.alert), null);
  assert.equal(cards.mod.alertDemoTag({ active: false, simulated: true }, TEXT.alert), null, '발령 중일 때만');
  // 모의 값은 새 시나리오 alert 파일 하나에만
  for (const k of [...OLD, ...NEW].filter(has)) {
    if (k !== 'alert') assert.ok(!JSON.stringify(demo(k)).includes('"simulated"'), `${k}에 simulated 없음`);
  }
});

test('DEMO-SIM 모의 경보 배너 문구 — "울산권역에 초미세먼지(PM2.5) 주의보 발령 중이에요"', has('alert') ? need(cards, 'alertBannerText') : { skip: 'demo-alert 없음' }, () => {
  const a = demo('alert').alert;
  assert.equal(cards.mod.alertBannerText({ ...a, name: alertName(a) }, TEXT.alert).main, '울산권역에 초미세먼지(PM2.5) 주의보 발령 중이에요');
});
