// UI-2 — 지도 단순화·정보 상자·공장 상세 패널 (tasks/UI-2.md, PRD 9장 S3·S4, 9.4·9.4.1, 10.1, 8.3 (7))
// UI2-ROWS: panelRows(stacks) — 항목별 기준 대비가 가장 높은 배출구 값, 값 없는 항목 제외, 기준 없음은 pct null
// UI2-WIND: 풍향 관문 결과(score.align·excluded·inside, wind.calm) → 바람 문장(새 계산 없음)
// UI2-TOGGLE: "지도 자세히" 상태 → 그릴 층·범례 목록
// UI2-PANEL: 패널 상태 — 열기·같은 사업장 다시 → 닫기·Esc·× → 연 요소로 포커스 돌려줌(가짜 함수)
// UI2-TEXT: 새 키 text.mapInfo.*·text.panel.*·text.mapDetailToggle + 금칙어
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(root(p), 'utf8'));
const RULES = readJson('config/rules.json');
const TEXT = RULES.text;

const panel = await load('js/ui/panel.js');
const mapMod = await load('js/ui/map.js');
const cards = await load('js/ui/cards.js');
const tmsParse = await load('js/core/tmsParse.js');
const rules = await load('js/core/rules.js');

// 배출구 하나(tmsParse parseStack 결과 모양에서 화면에 넘기는 것만)
const stack = (code, items, time = '2026-11-23 23:30') => ({
  stackCode: code, time,
  items: Object.fromEntries(Object.entries(items).map(([k, [value, std]]) => [k, {
    value, std, pct: value != null && std != null && std > 0 ? (value / std) * 100 : null,
  }])),
});

// ---------- UI2-ROWS ----------
const NR = need(panel, 'panelRows');

test('UI2-ROWS 배출구 여러 개 — 항목마다 기준 대비가 가장 높은 배출구 값 한 줄, 항목 순서는 TMS 7종 순서', NR, () => {
  const out = panel.mod.panelRows([
    stack('1', { nox: [26.92, 103.6], sox: [2.49, 93.8] }),
    stack('2', { nox: [80, 100], sox: [1, 93.8], tsp: [0.5, 10] }),
  ]);
  assert.equal(out.stackCount, 2);
  assert.deepEqual(out.rows.map((r) => r.key), ['tsp', 'sox', 'nox']);
  const nox = out.rows.find((r) => r.key === 'nox');
  assert.equal(nox.stackCode, '2');
  assert.equal(nox.value, 80);
  assert.equal(nox.std, 100);
  assert.equal(nox.pct, 80);
  assert.equal(out.rows.find((r) => r.key === 'sox').stackCode, '1');
});

test('UI2-ROWS 값 없는 항목은 행을 빼고, 전부 없으면 rows 빈 배열', NR, () => {
  const out = panel.mod.panelRows([stack('1', { nox: [null, 100], sox: [3, 50] })]);
  assert.deepEqual(out.rows.map((r) => r.key), ['sox']);
  assert.deepEqual(panel.mod.panelRows([stack('1', { nox: [null, 100] })]).rows, []);
  assert.deepEqual(panel.mod.panelRows([]).rows, []);
  assert.deepEqual(panel.mod.panelRows(null).rows, []);
  assert.equal(panel.mod.panelRows(null).stackCount, 0);
});

test('UI2-ROWS 허용기준 없음 — pct null(화면 "—"), 같은 항목에 기준 있는 배출구가 있으면 그쪽', NR, () => {
  const a = panel.mod.panelRows([stack('1', { co: [12, null] })]);
  assert.equal(a.rows[0].pct, null);
  assert.equal(a.rows[0].value, 12);
  const b = panel.mod.panelRows([stack('1', { co: [99, null] }), stack('2', { co: [5, 50] })]);
  assert.equal(b.rows[0].stackCode, '2');
  assert.equal(b.rows[0].pct, 10);
});

test('UI2-ROWS 측정 시각 — 고른 행들의 시각(중복 없이, 오름차순)', NR, () => {
  const out = panel.mod.panelRows([
    stack('1', { nox: [90, 100] }, '2026-11-23 23:00'),
    stack('2', { sox: [10, 100] }, '2026-11-23 23:30'),
    stack('3', { sox: [1, 100] }, '2026-11-23 23:30'),
  ]);
  assert.deepEqual(out.times, ['2026-11-23 23:00', '2026-11-23 23:30']);
});

