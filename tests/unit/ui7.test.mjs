// UI-7 — 울산 밖 지도 가리기 · 울산 지역 안내 (tasks/UI-7.md, PRD 3장 범위 밖·F-01·9.4.1·10.2.8·13장)
// UI7-TEXT: "울산 지역" 칩(머리 띠 로고 옆)·입력칸 placeholder·empty.reason·map.startHint 문구 + 금칙어 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = (p) => new URL(`../../${p}`, import.meta.url);
const read = (p) => readFileSync(root(p), 'utf8');
const RULES = JSON.parse(read('config/rules.json'));
const TEXT = RULES.text;
const UI = TEXT.ui ?? {};
const FORBIDDEN = RULES.explain.forbidden;
const html = read('index.html');
const head = /<header[^>]*class="topbar"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? '';

// ---------- UI7-TEXT ----------
test('UI7-TEXT 머리 띠 로고 옆 "울산 지역" 칩', () => {
  const chip = /<span[^>]*class="region-chip"[^>]*>([^<]*)<\/span>/.exec(head);
  assert.ok(chip, '머리 띠에 .region-chip 없음');
  assert.equal(chip[1], '울산 지역');
  // 로고(h1) 다음, 검색 칸 앞
  assert.ok(head.indexOf('</h1>') < chip.index && chip.index < head.indexOf('search-wrap'), '칩 위치가 로고 옆이 아님');
  // 칩 색(옅은 보라 바탕·진한 보라 글자)
  const css = read('css/style.css');
  const rule = /\.region-chip\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(rule, /background:\s*#ede9fe/i);
  assert.match(rule, /color:\s*#4c1d95/i);
});

test('UI7-TEXT 주소 입력칸 placeholder — 울산', () => {
  assert.match(head, /id="addr"[^>]*placeholder="울산 우리 집 도로명 주소 \(예: 삼산로 274\)"/);
});

test('UI7-TEXT empty.reason·map.startHint 문구(카드 3장 표 그대로)', () => {
  assert.equal(UI.empty.reason, '울산 지역 주소를 고르면 지금 창문을 열어도 될지 알려 드려요');
  assert.equal(UI.map.startHint, '지금은 울산 지역만 볼 수 있어요. 주소를 넣으면 우리 집 기준으로 보여 드려요');
  // 같은 말은 같은 문구로 — startHint 앞 문장 = addressUlsanOnly
  assert.ok(UI.map.startHint.startsWith(TEXT.addressUlsanOnly), 'startHint 앞 문장이 addressUlsanOnly와 다름');
});

test('UI7-TEXT 새·바뀐 문구 금칙어 없음', () => {
  const all = [UI.empty.reason, UI.map.startHint, '울산 지역', '울산 우리 집 도로명 주소 (예: 삼산로 274)'];
  for (const s of all) for (const w of FORBIDDEN) assert.ok(!s.includes(w), `금칙어 "${w}": ${s}`);
});
