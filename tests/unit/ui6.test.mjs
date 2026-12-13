// UI-6 — 지도 먼저 보이는 한 화면 · 쉬운 말 · 칸 맞추기 (tasks/UI-6.md, PRD 9장 S1·S3·S4, 9.4·9.4.1, F-01·F-08·F-10·F-11, 13장)
// UI6-FLOW: 시작 화면(#start) 없음, 결과 칸은 늘 보임. emptyView(text, loading) — 처음·불러오는 중 기다림 문구(rules.json 키)
// UI6-DIR: windDirName(deg, dirNames) — 각도 → 16방위 이름(22.5° 칸, 화면 표시용 변환)
// UI6-TEXT: 바뀐·새 문구(카드 3장 표 그대로) + 금칙어 없음 + 1·2단계 문구에 W-·°·m/s·Δ·허용각 없음
// UI6-GRID: 같은 .card-head, 12칸 격자, 요약 3칸 summaryTiles(vm, text) — vm 값만(정온·확인 불가·없음 포함)
// UI6-DEMO: 예시·시나리오 버튼은 ?demo일 때만(isDemoMode), 주소 검색을 못 쓸 때는 실제 예시 3개만
// UI6-FOLD: 펼치기 버튼 3개(한 번에 하나, nextFold) + 지도에서 고른 사업장이면 "계산 과정 보기"가 열림
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const read = (p) => readFileSync(root(p), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const RULES = readJson('config/rules.json');
const TEXT = RULES.text;
const UI = TEXT.ui ?? {};

const cards = await load('js/ui/cards.js');
const panel = await load('js/ui/panel.js');
const mapMod = await load('js/ui/map.js');

const fill = (tpl, vars = {}) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
const demo = (k) => {
  const { $comment, ...d } = readJson(`data/fallback/demo-${k}.json`);
  return { ...d, facilities: d.facilities.map((f) => ({ id: f.label, ...f })) };
};
const html = read('index.html');
const at = (s) => html.indexOf(s);
const ORDER = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

// ---------- UI6-FLOW ----------
test('UI6-FLOW 시작 화면(#start)이 없고 결과 칸(#result)은 처음부터 보임', () => {
  assert.ok(!html.includes('id="start"'), '#start가 남음');
  const tag = /<section[^>]*id="result"[^>]*>/.exec(html)?.[0] ?? '';
  assert.ok(tag, '#result 없음');
  assert.ok(!/\shidden[\s>=]/.test(tag), '#result가 숨겨져 있음');
  const main = read('js/main.js');
  assert.ok(!/function showResult\(/.test(main), 'showResult(시작 ↔ 결과 숨김)가 남음');
  assert.ok(!/window\.scrollTo\(/.test(main), '결과 때 맨 위로 스크롤이 남음');
});

const NE = need(panel, 'emptyView');
test('UI6-FLOW emptyView — 처음 상태: 답 카드·요약 3칸·측정소 6칸·사업장 카드의 기다림 문구(rules.json)', NE, () => {
  const v = panel.mod.emptyView(TEXT);
  assert.equal(v.headline, UI.empty.headline);
  assert.equal(v.reason, UI.empty.reason);
  assert.equal(v.headline, '우리 집 주소를 넣어 주세요');
  assert.equal(v.reason, '울산 지역 주소를 고르면 지금 창문을 열어도 될지 알려 드려요'); // UI-7에서 바뀜
  assert.deepEqual(v.summary.map((s) => s.key), ['wind', 'air', 'stay']);
  assert.deepEqual(v.summary.map((s) => s.title), [UI.summary.wind, UI.summary.air, UI.summary.stay]);
  for (const s of v.summary) {
    assert.equal(s.value, '—');
    assert.deepEqual(s.lines, [UI.summary.waiting]);
  }
  assert.equal(UI.summary.waiting, '주소를 고르면 보여요');
  // 측정소 6칸 — 모두 none 칩 + 항목 이름(칸 높이 그대로)
  assert.deepEqual(v.tiles.map((t) => t.key), ORDER);
  for (const t of v.tiles) {
    assert.equal(t.grade, 'none');
    assert.equal(t.name, TEXT.itemNames[t.key]);
  }
  assert.equal(v.top, UI.summary.waiting);
});

test('UI6-FLOW emptyView(text, true) — 불러오는 중이면 같은 칸에 "불러오는 중이에요…"', NE, () => {
  const v = panel.mod.emptyView(TEXT, true);
  assert.equal(UI.empty.loading, '불러오는 중이에요…');
  assert.equal(v.headline, UI.empty.loading);
  assert.equal(v.reason, null);
  for (const s of v.summary) assert.deepEqual(s.lines, [UI.empty.loading]);
  assert.equal(v.top, UI.empty.loading);
  assert.equal(v.tiles.length, 6);
});

test('UI6-FLOW main.js — 처음 지도(initialView)·지도 위 안내·불러오는 중 aria-busy·답 카드 큰 글씨로 포커스', () => {
  const main = read('js/main.js');
  assert.ok(/aria-busy/.test(main), 'aria-busy 없음');
  assert.ok(/initialView/.test(main) || /initialView/.test(read('js/ui/map.js')), 'initialView를 쓰지 않음');
  assert.ok(/startHint/.test(main) || /startHint/.test(read('js/ui/map.js')), '지도 위 안내(startHint) 없음');
  assert.ok(/\.advice-headline[\s\S]{0,80}focus\(/.test(main), '답 카드 큰 글씨로 포커스 옮기기 없음');
  assert.deepEqual(UI.map.initialView, { lat: 35.5, lng: 129.27, level: 9 });
  assert.equal(UI.map.startHint, '지금은 울산 지역만 볼 수 있어요. 주소를 넣으면 우리 집 기준으로 보여 드려요'); // UI-7에서 바뀜
});

// ---------- UI6-DIR ----------
const ND = need(cards, 'windDirName');
const DIRS = TEXT.validation.dirNames;
test('UI6-DIR 각도 → 16방위 이름(22.5° 칸 — 경계 11.25°는 다음 칸)', ND, () => {
  const d = (deg) => cards.mod.windDirName(deg, DIRS);
  assert.equal(d(0), '북');
  assert.equal(d(11.24), '북');
  assert.equal(d(11.25), '북북동');
  assert.equal(d(61), '동북동');
  assert.equal(d(90), '동');
  assert.equal(d(190), '남');
  assert.equal(d(340), '북북서');
  assert.equal(d(348.74), '북북서');
  assert.equal(d(348.75), '북');
  assert.equal(d(360), '북');
});

test('UI6-DIR 값이 없거나 방위 이름표가 16개가 아니면 null', ND, () => {
  for (const v of [null, undefined, NaN, '90']) assert.equal(cards.mod.windDirName(v, DIRS), null, String(v));
  assert.equal(cards.mod.windDirName(90, DIRS.slice(0, 8)), null);
  assert.equal(cards.mod.windDirName(90, null), null);
});

// ---------- UI6-GRID 요약 3칸 ----------
const NS = need(panel, 'summaryTiles');
const OBS = (vm) => fill(UI.bottom.windObserved, { time: cards.mod.dayHourLabel(vm.base_time) });

test('UI6-GRID summaryTiles — 바람(초속·16방위·관측 시각) · 동네 공기(가장 나쁜 등급 + 항목) · 공기 머무름(없음 → 확인하지 못했어요)', NS, () => {
  const vm = demo('w4');
  const [wind, air, stay] = panel.mod.summaryTiles(vm, TEXT);
  assert.deepEqual(wind, {
    key: 'wind', title: UI.summary.wind, value: '초속 3.2m',
    lines: [fill(UI.bottom.windFrom, { dir: '북북서' }), OBS(vm)], hint: UI.bottom.windTail,
  });
  assert.equal(wind.lines[0], '북북서쪽에서 불어와요');
  // w4: 보통(PM10)·좋음(PM2.5)·보통(O₃)… → 가장 나쁜 등급은 보통, 같은 등급이면 앞 항목(미세먼지)
  assert.deepEqual(air, { key: 'air', title: UI.summary.air, value: '보통', lines: [TEXT.itemNames.pm10], grade: 'normal' });
  assert.deepEqual(stay, { key: 'stay', title: UI.summary.stay, value: null, lines: [TEXT.stagnation.unknown], hint: UI.summary.stayHint });
  assert.equal(TEXT.stagnation.unknown, '공기 머무름 정도는 확인하지 못했어요');
});

test('UI6-GRID summaryTiles — 정온이면 방향 대신 정온 문구, 공기 머무름은 단계 + "{hour}시 예보"', NS, () => {
  const vm = demo('calm');
  const [wind, , stay] = panel.mod.summaryTiles(vm, TEXT);
  assert.equal(wind.value, '초속 0.3m');
  assert.deepEqual(wind.lines, [TEXT.calmNote, OBS(vm)]);
  assert.equal(stay.value, '높음');
  assert.deepEqual(stay.lines, ['6시 예보']);
  assert.equal(fill(TEXT.stagnation.hour, { hour: 6 }), '6시 예보');
});

test('UI6-GRID summaryTiles — 측정소 나쁨은 그 등급 + 항목 이름, 확인 불가면 "확인하지 못했어요"', NS, () => {
  const air = (k) => panel.mod.summaryTiles(demo(k), TEXT)[1];
  assert.deepEqual(air('w1'), { key: 'air', title: UI.summary.air, value: '나쁨', lines: [TEXT.itemNames.pm25], grade: 'bad' });
  assert.deepEqual(air('w0'), { key: 'air', title: UI.summary.air, value: UI.summary.airUnknown, lines: [], grade: 'none' });
  assert.equal(UI.summary.airUnknown, '확인하지 못했어요');
  // 답 카드·"왜 그런가요?"와 같은 값(stationLineParts — UI-1 결정 A)
  for (const k of ['w4', 'high', 'w1', 'calm']) {
    const sl = cards.mod.stationLineParts(demo(k).station, TEXT);
    assert.equal(air(k).grade, sl.grade, k);
  }
});

test('UI6-GRID summaryTiles — 바람 자료가 없으면 바람 칸에 오류 문구(지도 칸은 그대로, UI-5 R3)', NS, () => {
  const [wind, air, stay] = panel.mod.summaryTiles({ windError: true, station: demo('w4').station, stagnation: null }, TEXT);
  assert.deepEqual(wind, { key: 'wind', title: UI.summary.wind, value: null, lines: [UI.main.windError], hint: null });
  assert.equal(air.value, '보통');
  assert.equal(stay.value, null);
});

test('UI6-GRID summaryTiles 입력 vm을 바꾸지 않음', NS, () => {
  const vm = demo('calm');
  const before = JSON.stringify(vm);
  panel.mod.summaryTiles(vm, TEXT);
  assert.equal(JSON.stringify(vm), before);
});

test('UI6-GRID 지도·측정소·사업장 카드 머리가 같은 .card-head, 12칸 격자 하나', () => {
  const mapCard = /<section[^>]*class="[^"]*map-card[^"]*"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
  assert.ok(mapCard.includes('class="card-head"'), '지도 카드 머리');
  const cardsSrc = read('js/ui/cards.js');
  assert.ok(/export function cardHead\([^)]*\) \{\s*return el\('div', \{ class: 'card-head' \}/.test(cardsSrc), 'cardHead 머리 하나');
  assert.ok(/export function renderStationCard[\s\S]*?cardHead\(/.test(cardsSrc), '측정소 카드 머리');
  assert.ok(/export function renderTopCard[\s\S]*?cardHead\(/.test(read('js/ui/panel.js')), '사업장 카드 머리');
  const css = read('css/style.css');
  assert.match(css, /grid-template-columns:\s*repeat\(12,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.card-head\s*\{/);
  // 지도 카드 8 · 오른쪽 열 4 · 펼치기 버튼 4·4·4
  assert.match(css, /\.map-card\s*\{[^}]*grid-column:\s*span 8/);
  assert.match(css, /\.col-side\s*\{[^}]*grid-column:\s*span 4/);
  assert.match(css, /\.fold-btn\s*\{[^}]*grid-column:\s*span 4/);
});

test('UI6-GRID 배치 순서 — 답 카드 → 지도 → 측정소 → 사업장 → 펼치기 버튼 → 펼친 내용', () => {
  const order = ['id="advice-card"', 'class="card map-card', 'id="station-card"', 'id="top-card"', 'data-fold="fold-why"', 'id="fold-area"'];
  const pos = order.map(at);
  pos.forEach((p, i) => assert.ok(p > 0, `${order[i]} 없음`));
  for (let i = 1; i < pos.length; i++) assert.ok(pos[i] > pos[i - 1], `${order[i]} 자리`);
  assert.ok(at('id="summary"') > at('id="advice-card"') && at('id="summary"') < at('class="card map-card'), '요약 3칸은 답 카드 안');
});

// ---------- UI6-DEMO ----------
const NM = need(cards, 'isDemoMode');
test('UI6-DEMO isDemoMode — 주소에 ?demo가 있을 때만', NM, () => {
  assert.equal(cards.mod.isDemoMode('?demo'), true);
  assert.equal(cards.mod.isDemoMode('?demo=1'), true);
  assert.equal(cards.mod.isDemoMode('?a=1&demo'), true);
  assert.equal(cards.mod.isDemoMode(''), false);
  assert.equal(cards.mod.isDemoMode('?demos'), false);
  assert.equal(cards.mod.isDemoMode(undefined), false);
});

test('UI6-DEMO 예시·시나리오 버튼은 처음에 숨긴 발표용 줄(#demo-row) 안, 주소 검색 불가 줄에는 실제 예시 3개만', () => {
  const row = /<div[^>]*id="demo-row"[^>]*>([\s\S]*?)<\/div>\s*<!-- \/demo-row -->/.exec(html);
  assert.ok(row, '#demo-row 없음');
  assert.match(row[0], /id="demo-row"[^>]*hidden/);
  assert.equal((row[1].match(/data-example=/g) ?? []).length, 3);
  assert.equal((row[1].match(/data-demo=/g) ?? []).length, 6);
  assert.ok(row[1].includes(UI.demo.label), '발표용 예시: 머리말');
  const fb = /<div[^>]*id="addr-fallback"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  assert.ok(fb, '#addr-fallback 없음');
  assert.match(fb[0], /id="addr-fallback"[^>]*hidden/);
  assert.equal((fb[1].match(/data-example=/g) ?? []).length, 3);
  assert.equal((fb[1].match(/data-demo=/g) ?? []).length, 0);
  // 두 줄 밖에는 예시·시나리오 버튼이 없음
  const rest = html.replace(row[0], '').replace(fb[0], '');
  assert.ok(!/data-(example|demo)=/.test(rest), '첫 화면에 예시·시나리오 버튼');
});

test('UI6-DEMO 시나리오 버튼 = 쉬운 이름(rules.json ui.demo.scenarios), W-번호는 title에만', () => {
  const want = {
    w4: '공기도 바람도 좋을 때', w0: '측정소 값을 못 받았을 때', high: '바람이 사업장 쪽에서 올 때',
    w1: '측정소 공기가 나쁠 때', alert: '경보가 내렸을 때(모의)', calm: '바람이 거의 없을 때',
  };
  assert.deepEqual(UI.demo.scenarios, want);
  for (const [k, label] of Object.entries(want)) {
    const btn = new RegExp(`<button[^>]*data-demo="${k}"[^>]*>([^<]*)</button>`).exec(html);
    assert.ok(btn, `data-demo="${k}" 없음`);
    assert.equal(btn[1], label, k);
    assert.match(btn[0], /title="[^"]*W-/, `${k} title에 W-번호`);
  }
  assert.equal(UI.demo.label, '발표용 예시:');
});

test('UI6-DEMO main.js가 ?demo·주소 검색 가능 여부로 두 줄을 보임', () => {
  const main = read('js/main.js');
  assert.ok(/isDemoMode\(location\.search\)/.test(main), 'isDemoMode(location.search) 없음');
  assert.ok(/addr-fallback/.test(main), '주소 검색 불가 줄을 쓰지 않음');
});

// ---------- UI6-FOLD ----------
const NF = need(cards, 'nextFold');
test('UI6-FOLD nextFold — 한 번에 하나, 같은 버튼을 다시 누르면 닫힘', NF, () => {
  assert.equal(cards.mod.nextFold(null, 'fold-why'), 'fold-why');
  assert.equal(cards.mod.nextFold('fold-why', 'fold-calc'), 'fold-calc');
  assert.equal(cards.mod.nextFold('fold-calc', 'fold-calc'), null);
});

test('UI6-FOLD 펼치기 버튼 3개(aria-expanded false·aria-controls) + 아래 전체 폭 영역 하나에 내용 3개(처음 숨김)', () => {
  const btns = [...html.matchAll(/<button[^>]*class="fold-btn"[^>]*>[^<]*<\/button>/g)].map((m) => m[0]);
  assert.equal(btns.length, 3);
  const ids = ['fold-why', 'fold-explain', 'fold-calc'];
  const labels = [UI.fold.why, UI.fold.explain, UI.fold.calc];
  btns.forEach((b, i) => {
    assert.match(b, /aria-expanded="false"/);
    assert.match(b, new RegExp(`aria-controls="${ids[i]}"`));
    assert.match(b, new RegExp(`data-fold="${ids[i]}"`));
    assert.ok(b.includes(`>${labels[i]}<`), `${ids[i]} 버튼 글자`);
  });
  assert.equal(UI.fold.calc, '계산 과정 보기');
  assert.equal(UI.fold.explain, 'AI 해설 보기');
  const area = at('id="fold-area"');
  for (const id of ids) {
    const tag = new RegExp(`<div[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? '';
    assert.match(tag, /class="[^"]*fold-panel/, `${id} fold-panel`);
    assert.match(tag, /\shidden/, `${id} 처음 숨김`);
    assert.ok(at(`id="${id}"`) > area, `${id}가 펼친 내용 영역 밖`);
  }
  // 내용은 그대로 — 쉬운 이유 · AI 해설 카드 · 근거 표·지도 표·시각 칩
  assert.ok(at('id="why-body"') > at('id="fold-why"') && at('id="why-body"') < at('id="fold-explain"'));
  assert.ok(at('id="explain-card"') > at('id="fold-explain"') && at('id="explain-card"') < at('id="fold-calc"'));
  for (const id of ['source-times', 'evidence', 'map-list']) assert.ok(at(`id="${id}"`) > at('id="fold-calc"'), `#${id}가 계산 과정 보기 밖`);
  assert.ok(!/<details[^>]*id="fold-/.test(html), '펼치기가 아직 <details>');
});

test('UI6-FOLD 지도에서 고른 사업장이면 "계산 과정 보기"를 엶(markFacilityRows reveal), 숨긴 펼침 안은 접힌 곳(isFolded)', () => {
  const src = read('js/ui/cards.js');
  const mark = /export function markFacilityRows[\s\S]*?\r?\n}\r?\n/.exec(src)?.[0] ?? '';
  assert.ok(/\.fold-panel/.test(mark) && /openFold\(/.test(mark), 'markFacilityRows가 펼침 영역을 열지 않음');
  assert.match(src, /export const isFolded = [^\n]*\.fold-panel\[hidden\]/);
});

// ---------- UI6-TEXT ----------
const strings = (o) => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strings) : []);
const FORBIDDEN = RULES.explain.forbidden;

test('UI6-TEXT 바꾼 문구 — 카드 3장 표 그대로', () => {
  const eq = (v, want, name) => assert.equal(v, want, name);
  // 3.1
  eq(UI.head.criteria, '어떻게 판단하나요?', 'ui.head.criteria');
  eq(fill(UI.head.radiusTime, { radius: 10, time: '15시' }), '주변 10km · 15시 기준', 'ui.head.radiusTime');
  eq(TEXT.addressUnavailable, '주소 검색을 쓸 수 없어요 — 예시 위치로 볼 수 있어요', 'addressUnavailable');
  eq(UI.main.noKey, '지금 자료를 받지 못해 저장해 둔 자료로 보여 드려요', 'ui.main.noKey');
  eq(UI.main.liveBadge, '실시간 자료', 'ui.main.liveBadge');
  eq(UI.main.snapshotBadge, '저장해 둔 자료', 'ui.main.snapshotBadge');
  eq(UI.main.demoBadge, '발표용 가상 예시예요 — 사업장·측정값은 실제가 아니에요', 'ui.main.demoBadge');
  // 3.2
  eq(TEXT.badges.stationOk, '동네 공기도 확인했어요', 'badges.stationOk');
  eq(TEXT.badges.measured, '동네 공기 측정값 때문이에요', 'badges.measured');
  eq(TEXT['높음'].reason, '지금 바람으로 보면 주변 사업장 쪽에서 우리 집 쪽으로 불어올 수 있어요', '높음.reason');
  eq(TEXT['보통'].reason, '지금 바람으로 보면 일부 사업장 쪽 바람이 우리 집 가까이로 올 수 있어요', '보통.reason');
  eq(fill(TEXT.reasons.noFacility, { radius: 10 }), '우리 집 10km 안에는 굴뚝을 재는 사업장이 없어요', 'reasons.noFacility');
  eq(TEXT.calmNote, '바람이 거의 없어 어느 쪽에서 오는지 알기 어려워요', 'calmNote');
  eq(fill(TEXT.footer, { time: '11/29 15시' }), '(11/29 15시 기준 · 참고용)', 'footer');
  assert.deepEqual(TEXT.itemNames, { pm10: '미세먼지', pm25: '초미세먼지', o3: '오존', no2: '이산화질소', so2: '아황산가스', co: '일산화탄소' });
  // 3.3
  eq(fill(UI.tiles.chip, { time: '14시' }), '14시 측정', 'ui.tiles.chip');
  eq(fill(UI.bottom.windSpeed, { wsd: 4.1 }), '초속 4.1m', 'ui.bottom.windSpeed');
  eq(fill(UI.bottom.windFrom, { dir: '동북동' }), '동북동쪽에서 불어와요', 'ui.bottom.windFrom');
  eq(fill(UI.map.windBox, { dir: '동북동', wsd: 4.1 }), '동북동쪽에서 불어와요 · 초속 4.1m', 'ui.map.windBox');
  eq(UI.why.nearTitle, '지금 살펴볼 사업장', 'ui.why.nearTitle');
  eq(fill(TEXT.stagnation.line, { level: '보통', hour: 11 }), '공기 머무름: 보통 · 11시 예보', 'stagnation.line');
  eq(UI.summary.stayHint, '높을수록 공기가 잘 안 흩어져요', 'ui.summary.stayHint');
  eq(TEXT.mapDetailToggle, '지도 더 보기', 'mapDetailToggle');
  eq(UI.map.legendSectorShort, '지금 바람이 불어오는 쪽 (퍼지는 범위 예측 아님)', 'ui.map.legendSectorShort');
  eq(UI.map.title, '우리 집 주변 지도', 'ui.map.title');
  // 3.4
  eq(TEXT.panel.colStd, '허용 기준', 'panel.colStd');
  eq(TEXT.panel.colValue, '지금 값', 'panel.colValue');
  eq(TEXT.panel.colPct, '기준의 몇 %', 'panel.colPct');
  eq(fill(TEXT.panel.multiStack, { n: 2 }), '굴뚝 2개 중 항목마다 가장 높은 값', 'panel.multiStack');
  eq(fill(TEXT.panel.approx, { r: 1 }), '위치는 대략 1km 안쪽이에요', 'panel.approx');
});

test('UI6-TEXT 범례 꼬리 "영향권" 없음(D2 — 퍼지는 범위 예측 아님)', () => {
  for (const k of ['legendSectorShort', 'legendWind']) {
    assert.ok(!UI.map[k].includes('영향권'), `ui.map.${k}`); // check-ignore
    assert.ok(UI.map[k].includes('퍼지는 범위 예측 아님'), `ui.map.${k}`);
  }
});

test('UI6-TEXT 새·바뀐 문구 금칙어 없음(허용 표현 없이)', () => {
  const all = [...strings(UI), ...strings(TEXT.badges), ...strings(TEXT.itemNames), ...strings(TEXT.stagnation), ...strings(TEXT.panel),
    TEXT['높음'].reason, TEXT['보통'].reason, TEXT.reasons.noFacility, TEXT.calmNote, TEXT.footer, TEXT.addressUnavailable, TEXT.mapDetailToggle];
  for (const s of all) for (const w of FORBIDDEN) assert.ok(!s.includes(w), `금칙어 "${w}": ${s}`);
});

// 1·2단계 화면(첫 화면·"왜 그런가요?"·사업장 패널) 문구 — 3단계 "계산 과정 보기"(근거 표·계산식·허용각·Δ·지도 더 보기 범례)는 제외
test('UI6-TEXT 1·2단계 문구에 W-·°·m/s·Δ·허용각이 없음', () => {
  const easy = [
    ...strings(UI.summary), ...strings(UI.empty), ...strings(UI.head), ...strings(UI.tiles), ...strings(UI.why), ...strings(UI.demo),
    UI.bottom.windSpeed, UI.bottom.windFrom, UI.bottom.windObserved, UI.bottom.windTail, UI.map.windBox, UI.map.legendSectorShort,
    UI.map.legendHomeShort, UI.map.legendFacilityShort, UI.map.title, UI.map.startHint, UI.main.noKey, UI.main.liveBadge, UI.main.snapshotBadge, UI.main.demoBadge,
    ...strings(TEXT.badges), ...strings(TEXT.itemNames), TEXT.stagnation.line, TEXT.stagnation.hour, TEXT.stagnation.unknown,
    TEXT['높음'].reason, TEXT['보통'].reason, TEXT['낮음'].reason, TEXT.reasons.noFacility, TEXT.calmNote, TEXT.footer,
    TEXT.panel.colStd, TEXT.panel.colValue, TEXT.panel.colPct, TEXT.panel.multiStack, TEXT.panel.approx, TEXT.mapDetailToggle,
  ];
  for (const s of easy) {
    assert.equal(typeof s, 'string', `문구 없음: ${s}`);
    for (const bad of ['W-', '°', 'm/s', 'Δ', '허용각']) assert.ok(!s.includes(bad), `"${bad}": ${s}`);
  }
  // index.html 첫 화면 글자(태그·주석·속성 빼고, 계산 과정 보기 안 제외)
  const shown = html.slice(0, at('id="fold-calc"')).replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ');
  for (const bad of ['W-', '°', 'm/s', 'Δ', '허용각']) assert.ok(!shown.includes(bad), `index.html 첫 화면에 "${bad}"`);
});

test('UI6-TEXT index.html 머리 띠 — 입력칸 안내·[찾기]·어떻게 판단하나요?, 반경 글자는 머리 띠에서 뺌', () => {
  const head = /<header[^>]*class="topbar"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? '';
  assert.match(head, /id="addr"[^>]*placeholder="울산 우리 집 도로명 주소 \(예: 삼산로 274\)"/);
  assert.match(head, /<button type="submit"[^>]*>찾기<\/button>/);
  assert.ok(head.includes(`>${UI.head.criteria}<`), '어떻게 판단하나요?');
  assert.ok(!head.includes('head-radius'), '머리 띠에 반경');
  // 주소 후보·안내는 입력칸 아래 떠 있는 상자(#addr-out이 머리 띠 안 검색 칸 옆)
  assert.ok(head.includes('id="addr-out"'), '#addr-out이 머리 띠 밖(화면을 밂)');
});

test('UI6-TEXT 패널 위치 줄 — 원(A·B)이면 "위치는 대략 r km 안쪽이에요", 구역·정확은 그대로(AI 입력용 precisionLabel은 그대로)', need(panel, 'panelPlace'), () => {
  const circle = (r) => [{ type: 'circle', lat: 35.5, lng: 129.3, r_km: r }];
  const f = (precision, r, inside = false) => ({ precision, shapes: circle(r), score: { inside } });
  assert.equal(panel.mod.panelPlace(f('B', 1), TEXT), '위치는 대략 1km 안쪽이에요');
  assert.equal(panel.mod.panelPlace(f('A', 0.5), TEXT), '위치는 대략 0.5km 안쪽이에요');
  assert.equal(panel.mod.panelPlace(f('A', 0.2), TEXT), cards.mod.precisionLabel(f('A', 0.2)));
  assert.equal(panel.mod.panelPlace(f('B', 1, true), TEXT), '구역 안');
  assert.equal(panel.mod.panelPlace({ precision: 'C', shapes: [{ type: 'site', origin: 'vworld', rings: [[]] }], score: {} }, TEXT), '구역(지적도 기준)');
  assert.equal(cards.mod.precisionLabel(f('B', 1)), '대략 ±1km', 'AI 입력·근거 표용은 그대로');
});

// ---------- UI6-R 검토 반영(사람 결정 12/9 — R1·R2·R3·R5·R6·R7·R10, 기본 해설 W-1 틀) ----------
test('UI6-R1·R2 문구 — 높음·보통 이유는 가능성 표현, 범례 이름은 "지금 바람이 불어오는 쪽"', () => {
  for (const k of ['높음', '보통']) {
    assert.ok(TEXT[k].reason.startsWith('지금 바람으로 보면'), `${k}.reason`);
    assert.match(TEXT[k].reason, /수 있어요$/, `${k}.reason 단정`);
  }
  assert.ok(UI.map.legendSectorShort.startsWith('지금 바람이 불어오는 쪽'));
  const tpl = readJson('data/explain_templates.json');
  assert.ok(tpl.summary.w1.includes("{item} 등급이 '{level}'으로"), '기본 해설 W-1 틀');
  assert.ok(!tpl.summary.w1.includes('이(가)'));
});

const NN = need(panel, 'whyNotes');
test('UI6-R7 whyNotes — "왜 그런가요?" 안 안내 줄: 바람 꼬리(결과 있을 때) + 공기 머무름 설명(값 있을 때)', NN, () => {
  const base = demo('w4');
  const notes = (vm) => panel.mod.whyNotes(vm, TEXT);
  assert.deepEqual(notes({ ...base, stagnation: null }), [UI.bottom.windTail]);
  assert.deepEqual(notes({ ...base, stagnation: { level: '높음' } }), [UI.bottom.windTail, UI.summary.stayHint]);
  assert.deepEqual(notes({ ...base, windError: true, wind: null, stagnation: { level: '높음' } }), [UI.summary.stayHint]);
  const panelSrc = read('js/ui/panel.js');
  assert.match(panelSrc, /whyNotes\(vm, text\)/, 'renderWhy가 whyNotes를 그림');
});

test('UI6-R3·R5·R10 main.js·map.js — 실패면 처음 상태, 처음 지도 다시 그리기는 seq로, 판정 없는 지도는 "지도 더 보기" 끔', () => {
  const main = read('js/main.js');
  const fail = /if \(rulesRes\.status !== 'fulfilled' \|\| snapRes\.status !== 'fulfilled'\) \{([\s\S]*?)\n  \}/.exec(main)?.[1] ?? '';
  assert.match(fail, /showStart\(/, 'showPlace 실패 분기가 처음 상태로 돌아가지 않음(R3)');
  const refresh = /function refreshForSites\(\) \{([\s\S]*?)\n\}/.exec(main)?.[1] ?? '';
  assert.match(refresh, /startSeq === requestSeq/, 'refreshForSites 처음 상태 분기가 requestSeq를 안 봄(R5)');
  const judge = /function showJudgeParts\(show\) \{([\s\S]*?)\n\}/.exec(main)?.[1] ?? '';
  assert.match(judge, /aria-pressed', 'false'/, '숨길 때 "지도 더 보기" 눌림 상태를 풀지 않음(R10)');
  const map = read('js/ui/map.js');
  const plain = /export async function renderPlainMap\([\s\S]*?\n\}/.exec(map)?.[0] ?? '';
  assert.match(plain, /detail = false/, 'renderPlainMap이 자세히 상태를 끄지 않음(R10)');
});

test('UI6-R6 지도 대체 문구·aria-label — 판정 없는 지도는 "표" 안내 없이', () => {
  for (const k of ['ariaStart', 'ariaHome', 'ariaResult', 'fallbackPlain']) assert.ok(UI.map[k], `ui.map.${k}`);
  for (const k of ['ariaStart', 'ariaHome', 'fallbackPlain']) assert.ok(!UI.map[k].includes('표에'), `${k}에 없는 표 안내`);
  const label = /id="map"[^>]*aria-label="([^"]*)"/.exec(html)?.[1];
  assert.equal(label, UI.map.ariaStart, '처음 상태 aria-label');
  const map = read('js/ui/map.js');
  assert.match(map, /u\.ariaHome : u\.ariaStart/);
  assert.match(map, /ui\.map\.ariaResult/);
  assert.match(map, /u\.fallbackPlain/);
  const NONE = /위반|불법|초과 배출|안전해요|안전합니다|위험해요|위험합니다|괜찮아요|괜찮습니다|영향권/; // check-ignore
  for (const k of ['ariaStart', 'ariaHome', 'ariaResult', 'fallbackPlain']) assert.ok(!NONE.test(UI.map[k]), k);
});

// ---------- UI6-P 재확인 참고 반영(사람 결정 12/9 — P2·P3·P5) ----------
test('UI6-P2 읽기 실패 → 처음 상태로 갈 때 눌림 상태를 풀고, 주소 선택이었으면 큰 글씨로 포커스를 돌려줌', () => {
  const main = read('js/main.js');
  const fail = /if \(rulesRes\.status !== 'fulfilled' \|\| snapRes\.status !== 'fulfilled'\) \{([\s\S]*?)\n  \}/.exec(main)?.[1] ?? '';
  const i = fail.indexOf('showStart(');
  assert.ok(i >= 0);
  assert.ok(fail.indexOf('pressed(null)') > i, 'showStart 뒤 pressed(null)');
  assert.match(fail.slice(i), /if \(focus\) focusHeadline\(\)/, 'focus면 다시 포커스');
});

test('UI6-P3 지도 대체 문구 — 화면 읽기 프로그램도 같은 문구(aria-label), 결과 지도 문구는 "계산 과정 보기의 표"', () => {
  assert.ok(UI.map.fallback.startsWith('지도를 불러오지 못했어요. 계산 과정 보기의 표에서'), 'ui.map.fallback');
  assert.ok(UI.map.ariaResult.includes('계산 과정 보기의 표'));
  const map = read('js/ui/map.js');
  const ensure = /async function ensureMap\([\s\S]*?\n\}/.exec(map)?.[0] ?? '';
  assert.match(ensure, /mapEl\.setAttribute\('aria-label', fallback\)/, 'SDK 실패 때 aria-label을 대체 문구로');
});

test('UI6-P5 금칙어 검사 — 허용 표현 없음(ui.md "예외 없음")', () => {
  const src = read('scripts/check.mjs');
  assert.match(src, /const ALLOWED_PHRASES = \[\];/);
});

// ---------- UI6-S 화면 확인 반영(사람 Live Server 12/9) ----------
// < 900px에서 .col-side가 display: contents면 그 자식(#station-card·#top-card)이 12칸 격자의 직접 칸이 되는데,
// .result > *(전체 폭) 규칙은 손자에 닿지 않아 1칸(약 32px)이 됐다 — 풀어 낸 상자의 자식도 전체 폭이어야 한다
test('UI6-S < 900px 한 열 — display: contents로 푼 상자의 자식은 grid-column 1 / -1', () => {
  const css = read('css/style.css');
  const start = css.indexOf('@media (max-width: 899px)');
  assert.ok(start >= 0, '< 900px 블록 없음');
  let depth = 0, end = start;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) { end = i; break; }
  }
  const block = css.slice(start, end);
  const rules = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const unwrapped = rules.filter((r) => /display:\s*contents/.test(r.body)).flatMap((r) => r.sel.split(',').map((s) => s.trim()));
  assert.ok(unwrapped.includes('.col-side'), '.col-side가 display: contents가 아님(배치 바뀜 — 이 검사도 다시 볼 것)');
  for (const sel of unwrapped) {
    const ok = rules.some((r) => r.sel.split(',').map((s) => s.trim()).includes(`${sel} > *`) && /grid-column:\s*1\s*\/\s*-1/.test(r.body));
    assert.ok(ok, `${sel} > * { grid-column: 1 / -1 } 없음 — 자식이 격자 1칸 폭이 됨`);
  }
});