// 판정 level_pct(main.js = displayPct(parseTms levelPct))가 패널 표 어딘가에 같은 값으로 보이는지 — 실제 fixture 전체
test('UI2-ROWS 실제 저장 응답 94곳 — 패널 표의 가장 높은 기준 대비(표시값) = 판정 level_pct', NR.skip ? NR : need(cards, 'displayPct'), () => {
  const raw = readJson('tests/fixtures/tms_ulsan.sample.json');
  const facilities = tmsParse.mod.parseTms(raw.response.body.items);
  assert.ok(facilities.length > 50);
  for (const f of facilities) {
    const out = panel.mod.panelRows(f.stacks);
    const shown = out.rows.map((r) => cards.mod.displayPct(r.pct)).filter((v) => v != null);
    const levelPct = cards.mod.displayPct(f.levelPct);
    if (levelPct == null) assert.equal(shown.length, 0, f.name);
    else assert.equal(Math.max(...shown), levelPct, f.name);
  }
});

test('UI2-ROWS 입력을 바꾸지 않음', NR, () => {
  const input = [stack('1', { nox: [1, 2] })];
  const copy = JSON.stringify(input);
  panel.mod.panelRows(input);
  assert.equal(JSON.stringify(input), copy);
});

// ---------- UI2-WIND ----------
const NW = need(panel, 'windSentence');
const fac = (score) => ({ score: { align: 0, excluded: false, inside: false, ...score } });

test('UI2-WIND 관문 결과 → 바람 문장 네 경로 + 구역 안', NW, () => {
  const w = (f, calm = false) => panel.mod.windSentence(f, { calm }, TEXT);
  const M = rules.mod.ALIGN_MATCH;
  const A = rules.mod.ALIGN_ADJACENT;
  assert.equal(w(fac({ align: M })), TEXT.mapInfo.match);
  assert.equal(w(fac({ align: A })), TEXT.mapInfo.adjacent);
  assert.equal(w(fac({ excluded: true })), TEXT.mapInfo.away);
  assert.equal(w(fac({ align: M }), true), TEXT.mapInfo.calm, '정온이 먼저');
  assert.equal(w(fac({ excluded: true }), true), TEXT.mapInfo.calm);
  assert.equal(w(fac({ align: M, inside: true })), TEXT.mapInfo.inside, '집이 도형 안(Q-14)');
});

test('UI2-WIND 관문 결과가 없으면 null(지어내지 않음)', NW, () => {
  assert.equal(panel.mod.windSentence({}, { calm: false }, TEXT), null);
  assert.equal(panel.mod.windSentence(fac({ align: 2 }), { calm: false }, TEXT), null);
});

test('UI2-WIND 시나리오 6종 사업장 — 모두 관문 결과가 있어 문장이 나온다', NW, () => {
  for (const k of ['w4', 'w0', 'high', 'w1', 'alert', 'calm']) {
    const d = readJson(`data/fallback/demo-${k}.json`);
    for (const f of d.facilities) assert.ok(panel.mod.windSentence(f, d.wind, TEXT), `${k} ${f.label}`);
  }
});

// ---------- UI2-TOGGLE ----------
const NT = need(mapMod, 'mapLayers');

test('UI2-TOGGLE 기본(꺼짐) — 집·부채꼴·사업장(중립색)만, 범례 3개', NT, () => {
  const l = mapMod.mod.mapLayers(false);
  assert.deepEqual(l, { rings: false, ringLabels: false, adjacentSector: false, levelColors: false, legend: ['wind', 'home', 'facility'] });
});

test('UI2-TOGGLE 켜짐 — 거리 링·km 글자·인접 부채꼴·배출 수준 색 + 그 범례', NT, () => {
  const l = mapMod.mod.mapLayers(true);
  assert.deepEqual(l, { rings: true, ringLabels: true, adjacentSector: true, levelColors: true, legend: ['wind', 'adjacent', 'home', 'rings', 'facility', 'levels'] });
});

// ---------- UI2-PANEL ----------
const NP = need(panel, 'createPanelState');
function spyPanel() {
  const log = [];
  const s = panel.mod.createPanelState({
    open: (id) => log.push(['open', id]),
    close: () => log.push(['close']),
    restoreFocus: (opener, id) => log.push(['focus', opener, id]),
  });
  return { s, log };
}

