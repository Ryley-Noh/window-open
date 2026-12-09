// UI-1 — 답 카드 상태·측정소 등급 키·측정소 한 줄·새 문구 키 (tasks/UI-1.md, PRD 9.2 S3·9.4·9.5·8.4.1)
// UI1-STATE: adviceState(vm) — 창문 그림 상태는 advice.rule·grade에서만(새 판단 없음). W-0은 낮음일 때만 check(사람 결정 12/7 B)
// UI1-GRADE: 측정소 등급 이름 → data-grade 키
// UI1-STATION: 측정소 한 줄 — W-1과 같은 6개 항목·같은 순서(W-1 → W-0)로 고른다(사람 결정 12/7 A로 확정).
//   확인 불가 문구는 text.stationLine.unknown "확인 못 함"(UI-3 D2 B 사람 결정 12/7 — 배지·작은 글씨와 같은 문장이 겹치지 않게 짧게)
// UI1-TEXT: rules.json text.stationLine·text.noticeBar 있음 + 금칙어 없음 + index.html 하단 바가 같은 문구
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(root(p), 'utf8'));
const RULES = readJson('config/rules.json');
const TEXT = RULES.text;

const cards = await load('js/ui/cards.js');
const g = await load('js/core/grade.js');

const demo = (k) => {
  const { $comment, ...d } = readJson(`data/fallback/demo-${k}.json`);
  return d;
};
// demo.test.mjs와 같은 안내 만들기(main.js makeW1Reason·withAlertName과 같은 채우기)
const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const alertName = (a) => fill(TEXT.alert.name, { item: TEXT.alert.itemNames[a.item] ?? a.item, level: a.level ?? TEXT.alert.levelUnknown });
const w1Reason = (station) => (badItem, alert) => (badItem
  ? fill(TEXT.w1ReasonMeasured, { station: station?.name ?? '', item: TEXT.itemNames[badItem[0]] ?? badItem[0], level: badItem[1] })
  : fill(TEXT.w1ReasonAlert, { alertName: alert?.name ?? '' }));
function withAdvice(d) {
  const alert = d.alert?.active ? { ...d.alert, name: alertName(d.alert) } : d.alert;
  const advice = g.mod.decideWindowAdvice({ grade: d.grade, reasonKey: d.reasonKey, station: d.station, alert, text: { ...TEXT, w1Reason: w1Reason(d.station) } });
  return { ...d, alert, advice };
}

const NS = need(cards, 'adviceState');
const NG = need(cards, 'gradeKey');
const NL = need(cards, 'stationLineParts');

// ---------- UI1-STATE ----------
const SCENARIO_STATE = { w4: ['W-4', 'open'], w0: ['W-0', 'check'], high: ['W-2', 'close'], w1: ['W-1', 'close'], alert: ['W-1', 'close'], calm: ['W-3', 'short'] };
for (const [k, [rule, state]] of Object.entries(SCENARIO_STATE)) {
  test(`UI1-STATE 시나리오 ${k} — ${rule} → ${state}`, need(g, 'decideWindowAdvice').skip ? need(g, 'decideWindowAdvice') : NS, () => {
    const vm = withAdvice(demo(k));
    assert.equal(vm.advice.rule, rule);
    assert.equal(cards.mod.adviceState(vm), state);
  });
}

test('UI1-STATE 네 경로 — 예시 vm 고정 기대값', NS, () => {
  const s = (rule, grade) => cards.mod.adviceState({ grade, advice: { rule } });
  // open: W-4(낮음·확인됨)에서만
  assert.equal(s('W-4', '낮음'), 'open');
  // short: W-3(보통 — 정온·대기정체 규칙 포함)
  assert.equal(s('W-3', '보통'), 'short');
  // close: W-2(높음)·W-1(등급과 무관)
  assert.equal(s('W-2', '높음'), 'close');
  assert.equal(s('W-1', '낮음'), 'close');
  assert.equal(s('W-1', '보통'), 'close');
  // check: W-0 + 낮음 — 열림 그림을 쓰지 않는다(PRD 8.4.1). W-0 + 보통·높음은 큰 글씨(등급 headline)와 같은 행동 그림(사람 결정 12/7 B)
  assert.equal(s('W-0', '낮음'), 'check');
  assert.equal(s('W-0', '보통'), 'short');
  assert.equal(s('W-0', '높음'), 'close');
  // 알 수 없는 등급·규칙 → short(지금 adviceTone 기본값과 같음)
  assert.equal(s(undefined, undefined), 'short');
});

