// UI-10 — AI 해설 다듬기: 실명 뒤 조사·"확인할 일"은 행동만·"영향" 단정 표현(프롬프트 v2 보완)
// finalConsonant(name) → 'none' | 'rieul' | 'other' | null
// restoreNames(output, nameMap) — 라벨 바로 뒤 조사를 실명 받침에 맞춤
// keepActions(things) — "세요"로 끝나는 항목만(0개면 원래 목록)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('js/core/explain.js');
const E = m.mod || {};
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const one = (summary) => ({ summary, measured_vs_estimated: '', things_to_check: ['x'] });
const swap = (s, map) => E.restoreNames(one(s), map).summary;

// ---------- 1. 받침 판단 ----------

test('UI10-FC 받침 판단 — 한글·㈜·괄호·숫자·영문·알 수 없음', need(m, 'finalConsonant'), () => {
  const F = E.finalConsonant;
  assert.equal(F('대한유화㈜ 온산공장'), 'other');
  assert.equal(F('덕산산업㈜'), 'none');
  assert.equal(F('OCI(주)'), 'none');
  assert.equal(F('현대자동차(주) 울산공장'), 'other');
  assert.equal(F('울'), 'rieul');
  assert.equal(F('제련소'), 'none');
  assert.equal(F('S-OIL'), 'rieul');
  assert.equal(F('ABC'), 'none');
  assert.equal(F('Team'), 'other');
  assert.equal(F('3공장 1'), 'rieul');
  assert.equal(F('제3'), 'other');
  assert.equal(F('제2'), 'none');
  assert.equal(F('[가] '), 'none');
  assert.equal(F('★'), null);
  assert.equal(F(''), null);
  assert.equal(F(null), null);
});

// ---------- 1. 실명 뒤 조사 ----------

test('UI10-JOSA 기본 짝 — 가/이, 는/은, 를/을, 로/으로(ㄹ은 로)', need(m, 'restoreNames'), () => {
  assert.equal(swap('사업장 A가 기준 대비 93%예요.', { '사업장 A': '대한유화㈜ 온산공장' }), '대한유화㈜ 온산공장이 기준 대비 93%예요.');
  assert.equal(swap('사업장 A는 가까워요.', { '사업장 A': '덕산산업㈜' }), '덕산산업㈜는 가까워요.');
  assert.equal(swap('사업장 B를 보세요.', { '사업장 B': '현대자동차(주) 울산공장' }), '현대자동차(주) 울산공장을 보세요.');
  assert.equal(swap('사업장 C로 바람이 가요.', { '사업장 C': 'S-OIL' }), 'S-OIL로 바람이 가요.');
  assert.equal(swap('사업장 C로 바람이 가요.', { '사업장 C': '울산공장' }), '울산공장으로 바람이 가요.');
  assert.equal(swap('사업장 C로 바람이 가요.', { '사업장 C': '제련소' }), '제련소로 바람이 가요.');
});

test('UI10-JOSA 와/과·라고/이라고·랑/이랑·로부터·로서', need(m, 'restoreNames'), () => {
  const map = { '사업장 A': '대한유화㈜ 온산공장' };
  assert.equal(swap('사업장 A와 가까워요.', map), '대한유화㈜ 온산공장과 가까워요.');
  assert.equal(swap('사업장 A라고 해요.', map), '대한유화㈜ 온산공장이라고 해요.');
  assert.equal(swap('사업장 A랑 멀어요.', map), '대한유화㈜ 온산공장이랑 멀어요.');
  assert.equal(swap('사업장 A로부터 3.5km예요.', map), '대한유화㈜ 온산공장으로부터 3.5km예요.');
  assert.equal(swap('사업장 A로서 판정에 들어요.', map), '대한유화㈜ 온산공장으로서 판정에 들어요.');
  assert.equal(swap('사업장 A로부터 멀어요.', { '사업장 A': '덕산산업㈜' }), '덕산산업㈜로부터 멀어요.');
});

test('UI10-JOSA 조사 없음·뒤에 한글이 이어짐(가장)은 그대로', need(m, 'restoreNames'), () => {
  const map = { '사업장 A': '대한유화㈜ 온산공장' };
  assert.equal(swap('사업장 A 쪽이에요.', map), '대한유화㈜ 온산공장 쪽이에요.');
  assert.equal(swap('사업장 A.', map), '대한유화㈜ 온산공장.');
  assert.equal(swap('사업장 A가장 가까워요.', map), '대한유화㈜ 온산공장가장 가까워요.');
  assert.equal(swap('(사업장 A)', map), '(대한유화㈜ 온산공장)');
});

test('UI10-JOSA 모델이 받침형을 썼어도 실명에 맞춤, 알 수 없으면 그대로', need(m, 'restoreNames'), () => {
  assert.equal(swap('사업장 A이 가까워요.', { '사업장 A': '덕산산업㈜' }), '덕산산업㈜가 가까워요.');
  assert.equal(swap('사업장 A은 멀어요.', { '사업장 A': '제련소' }), '제련소는 멀어요.');
  assert.equal(swap('사업장 A으로 가요.', { '사업장 A': '제련소' }), '제련소로 가요.');
  assert.equal(swap('사업장 A과 멀어요.', { '사업장 A': '제련소' }), '제련소와 멀어요.');
  assert.equal(swap('사업장 A이라고 해요.', { '사업장 A': '제련소' }), '제련소라고 해요.');
  assert.equal(swap('사업장 A가 가까워요.', { '사업장 A': '★' }), '★가 가까워요.');
});

