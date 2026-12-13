// UI-8 — 발표 전 다듬기 (tasks/UI-8.md, PRD 9.5·F-01·F-15·F-19·8.3 (11)·11.2·11.3·11.5·13장)
// UI8-NOTE: 면책 전문에 키·저장 자료 문장 없음, 가상 예시 설명은 #demo-note(hidden 기본)에만
// UI8-ERR: 일반 화면에서 키 없음·굴뚝(TMS) 실패 → 오류 안내(판정 안 함), ?demo는 저장 자료 그대로 — liveFailMode
// UI8-ADDR: 검색어 "울산" 붙이기(ulsanQuery), 울산 후보만(toCandidates ulsanOnly), 울산 0건 → notUlsan
// UI8-UNLOC: 위치 미확인 줄은 답 카드·AI 해설·기본 해설·프롬프트에서 빠지고 근거 표 아래에만
// UI8-AI: "AI 해설 보기"를 열면 바로 한 번 호출(shouldAutoExplain), 대기 카드엔 버튼 없음, 실패 뒤 "다시 시도"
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
const FORBIDDEN = RULES.explain.forbidden;
const html = read('index.html');

const cards = await load('js/ui/cards.js');
const kakaoMod = await load('js/api/kakaoLocal.js');
const K = kakaoMod.mod || {};
const explainMod = await load('js/core/explain.js');
const E = explainMod.mod || {};

// ---------- UI8-NOTE ----------
test('UI8-NOTE 면책 전문에 "실시간 키가 없을 때"·"저장 자료의 바람은" 문장이 없음', () => {
  const foot = /<footer[^>]*id="disclaimer"[^>]*>([\s\S]*?)<\/footer>/.exec(html)?.[1] ?? '';
  assert.ok(foot, '#disclaimer 없음');
  assert.ok(!html.includes('실시간 키가 없을 때'), '키 문장이 남음');
  assert.ok(!html.includes('저장 자료의 바람은'), '저장 자료 바람 문장이 남음');
});

test('UI8-NOTE 가상 예시 설명은 #demo-note(hidden 기본)에만, ?demo일 때 main.js가 보이게', () => {
  const note = /<p[^>]*id="demo-note"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  assert.ok(note, '#demo-note 없음');
  assert.match(note[0], /<p[^>]*\shidden[\s>]/, '#demo-note가 처음부터 보임');
  assert.match(note[1], /예시 좌표는 동 단위 대표 위치입니다/);
  assert.match(note[1], /가상\(모의\) 값입니다/);
  // 같은 설명이 #demo-note 밖에 또 있지 않음
  assert.equal(html.split('발표용 가상 예시의 사업장').length - 1, 1);
  const main = read('js/main.js');
  assert.match(main, /isDemoMode\(location\.search\)[\s\S]{0,200}demo-note[\s\S]{0,40}hidden = false/);
});

// ---------- UI8-ERR ----------
const NL = need(cards, 'liveFailMode');
test('UI8-ERR liveFailMode — 일반 화면: 키 없음·굴뚝 실패면 error(판정 안 함)', NL, () => {
  const f = cards.mod.liveFailMode;
  assert.equal(f({ hasKey: false, tmsOk: false, demo: false }), 'error');
  assert.equal(f({ hasKey: false, tmsOk: true, demo: false }), 'error');
  assert.equal(f({ hasKey: true, tmsOk: false, demo: false }), 'error');
  assert.equal(f({ hasKey: true, tmsOk: true, demo: false }), 'live');
});

test('UI8-ERR liveFailMode — ?demo: 키 없음이면 저장 자료(snapshot), 키 있으면 live(굴뚝 실패는 decideLiveSources가 저장 자료로)', NL, () => {
  const f = cards.mod.liveFailMode;
  assert.equal(f({ hasKey: false, tmsOk: false, demo: true }), 'snapshot');
  assert.equal(f({ hasKey: true, tmsOk: false, demo: true }), 'live');
  assert.equal(f({ hasKey: true, tmsOk: true, demo: true }), 'live');
});

