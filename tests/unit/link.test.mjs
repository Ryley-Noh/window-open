// F-UI2 2단계 근거 표 ↔ 지도 연결 (PRD 8.5 근거 표, 9.4·9.4.1 지도, 13장 접근성)
// LINK-1: 표 버튼 → focusFacility(id) 호출 / 지도를 못 불러왔으면 오류 없이 지나감 / 지도 객체는 가짜로
// 사업장 구분은 이름표 문자열이 아니라 vm의 사업장 id
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const cards = await load('js/ui/cards.js');
const mapMod = await load('js/ui/map.js');

const spyLink = () => {
  const calls = { focus: [], mark: [] };
  const link = cards.mod.createFacilityLink({
    focusMap: (id) => { calls.focus.push(id); return true; },
    markRows: (id, opt) => { calls.mark.push([id, !!opt?.scroll]); },
  });
  return { link, calls };
};

test('LINK-1a 표 버튼 → focusFacility(id), 같은 버튼 다시 → 강조 해제(null), 다른 버튼 → 강조가 옮겨감', need(cards, 'createFacilityLink'), () => {
  const { link, calls } = spyLink();
  assert.equal(link.toggle('SK에너지'), 'SK에너지');
  assert.equal(link.toggle('SK지오센트릭'), 'SK지오센트릭');
  assert.equal(link.toggle('SK지오센트릭'), null);
  assert.deepEqual(calls.focus, ['SK에너지', 'SK지오센트릭', null]);
  assert.deepEqual(calls.mark, [['SK에너지', false], ['SK지오센트릭', false], [null, false]]);
  assert.equal(link.current, null);
});

// R-2 A(사람 결정 12/6): 지도 이름표도 같은 사업장을 다시 누르면 해제 — 표 버튼과 같은 동작, aria-pressed 뜻과 맞춤
// UI-2 S4 A(사람 결정 12/7): 지도 누름은 패널 제목으로 포커스하므로 표 줄은 강조만 하고 스크롤하지 않음(scroll false)
test('LINK-1b 지도 이름표 → 그 줄 강조(스크롤 안 함), 같은 이름표를 다시 누르면 해제(null), 다른 이름표면 옮김', need(cards, 'createFacilityLink'), () => {
  const { link, calls } = spyLink();
  assert.equal(link.fromMap('A'), 'A');
  assert.equal(link.fromMap('A'), null);
  assert.equal(link.fromMap('A'), 'A');
  assert.equal(link.fromMap('B'), 'B');
  assert.deepEqual(calls.focus, ['A', null, 'A', 'B']);
  assert.deepEqual(calls.mark, [['A', false], [null, false], ['A', false], ['B', false]]);
  // 표에서 고른 것을 지도에서 다시 눌러도 해제
  link.toggle('C');
  assert.equal(link.fromMap('C'), null);
  link.reset();
  assert.equal(link.current, null);
});

test('LINK-1c 지도를 못 불러왔으면(map 없음) focusFacility는 false, 표 버튼은 오류 없이 지나감', need(mapMod, 'focusFacility'), () => {
  assert.equal(mapMod.mod.focusFacility('A'), false);
  const marked = [];
  const link = cards.mod.createFacilityLink({ focusMap: mapMod.mod.focusFacility, markRows: (id) => marked.push(id) });
  assert.doesNotThrow(() => link.toggle('A'));
  assert.deepEqual(marked, ['A'], '표 줄 강조는 지도와 무관하게 한다');
  // 지도 쪽이 던져도 표 동작은 계속된다
  const broken = cards.mod.createFacilityLink({ focusMap: () => { throw new Error('kakao'); }, markRows: () => {} });
  const warn = console.warn; console.warn = () => {};
  try { assert.doesNotThrow(() => broken.toggle('A')); } finally { console.warn = warn; }
});

// 가짜 지도: panTo 기록, 도형 setOptions 기록, 이름표 classList
function fakeState() {
  const log = { pan: [], opts: {} };
  const shape = (id) => ({ setOptions: (o) => { (log.opts[id] ??= []).push(o.strokeWeight); } });
  const label = () => { const c = new Set(); return { classList: { add: (x) => c.add(x), remove: (x) => c.delete(x), has: (x) => c.has(x) }, setAttribute() {} }; };
  const entries = new Map([
    ['A', { objects: [shape('A')], label: label(), pos: 'posA' }],
    ['B', { objects: [shape('B'), shape('B')], label: label(), pos: 'posB' }],
  ]);
  return { log, state: { map: { panTo: (p) => log.pan.push(p) }, entries, focused: null } };
}