test('UI1-STATE open은 W-4에서만 — 다른 규칙·등급 조합 전부 open 아님', NS, () => {
  for (const rule of ['W-0', 'W-1', 'W-2', 'W-3', 'W-4']) {
    for (const grade of ['높음', '보통', '낮음']) {
      const st = cards.mod.adviceState({ grade, advice: { rule } });
      if (st === 'open') assert.equal(rule, 'W-4', `${rule}·${grade}가 open`);
    }
  }
});

// ---------- UI1-GRADE ----------
test('UI1-GRADE 등급 이름 → data-grade 키', NG, () => {
  const k = cards.mod.gradeKey;
  assert.equal(k('좋음'), 'good');
  assert.equal(k('보통'), 'normal');
  assert.equal(k('나쁨'), 'bad');
  assert.equal(k('매우나쁨'), 'verybad');
  for (const v of [null, undefined, '', '모름', '점검중', '측정자료확인중']) assert.equal(k(v), 'none', String(v));
});

// ---------- UI1-STATION ----------
const st = (grades, ok = true) => ({ name: '선암동', ok, grades: { pm10: null, pm25: null, o3: null, no2: null, so2: null, co: null, ...grades } });

test('UI1-STATION 확인됨 — 가장 나쁜 등급, 나쁨 미만이면 항목 이름 없음', NL, () => {
  const p = cards.mod.stationLineParts(demo('w4').station, TEXT);
  assert.deepEqual(p, { grade: 'normal', label: TEXT.stationLine.label, value: '보통' });
  const good = cards.mod.stationLineParts(st({ pm10: '좋음', pm25: '좋음' }), TEXT);
  assert.deepEqual(good, { grade: 'good', label: TEXT.stationLine.label, value: '좋음' });
});

test('UI1-STATION 나쁨 이상 — 등급 + 항목 이름(시나리오 w1: PM2.5 나쁨)', NL, () => {
  const p = cards.mod.stationLineParts(demo('w1').station, TEXT);
  assert.deepEqual(p, { grade: 'bad', label: TEXT.stationLine.label, value: fill(TEXT.stationLine.levelItem, { level: '나쁨', item: '초미세먼지' }) }); // UI-6 itemNames 쉬운 이름
  const vb = cards.mod.stationLineParts(st({ pm10: '매우나쁨', pm25: '나쁨' }), TEXT);
  assert.equal(vb.grade, 'verybad');
  assert.equal(vb.value, fill(TEXT.stationLine.levelItem, { level: '매우나쁨', item: '미세먼지' })); // UI-6 itemNames 쉬운 이름
});

test('UI1-STATION 확인 불가 — none + text.stationLine.unknown(UI-3 D2 B — 배지·작은 글씨와 겹치지 않게 짧게)', NL, () => {
  const none = { grade: 'none', label: TEXT.stationLine.label, value: TEXT.stationLine.unknown };
  assert.deepEqual(cards.mod.stationLineParts(demo('w0').station, TEXT), none);
  assert.deepEqual(cards.mod.stationLineParts(null, TEXT), none);
  assert.deepEqual(cards.mod.stationLineParts(st({ pm10: '좋음', pm25: '좋음' }, false), TEXT), none);
});

test('UI1-STATION 한 항목만 있음 — PM2.5 없으면 확인 불가(PRD 8.4.1 확인됨 정의)', NL, () => {
  assert.deepEqual(cards.mod.stationLineParts(st({ pm10: '좋음' }), TEXT), { grade: 'none', label: TEXT.stationLine.label, value: TEXT.stationLine.unknown });
  assert.deepEqual(cards.mod.stationLineParts(st({ pm25: '보통' }), TEXT), { grade: 'none', label: TEXT.stationLine.label, value: TEXT.stationLine.unknown });
});

test('UI1-STATION 확인 불가여도 나쁨 항목이 있으면 그 등급(W-1이 W-0보다 먼저 — 큰 글씨와 어긋나지 않게)', NL, () => {
  const p = cards.mod.stationLineParts(st({ pm10: '좋음', o3: '나쁨' }), TEXT);
  assert.deepEqual(p, { grade: 'bad', label: TEXT.stationLine.label, value: fill(TEXT.stationLine.levelItem, { level: '나쁨', item: TEXT.itemNames.o3 }) });
});