test('UI8-ERR 오류 안내 문구(rules.json ui.error) — 카드 그대로 + 금칙어 없음', () => {
  assert.equal(UI.error?.headline, '지금 자료를 불러오지 못했어요');
  assert.equal(UI.error?.reason, '잠시 뒤 다시 시도해 주세요. 지금 자료가 없으면 창문 안내를 하지 않아요.');
  assert.equal(UI.error?.retry, '다시 시도');
  for (const s of Object.values(UI.error ?? {})) for (const w of FORBIDDEN) assert.ok(!s.includes(w), `금칙어 ${w}`);
});

test('UI8-ERR main.js — liveFailMode로 고르고, error면 오류 안내만(판정·저장 자료 배지 없음)', () => {
  const main = read('js/main.js');
  assert.match(main, /liveFailMode\(/);
  assert.match(main, /tms:\s*\{\s*ok:\s*Array\.isArray\(tms\?\.facilities\)\s*&&\s*tms\.facilities\.length\s*>\s*0/,
    '빈 TMS facilities를 성공으로 보지 않음');
  const fn = /function renderLiveError[\s\S]*?\r?\n}\r?\n/.exec(main)?.[0] ?? '';
  assert.ok(fn, 'renderLiveError 없음');
  assert.match(fn, /text\.ui\.error\.headline/);
  assert.match(fn, /text\.ui\.error\.retry/);
  assert.match(fn, /showJudgeParts\(false\)/);
  assert.ok(!/buildRealView|buildAdvice|judge\(/.test(fn), '오류 안내에서 판정함');
  assert.ok(!/noKey/.test(fn), '오류 안내에 저장 자료 배지');
});

// 회귀(화면 확인 12/13): 키만 보는 첫 호출이 tmsOk: false면 일반 화면은 키가 있어도 늘 error(NO_KEY)였다
test('UI8-ERR showPlace 호출 순서 — 키 단계는 굴뚝 조건을 빼고(tmsOk: true), 굴뚝은 지금 자료를 받은 뒤에 판단', NL, () => {
  const main = read('js/main.js');
  const fn = /async function showPlace[\s\S]*?\r?\n}\r?\n/.exec(main)?.[0] ?? '';
  assert.ok(fn, 'showPlace 없음');
  const calls = [...fn.matchAll(/liveFailMode\(\{([^}]*)\}\)/g)].map((m) => ({ args: m[1], at: m.index }));
  assert.equal(calls.length, 2, 'liveFailMode 호출이 키 단계·굴뚝 단계 2번이 아님');
  const fetchAt = fn.indexOf('fetchLive(');
  assert.ok(calls[0].at < fetchAt && fetchAt < calls[1].at, '키 단계는 fetchLive 앞, 굴뚝 단계는 뒤');
  assert.match(calls[0].args, /tmsOk:\s*true/, '키 단계에 tmsOk: true가 아님');
  assert.match(calls[1].args, /tmsOk:\s*status\.tms\.ok/, '굴뚝 단계가 지금 자료(status.tms.ok)를 보지 않음');
  // 키 단계 인자로 일반 화면·키 있음이면 error가 아님(지금 자료를 부르러 감)
  const f = cards.mod.liveFailMode;
  assert.notEqual(f({ hasKey: true, tmsOk: true, demo: false }), 'error');
  assert.equal(f({ hasKey: false, tmsOk: true, demo: false }), 'error');
  assert.equal(f({ hasKey: false, tmsOk: true, demo: true }), 'snapshot');
});

// ---------- UI8-ADDR ----------
const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const KAKAO = fixture('kakao_address.sample.json');
const kakao = (query) => KAKAO.find((e) => e.query === query).addressSearch;
const ULSAN_ROAD = kakao('삼산로 274').result[0];
const SEOUL_ROAD = kakao('서울 중구 세종대로 110').result[0];