test('UI2-PANEL 열기 → 다른 사업장 → 같은 사업장 다시(sync null) 닫기 — 선택으로 닫을 땐 포커스를 옮기지 않음', NP, () => {
  const { s, log } = spyPanel();
  s.sync('A', 'btnA');
  assert.equal(s.current, 'A');
  s.sync('B', 'btnB');
  s.sync(null);
  assert.equal(s.current, null);
  assert.deepEqual(log, [['open', 'A'], ['open', 'B'], ['close']]);
});

test('UI2-PANEL × 닫기 → 연 요소로 포커스, 닫힌 뒤 다시 닫기는 아무 일 없음', NP, () => {
  const { s, log } = spyPanel();
  s.sync('A', 'btnA');
  assert.equal(s.dismiss(), 'A', '닫은 사업장 id를 돌려준다(호출부가 강조 해제)');
  assert.equal(s.dismiss(), null);
  assert.deepEqual(log, [['open', 'A'], ['close'], ['focus', 'btnA', 'A']]);
});

test('UI2-PANEL Esc만 닫는다(열려 있을 때), 다른 키·닫힌 상태는 무시', NP, () => {
  const { s, log } = spyPanel();
  assert.equal(s.onKey({ key: 'Escape' }), false);
  s.sync('A', null);
  assert.equal(s.onKey({ key: 'Enter' }), false);
  assert.equal(s.onKey({ key: 'Escape' }), true);
  assert.equal(s.current, null);
  assert.deepEqual(log, [['open', 'A'], ['close'], ['focus', null, 'A']]);
});

// ---------- UI2-TEXT ----------
const FORBIDDEN = RULES.explain.forbidden;
const strings = (o) => (typeof o === 'string' ? [o] : Object.values(o ?? {}).flatMap(strings));

test('UI2-TEXT text.mapInfo·text.panel·text.mapDetailToggle 있음 + 금칙어 없음', () => {
  for (const k of ['match', 'adjacent', 'away', 'calm', 'inside', 'distance']) assert.equal(typeof TEXT.mapInfo?.[k], 'string', `mapInfo.${k}`);
  for (const k of ['measuredAt', 'colItem', 'colStd', 'colValue', 'colPct', 'multiStack', 'noData', 'demoNoData', 'outletNote', 'source', 'close', 'caption']) {
    assert.equal(typeof TEXT.panel?.[k], 'string', `panel.${k}`);
  }
  for (const k of ['tsp', 'sox', 'nox', 'hcl', 'hf', 'nh3', 'co']) assert.equal(typeof TEXT.panel?.itemNames?.[k], 'string', `panel.itemNames.${k}`);
  assert.equal(typeof TEXT.mapDetailToggle, 'string');
  for (const s of [...strings(TEXT.mapInfo), ...strings(TEXT.panel), TEXT.mapDetailToggle]) {
    for (const w of FORBIDDEN) assert.ok(!s.includes(w), `금칙어 "${w}": ${s}`);
  }
});

test('UI2-TEXT 단위·평균 주기는 쓰지 않는다(0단계: 기술문서·포털에 없음)', () => {
  const all = [...strings(TEXT.panel), ...strings(TEXT.mapInfo)].join(' ');
  for (const w of ['mg/', 'ppm', '㎎', '평균']) assert.ok(!all.includes(w), `"${w}"`);
  assert.equal(TEXT.panel.colItem, '항목');
});

// ---------- 검토 반영(reviewer 참고 14) ----------
test('UI2-PANEL open이 그리지 못하면(false — 지도에 없는 사업장) 열린 상태로 두지 않음, Esc도 먹지 않음', NP, () => {
  const log = [];
  const s = panel.mod.createPanelState({ open: (id) => { log.push(['open', id]); return id !== 'X'; }, close: () => log.push(['close']), restoreFocus: () => log.push(['focus']) });
  s.sync('X', null);
  assert.equal(s.current, null);
  assert.equal(s.onKey({ key: 'Escape' }), false);
  s.sync('A', null);
  assert.equal(s.current, 'A');
  s.sync('X', null);
  assert.equal(s.current, null, '그리지 못하면 앞 패널도 닫힘');
  assert.deepEqual(log, [['open', 'X'], ['open', 'A'], ['open', 'X'], ['close']]);
});