test('UI1-STATION 큰 글씨와 같은 편 — 측정소만으로 W-1이면 한 줄도 나쁨 이상, 아니면 나쁨 미만', NL.skip ? NL : need(g, 'decideWindowAdvice'), () => {
  const cases = [
    st({ pm10: '좋음', pm25: '좋음' }), st({ pm10: '보통', pm25: '나쁨' }), st({ pm10: '좋음', pm25: '좋음', so2: '매우나쁨' }),
    st({ pm10: '좋음' }), st({ co: '나쁨' }), st({}, false), demo('w4').station, demo('w1').station, demo('w0').station,
  ];
  for (const station of cases) {
    const advice = g.mod.decideWindowAdvice({ grade: '낮음', reasonKey: 'default', station, alert: null, text: { ...TEXT, w1Reason: () => '' } });
    const p = cards.mod.stationLineParts(station, TEXT);
    assert.equal(['bad', 'verybad'].includes(p.grade), advice.rule === 'W-1', JSON.stringify(station.grades));
    if (advice.rule === 'W-0') assert.equal(p.grade, 'none');
  }
});

// ---------- UI1-TEXT ----------
const FORBIDDEN = RULES.explain.forbidden;
const ALLOWED = []; // UI-6 D2 — 범례 꼬리가 "퍼지는 범위 예측 아님"이 되어 허용 표현 없음(사람 12/9)
const clean = (s) => ALLOWED.reduce((a, w) => a.split(w).join(''), String(s));

test('UI1-TEXT text.stationLine·text.noticeBar 있음 + 금칙어 없음', () => {
  const sl = TEXT.stationLine;
  const nb = TEXT.noticeBar;
  assert.equal(typeof sl?.label, 'string');
  assert.match(sl?.levelItem ?? '', /\{level\}/);
  assert.match(sl?.levelItem ?? '', /\{item\}/);
  assert.equal(typeof nb?.text, 'string');
  assert.equal(typeof nb?.more, 'string');
  for (const s of [sl.label, sl.levelItem, nb.text, nb.more]) {
    for (const w of FORBIDDEN) assert.ok(!clean(s).includes(w), `금칙어 "${w}": ${s}`);
  }
});

test('UI1-TEXT index.html 하단 안내 바 = rules.json noticeBar 문구 + [자세히] → #disclaimer 전문', () => {
  const html = readFileSync(root('index.html'), 'utf8');
  const bar = /<aside[^>]*class="notice-bar"[^>]*>([\s\S]*?)<\/aside>/.exec(html);
  assert.ok(bar, 'index.html에 .notice-bar 없음');
  assert.ok(bar[1].includes(TEXT.noticeBar.text), '하단 바 문구가 rules.json text.noticeBar.text와 다름');
  assert.match(bar[1], new RegExp(`<a href="#disclaimer"[^>]*>${TEXT.noticeBar.more}</a>`));
  assert.match(html, /<footer[^>]*id="disclaimer"/);
  // 시작 화면 .note(같은 내용)·결과 상단 짧은 면책은 바로 옮겼으므로 없다
  assert.ok(!/<p class="note">/.test(html), '시작 화면 .note가 남아 있음');
  assert.ok(!/disclaimer-short/.test(html), '결과 상단 짧은 면책이 남아 있음');
});

// ---------- 검토 반영(Codex 2차 막음 1·고칠 것 1) ----------
test('UI1-STATION 예상 밖 등급 문자열 — 예외 없이 none(등급 순서에 없는 값은 고르지 않음)', NL, () => {
  const none = { grade: 'none', label: TEXT.stationLine.label, value: TEXT.stationLine.unknown };
  assert.deepEqual(cards.mod.stationLineParts(st({ pm10: '측정자료확인중', pm25: '모름' }), TEXT), none);
  assert.deepEqual(cards.mod.stationLineParts(st({ pm10: {}, pm25: 3 }), TEXT), none);
  // 한 항목만 알 수 있는 등급이면 그 등급(확인 여부는 stationConfirmed 그대로)
  assert.deepEqual(cards.mod.stationLineParts(st({ pm10: '좋음', pm25: '모름' }), TEXT), { grade: 'good', label: TEXT.stationLine.label, value: '좋음' });
});

test('UI1-STATE W-4라도 판정이 낮음이 아니면(깨진 vm) open 아님', NS, () => {
  for (const grade of [null, undefined, '보통', '높음']) {
    assert.notEqual(cards.mod.adviceState({ grade, advice: { rule: 'W-4' } }), 'open', String(grade));
  }
});