const NQ = need(kakaoMod, 'ulsanQuery');
test('UI8-ADDR ① 검색어에 "울산"이 없으면 앞에 붙이고, 있으면 그대로', NQ, () => {
  assert.equal(K.ulsanQuery('삼산로 274'), '울산 삼산로 274');
  assert.equal(K.ulsanQuery('  중앙로 1 '), '울산 중앙로 1');
  assert.equal(K.ulsanQuery('울산광역시 남구 삼산로 274'), '울산광역시 남구 삼산로 274');
  assert.equal(K.ulsanQuery('울산 남구 삼산로 274'), '울산 남구 삼산로 274');
  assert.equal(K.ulsanQuery('세종대로 110'), '울산 세종대로 110'); // 도로명 "세종대로"는 시·도 이름이 아님
});

test('UI8-ADDR ① 다른 시·도 이름으로 시작하면 붙이지 않음 → 울산 0건 안내로', NQ, () => {
  for (const q of ['서울 세종대로 110', '서울특별시 중구 세종대로 110', '부산 중앙대로 1', '경기도 수원시 팔달구 효원로 1', '세종시 한누리대로 2130', '전북특별자치도 전주시 완산구 노송광장로 10']) {
    assert.equal(K.ulsanQuery(q), q, q);
  }
});

const NC = need(kakaoMod, 'toCandidates');
test('UI8-ADDR ② 섞인 결과에서 울산만, 울산이 5개 뒤에 있어도 잘리지 않음', NC, () => {
  const seoul = Array.from({ length: 6 }, (_, i) => ({ ...SEOUL_ROAD, road_address: { ...SEOUL_ROAD.road_address, address_name: `서울 중구 세종대로 ${100 + i}` } }));
  const r = K.toCandidates([...seoul, ULSAN_ROAD], 'OK', { ulsanOnly: true });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.candidates.map((c) => c.label), ['울산 남구 삼산로 274']);
  assert.ok(r.candidates.every((c) => K.isUlsan(c)));
  // 울산 후보도 최대 5개
  const many = Array.from({ length: 7 }, (_, i) => ({ ...ULSAN_ROAD, road_address: { ...ULSAN_ROAD.road_address, address_name: `울산 남구 삼산로 ${270 + i}` } }));
  assert.equal(K.toCandidates([SEOUL_ROAD, ...many], 'OK', { ulsanOnly: true }).candidates.length, 5);
});

test('UI8-ADDR ③ 울산 0건·다른 지역 도로명만 → notUlsan(후보 비움)', NC, () => {
  assert.deepEqual(K.toCandidates([SEOUL_ROAD], 'OK', { ulsanOnly: true }), { status: 'notUlsan', candidates: [] });
});

test('UI8-ADDR ④ 기존 zero·notRoad·error 그대로(ulsanOnly에서도)', NC, () => {
  const o = { ulsanOnly: true };
  assert.deepEqual(K.toCandidates([], 'ZERO_RESULT', o), { status: 'zero', candidates: [] });
  assert.deepEqual(K.toCandidates(null, 'ERROR', o), { status: 'error', candidates: [] });
  assert.deepEqual(K.toCandidates(kakao('울산 남구 야음동').result, 'OK', o), { status: 'notRoad', candidates: [] });
  // 옵션 없이 부르면 예전 그대로(울산 밖 후보도 남음)
  assert.equal(K.toCandidates([SEOUL_ROAD], 'OK').status, 'ok');
});

test('UI8-ADDR searchAddress가 ulsanQuery·ulsanOnly를 쓰고, main.js가 notUlsan → addressUlsanOnly', () => {
  const src = read('js/api/kakaoLocal.js');
  const fn = /export async function searchAddress[\s\S]*?\r?\n}\r?\n?/.exec(src)?.[0] ?? '';
  assert.match(fn, /ulsanQuery\(query\)/);
  assert.match(fn, /ulsanOnly:\s*true/);
  const main = read('js/main.js');
  assert.match(main, /'notUlsan'\s*\?\s*'addressUlsanOnly'/);
});