test('UI10-JOSA 같은 문장에 라벨 여러 개, 세 칸 모두, 원본 그대로', need(m, 'restoreNames'), () => {
  const map = { '사업장 A': '대한유화㈜ 온산공장', '사업장 B': '덕산산업㈜' };
  const out = { summary: '사업장 A가 가깝고 사업장 B가 멀어요.', measured_vs_estimated: '사업장 B는 배출 농도예요.', things_to_check: ['사업장 A를 지도에서 보세요.'] };
  const r = E.restoreNames(out, map);
  assert.equal(r.summary, '대한유화㈜ 온산공장이 가깝고 덕산산업㈜가 멀어요.');
  assert.equal(r.measured_vs_estimated, '덕산산업㈜는 배출 농도예요.');
  assert.deepEqual(r.things_to_check, ['대한유화㈜ 온산공장을 지도에서 보세요.']);
  assert.equal(out.summary, '사업장 A가 가깝고 사업장 B가 멀어요.', '원본을 바꾸면 안 됨');
});

// ---------- 2. "확인할 일"은 행동만 ----------

test('UI10-ACT 상태 문장 섞임 → 행동만 남음', need(m, 'keepActions'), () => {
  const t = ['공기 머무름 상태가 보통 수준이에요.', '근처 측정소 값을 확인해 보세요.', '바람 방향이 바뀌면 다시 살펴보세요'];
  assert.deepEqual(E.keepActions(t), ['근처 측정소 값을 확인해 보세요.', '바람 방향이 바뀌면 다시 살펴보세요']);
  assert.equal(t.length, 3, '원본을 바꾸면 안 됨');
  assert.deepEqual(E.keepActions(['바람이 북북서 쪽에서 불고 있어요.', '창문을 닫아 주세요. ']), ['창문을 닫아 주세요. ']);
});

test('UI10-ACT 전부 상태 → 원래 목록, 전부 행동 → 그대로, 끝 마침표·공백', need(m, 'keepActions'), () => {
  const st = ['바람이 약해요.', '공기가 머물러 있어요.'];
  assert.deepEqual(E.keepActions(st), st);
  const act = ['예보를 확인하세요.', '다시 보세요 ', '지도를 살펴보세요!'];
  assert.deepEqual(E.keepActions(act), act);
  assert.deepEqual(E.keepActions([]), []);
});

test('UI10-ACT resolveExplain AI 경로 — 상태 항목을 빼고 실명·조사 되돌림, 검사는 그대로', need(m, 'resolveExplain'), () => {
  const input = { window_rule: 'W-2', window_advice: '닫아 두는 걸 권해요' };
  const raw = JSON.stringify({
    summary: '사업장 A가 바람 쪽에 있어요.',
    measured_vs_estimated: '측정값과 추정은 달라요.',
    things_to_check: ['공기 머무름 상태가 보통 수준이에요.', '사업장 A를 지도에서 확인해 보세요.'],
  });
  const r = E.resolveExplain({ raw, input, nameMap: { '사업장 A': '대한유화㈜ 온산공장' }, cfg: {} });
  assert.equal(r.source, 'ai');
  assert.equal(r.output.summary, '대한유화㈜ 온산공장이 바람 쪽에 있어요.');
  assert.deepEqual(r.output.things_to_check, ['대한유화㈜ 온산공장을 지도에서 확인해 보세요.']);
});

// ---------- 3. 프롬프트 v2 보완 ----------

test('UI10-PROMPT v2 보완 — 확인할 일 "세요" 지시·영향 단정 금지 문장', () => {
  const p = read('data/prompt_explain.v2.txt');
  assert.ok(p.includes('- 각 항목은 사용자가 지금 해 볼 행동 한 가지를 "~해 보세요", "~확인해 보세요"처럼 "세요"로 끝나는 문장으로 쓴다. 지금 상태를 알려 주는 문장(바람이 어디서 분다, 공기 머무름이 어떻다)은 여기에 쓰지 않는다. 입력 값에 근거한다(바람 방향, 공기 머무름, 측정소 등급, 경보 등).'));
  assert.ok(!p.includes('지금 상황에서 사용자가 직접 해 볼 구체적인 행동만 쓴다.'), '옛 첫 줄은 바뀌어야 함');
  const rule4 = p.split('\n').find((l) => l.startsWith('4. '));
  assert.ok(rule4.endsWith('사업장 때문에 우리 집 공기가 나빠진다고 단정하지 않는다. "영향을 받는다", "영향을 준다", "영향을 받기 쉽다" 대신 "사업장 쪽에서 바람이 불어올 수 있어요", "공기가 잘 흩어지지 않을 수 있어요"처럼 쓴다.'));
  assert.ok(rule4.startsWith('4. "위험하다", "안전하다", "괜찮다"처럼 단정하지 않는다.'), '4번 앞부분은 그대로'); // check-ignore
});