test('LINK-1d focusFacilityOn — 지도 이동 + 테두리 굵게 + 이름표 강조, 다른 id면 앞의 강조를 되돌림', need(mapMod, 'focusFacilityOn'), () => {
  const { focusFacilityOn } = mapMod.mod;
  const { log, state } = fakeState();
  assert.equal(focusFacilityOn(state, 'A'), true);
  assert.deepEqual(log.pan, ['posA']);
  assert.ok(state.entries.get('A').label.classList.has('is-focused'));
  const [wFocus] = log.opts.A;
  assert.equal(focusFacilityOn(state, 'B'), true);
  assert.ok(!state.entries.get('A').label.classList.has('is-focused'), 'A 강조 해제');
  assert.ok(state.entries.get('B').label.classList.has('is-focused'));
  assert.ok(log.opts.A[1] < wFocus, 'A 테두리 원래 굵기로');
  assert.deepEqual(log.opts.B, [wFocus, wFocus], 'B 도형 전부 굵게');
  assert.equal(focusFacilityOn(state, null), true, 'null → 강조 해제');
  assert.equal(state.focused, null);
  assert.equal(focusFacilityOn(state, '없는 id'), false);
  assert.equal(focusFacilityOn({ map: null, entries: new Map(), focused: null }, 'A'), false);
});

// R-0(사람 결정 12/6, Codex C1 오탐 확인을 테스트로 고정): relabel이 이름표를 새로 만들면 새 이름표에 강조가 붙는다
test('LINK-1e relabel 흐름 — relabel(id)이 entry의 label을 새 요소로 바꾸면 강조는 새 이름표에, 해제 때는 relabel(null)', need(mapMod, 'focusFacilityOn'), () => {
  const { focusFacilityOn } = mapMod.mod;
  const { state } = fakeState();
  const calls = [];
  const fresh = {};
  state.relabel = (id) => {
    calls.push(id);
    for (const [k, e] of state.entries) {
      const c = new Set();
      fresh[k] = { classList: { add: (x) => c.add(x), remove: (x) => c.delete(x), has: (x) => c.has(x) } };
      e.label = fresh[k];
    }
  };
  const oldA = state.entries.get('A').label;
  focusFacilityOn(state, 'A');
  assert.ok(fresh.A.classList.has('is-focused'), '새 이름표 강조');
  assert.ok(!oldA.classList.has('is-focused'), '옛 이름표 강조 없음');
  focusFacilityOn(state, null);
  assert.ok(!fresh.A.classList.has('is-focused'));
  assert.deepEqual(calls, ['A', null]);
});

// reviewer 3(사람 결정 12/6): id는 있는데 지도에 entry가 없으면(도형 없음) 앞 강조를 풀고 이름표도 기본으로
test('LINK-1f 모르는 id → false + relabel(null)로 이름 글자·◦를 기본으로 되돌림', need(mapMod, 'focusFacilityOn'), () => {
  const { focusFacilityOn } = mapMod.mod;
  const { state } = fakeState();
  const calls = [];
  state.relabel = (id) => calls.push(id);
  focusFacilityOn(state, 'A');
  assert.equal(focusFacilityOn(state, '도형 없음'), false);
  assert.deepEqual(calls, ['A', null]);
  assert.equal(state.focused, null);
});

// R-3 A(사람 결정 12/6, 재확인 G1): 지도 이름표로 해제하면 이름표를 다시 그린 뒤 그 사업장 이름표 버튼(묶음이면 묶음 버튼)에 포커스
test('LINK-1g 지도에서 해제 → 다시 그린 그 사업장 이름표에 포커스 (선택·표 버튼 해제 때는 하지 않음)', { ...need(cards, 'createFacilityLink'), ...need(mapMod, 'focusLabelOn') }, () => {
  const order = [];
  const link = cards.mod.createFacilityLink({
    focusMap: (id) => order.push(['focus', id]),
    markRows: (id) => order.push(['mark', id]),
    refocusLabel: (id) => order.push(['refocus', id]),
  });
  link.fromMap('A');
  link.fromMap('A');
  link.toggle('B');
  link.toggle('B');
  assert.deepEqual(order, [
    ['focus', 'A'], ['mark', 'A'],
    ['focus', null], ['mark', null], ['refocus', 'A'], // 해제: 다시 그린 뒤(focusMap 안 relabel) 포커스
    ['focus', 'B'], ['mark', 'B'],
    ['focus', null], ['mark', null], // 표 버튼은 버튼이 그대로 있어 포커스를 옮기지 않음
  ]);
  // map.js: entry의 지금 이름표(relabel 뒤 새 요소 — 묶음이면 묶음 버튼)에 focus, 지도·entry 없으면 false
  const { focusLabelOn } = mapMod.mod;
  let focused = 0;
  let opts = null;
  const state = { map: {}, entries: new Map([['A', { objects: [], label: { focus: (o) => { focused++; opts = o; } }, pos: 'p' }]]), focused: null };
  assert.equal(focusLabelOn(state, 'A'), true);
  assert.equal(focused, 1);
  assert.deepEqual(opts, { preventScroll: true }, '표 버튼과 같이 스크롤이 튀지 않게(F-UI2 R-3 참고 1)');
  assert.equal(focusLabelOn(state, '없음'), false);
  assert.equal(focusLabelOn({ map: null, entries: state.entries }, 'A'), false);
});