// ---------- UI8-UNLOC ----------
test('UI8-UNLOC 답 카드(renderAdviceCard)에 unlocatedNote 없음, 근거 표(renderEvidence) 아래에는 있음', () => {
  const src = read('js/ui/cards.js');
  const advice = /export function renderAdviceCard[\s\S]*?\r?\n}\r?\n/.exec(src)?.[0] ?? '';
  const evidence = /export function renderEvidence[\s\S]*?\r?\n}\r?\n/.exec(src)?.[0] ?? '';
  assert.ok(advice && evidence);
  assert.ok(!advice.includes('unlocated'), '답 카드에 위치 미확인 줄이 남음');
  assert.match(evidence, /vm\.unlocated > 0[\s\S]{0,80}text\.unlocatedNote/);
});

const fac = (label) => ({ id: label, label, top: true, precision: 'A', shapes: [], level_pct: 20,
  score: { distance_km: 5, delta_deg: 120, excluded: true, align: 0, dist: 0, level: 0, total: 0 } });
const VIEW = {
  source: 'snapshot', base_time: '2026-12-01T15:00+09:00', radius_km: 10, grade: '낮음', total: 0, reasonKey: 'default',
  wind: { vec: 315, wsd: 3.2, calm: false, phi: 29.7, phi_source: 'stability', phi_plume: 9.8, phi_wind: 28, cls: 'D' },
  station: { name: '선암동', ok: true, grades: { pm10: '보통', pm25: '좋음', o3: '보통', no2: '좋음', so2: '좋음', co: '좋음' } },
  alert: { active: false }, facilities: [fac('사업장1')], unlocated: 3, aligned_count: 0,
  advice: { rule: 'W-4', headline: TEXT['낮음']?.headline ?? '창문 열어도 좋아요', sub: ['지금은 주변 굴뚝 쪽 바람이 아니에요'], badge: 'stackWind' },
};

test('UI8-UNLOC buildExplainInput 결과에 unlocated_facility_count 없음', need(explainMod, 'buildExplainInput'), () => {
  const { input } = E.buildExplainInput(VIEW, { area: '울산 남구 삼산동', dirNames: TEXT.validation.dirNames });
  assert.ok(!('unlocated_facility_count' in input));
  assert.ok(!JSON.stringify(input).includes('unlocated'));
});

test('UI8-UNLOC 기본 해설(템플릿)에 위치 미확인 문장 없음 + 템플릿 키 삭제', need(explainMod, 'buildExplainInput', 'fillTemplate'), () => {
  const templates = readJson('data/explain_templates.json');
  assert.ok(!('unlocated' in templates.summary), 'explain_templates.json에 unlocated 키가 남음');
  const { input } = E.buildExplainInput(VIEW, { area: '울산 남구 삼산동', dirNames: TEXT.validation.dirNames });
  const out = E.fillTemplate({ ...input, unlocated_facility_count: 3 }, { ...templates, summary: { ...templates.summary, unlocated: '위치를 확인하지 못한 사업장 {unlocated}곳' } }, { itemNames: TEXT.itemNames });
  const all = [out.summary, out.measured_vs_estimated, ...out.things_to_check].join(' ');
  assert.ok(!all.includes('위치를 확인하지 못한'), all);
});

test('UI8-UNLOC 프롬프트(규칙 11)에 unlocated_facility_count 없음, 앞문장 "대략적인 위치"는 그대로', () => {
  const p = read(RULES.explain.promptFile);
  assert.ok(!p.includes('unlocated_facility_count'));
  assert.match(p, /11\. 사업장 위치는 location_precision에 적힌 대로 "대략적인 위치"라고 말하고, 정확한 굴뚝 위치처럼 표현하지 않는다\./);
});

// ---------- UI8-AI ----------
// 아주 작은 가짜 DOM — renderExplainCard가 쓰는 것만(createElement·append·replaceChildren·setAttribute·textContent·addEventListener)
function fakeDocument() {
  class Node {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this._text = ''; this.listeners = {}; }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    append(...cs) { for (const c of cs) this.children.push(typeof c === 'string' ? Object.assign(new Node('#text'), { _text: c }) : c); }
    replaceChildren(...cs) { this.children = []; this._text = ''; this.append(...cs); }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    click() { for (const fn of this.listeners.click ?? []) fn(); }
    findAll(tag) { const out = []; const walk = (n) => { for (const c of n.children) { if (c.tagName === tag.toUpperCase()) out.push(c); walk(c); } }; walk(this); return out; }
  }
  return { createElement: (t) => new Node(t), Node };
}

const NA = need(cards, 'renderExplainCard', 'shouldAutoExplain');
test('UI8-AI shouldAutoExplain — "AI 해설 보기"를 열 때 대기 상태면 한 번만, 다른 펼치기·닫기·이미 나온 뒤엔 부르지 않음', NA, () => {
  const f = cards.mod.shouldAutoExplain;
  let calls = 0;
  let status = 'idle';
  const open = (id) => { if (f(id, status)) { calls++; status = 'loading'; } };
  open('fold-explain');
  assert.equal(calls, 1, '열면 1번');
  status = 'done';
  open(null); // 닫기
  open('fold-explain'); // 다시 열기
  assert.equal(calls, 1, '다시 열어도 0번 더');
  status = 'idle'; // 다른 주소·시나리오로 바뀜(cancelExplain)
  open('fold-calc'); // 지도에서 사업장을 골라 계산 과정 보기
  open('fold-why');
  assert.equal(calls, 1, '다른 펼치기에서는 안 불림');
  open('fold-explain');
  assert.equal(calls, 2, '바뀐 뒤 다음에 열 때 새로 부름');
  assert.equal(f('fold-explain', 'loading'), false);
  assert.equal(f('fold-explain', 'retry'), false, '실패 뒤에는 사람이 "다시 시도"를 눌러야');
});

test('UI8-AI renderExplainCard — 대기·만드는 중엔 버튼 없음, 실패 뒤에만 "다시 시도" 버튼', NA, () => {
  const doc = fakeDocument();
  const prev = globalThis.document;
  globalThis.document = doc;
  try {
    const card = doc.createElement('article');
    const t = TEXT;
    cards.mod.renderExplainCard(card, { status: 'idle' }, t);
    assert.equal(card.findAll('button').length, 0, '대기 상태에 버튼');
    cards.mod.renderExplainCard(card, { status: 'loading' }, t);
    assert.equal(card.findAll('button').length, 0, '만드는 중에 버튼');
    assert.ok(card.textContent.includes(t.explain.loading));
    let asked = 0;
    cards.mod.renderExplainCard(card, { status: 'retry', onRequest: () => { asked++; } }, t);
    const btns = card.findAll('button');
    assert.equal(btns.length, 1);
    assert.equal(btns[0].textContent, t.explain.retry);
    btns[0].click();
    assert.equal(asked, 1);
  } finally {
    globalThis.document = prev;
  }
  assert.equal(TEXT.explain.retry, '다시 시도');
});

test('UI8-AI main.js — 펼치기 클릭이 shouldAutoExplain을 거치고, 실패하면 retry 상태로', () => {
  const main = read('js/main.js');
  assert.match(main, /shouldAutoExplain\(/);
  const run = /async function runExplain[\s\S]*?\r?\n}\r?\n/.exec(main)?.[0] ?? '';
  assert.match(run, /status: 'retry'/);
  assert.ok(!/status: 'idle', onRequest/.test(main), '대기 상태 카드에 버튼(onRequest)이 남음');
});
