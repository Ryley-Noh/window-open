// UI-3 — "왜 그런가요?" 펼치기 · 쉬운 말·문구 통일 · 글자 크기 조절 (tasks/UI-3.md, PRD 9장 S3·F-08·F-09·F-10, 9.4, 13장)
// UI3-SAME: 하드코딩 → rules.json text.ui.*로 옮긴 문구가 옮기기 전과 글자 하나까지 같음(바꿀 말 표에 있는 것 빼고).
//           기대 문장은 옮기기 전(12/7) 코드가 만든 문장을 그대로 적어 둔 것 — 고치지 않는다
// UI3-TEXT: 바꿀 말(배지 3·풍하 2·대기정체 시각·대략 위치·기준 대비·저장 자료·배출 농도) 기대 문장, 금칙어, text.ui 키
// UI3-WHY: whyLines(vm, text) — 시나리오 6종 + 예시 vm 고정 기대값, 입력 vm 값만 씀
// UI3-FONT: 글자 크기 단계(올림·내림·끝에서 멈춤·저장 실패 시 메모리)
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

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const fill = (tpl, vars = {}) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));

// ---------- UI3-SAME ----------
// [text.ui 경로, 자리 표시자 값, 옮기기 전 화면 문장]
const SAME = [
  // cards.js
  ['cards.why', {}, '왜?'],
  ['cards.w1Judge', { grade: '낮음', total: 2 }, '굴뚝·바람 판정: 낮음 (점수 2)'],
  ['cards.stationTitle', { name: '덕신리' }, '측정된 값 (덕신리 측정소)'],
  ['cards.stationTitleBare', {}, '측정된 값'],
  ['cards.stationFailed', {}, '측정소 값을 불러오지 못했어요.'],
  ['cards.kindLive', {}, '실시간'],
  ['cards.phiLegacy', { phi: 45 }, '허용각 ±45°(기본값 · 안정도 미반영)'],
  ['cards.phiStability', { phi: 29.7, plume: 9.8, cls: '(D)', wind: 28 }, '허용각 ±29.7° = 연기 퍼짐 9.8°(D) ⊕ 풍향 불확실성 28°(가정)'],
  ['cards.deltaExcluded', {}, '제외(바람 방향 아님)'],
  ['cards.deltaInside', { name: '일치' }, '구역 안 (일치)'],
  ['cards.deltaDeg', { deg: 12.5, name: '인접' }, '12.5° (인접)'],
  ['cards.alignMatch', {}, '일치'],
  ['cards.alignAdjacent', {}, '인접'],
  ['cards.evidenceTitle', {}, '판정 근거 (바람으로 추정 · 상위 3곳)'],
  ['cards.formulaRadius', { line: '사업장 최고 8 = 8 → 높음', km: 10 }, '사업장 최고 8 = 8 → 높음 · 반경 10km'],
  ['cards.formulaFallback', { total: 8, grade: '높음', km: 10 }, '종합 점수 8 → 판정 높음 · 반경 10km'],
  ['cards.phiColCalm', {}, 'Δ'],
  ['cards.phiCol', { phi: 29.7 }, 'Δ (허용각 ±29.7°)'],
  ['cards.cols.name', {}, '사업장'],
  ['cards.cols.distance', {}, '거리'],
  ['cards.cols.parts', {}, '점수 내역'],
  ['cards.cols.total', {}, '합계'],
  ['cards.noData', {}, '자료 없음'],
  ['cards.evidenceCaption', {}, '판정 근거 표: 점수 상위 3곳 사업장'],
  ['cards.partsNote', {}, '점수 내역 = 풍향 + 거리 + 배출 수준 · 거리·Δ는 점수가 가장 높게 나온 대표점 기준'],
  // map.js
  ['map.legendSector', { phi: 29.7 }, '지금 바람이 불어오는 쪽(우리 집 기준 ±29.7°)'],
  ['map.legendWind', { vec: 250, wsd: 3.2 }, '바람 250°에서 불어옴 · 3.2m/s · 퍼지는 범위 예측 아님'], // UI-6 D2 범례 꼬리
  ['map.legendAdjacent', {}, '인접 구간(옅게)'],
  ['map.legendHome', { label: '울산 울주군 온산읍 덕신리' }, '우리 집 (울산 울주군 온산읍 덕신리)'],
  ['map.legendRings', { rings: '5/10' }, ' · 거리 링 5/10km'],
  ['map.legendFacility', {}, '사업장 대략 위치(원·구역) — 실제 굴뚝 위치와 다를 수 있음'],
  ['map.listSummary', { n: 78 }, '지도에 표시한 사업장 78곳 (표로 보기)'],
  ['map.labelAria', { member: 'A · 기준의 절반 안팎 · 대략 ±0.5km' }, 'A · 기준의 절반 안팎 · 대략 ±0.5km — 자세히 보기'],
  ['map.groupAria', { n: 2, list: 'A · x · y, B · x · y' }, '같은 위치 2곳: A · x · y, B · x · y — 목록 보기'],
  ['map.dotTitle', { name: 'A' }, 'A 대표점'],
  ['map.fallback', {}, '지도를 불러오지 못했어요. 계산 과정 보기의 표에서 같은 정보를 볼 수 있어요.'], // UI-6 P3(사람 12/9)
  ['map.home', {}, '⌂ 우리 집'],
  // main.js
  ['main.timeUnknown', {}, '시각 미상'],
  ['main.sourceNames.tms', {}, '굴뚝'],
  ['main.sourceNames.ncst', {}, '바람'],
  ['main.sourceNames.air', {}, '측정소'],
  ['main.sourceNames.fcst', {}, '하늘상태'],
  ['main.snapTime', { name: '굴뚝', time: '11/23 23시 30분' }, '굴뚝 11/23 23시 30분'],
  ['main.snapWind', { time: '11/29 8시' }, '바람 11/29 8시 · 울산 남구 격자 값(모든 위치 공통)'],
  ['main.snapSky', { time: '11/29 9시' }, '하늘상태 11/29 9시 예보 · 울산 남구 격자 값(모든 위치 공통)'],
  ['main.noData', { name: '측정소' }, '측정소 자료 없음'],
  ['main.liveBadge', {}, '실시간 자료'], // UI-6 3.1
  ['main.liveTime', { name: '바람', time: '12/7 14시', tail: ' 관측 · 격자 102, 84' }, '바람 12/7 14시 관측 · 격자 102, 84'],
  ['main.liveNcstTail', { nx: 102, ny: 84 }, ' 관측 · 격자 102, 84'],
  ['main.liveFcstTail', { nx: 102, ny: 84 }, ' 예보 · 격자 102, 84'],
  ['main.liveSnapshot', { name: '굴뚝', time: '11월 23일 23시 30분' }, '굴뚝 저장 자료(11월 23일 23시 30분)'],
  ['main.noKey', {}, '지금 자료를 받지 못해 저장해 둔 자료로 보여 드려요'], // UI-6 3.1
  ['main.windError', {}, '바람 정보를 불러오지 못했어요'],
  ['main.stationDistance', { km: 1.2 }, '우리 집에서 약 1.2km'],
  ['main.placeHome', { label: '울산 남구 야음장생포동' }, '기준 위치: 울산 남구 야음장생포동'],
  ['main.placeGrid', { nx: 102, ny: 84 }, '바람 격자 102, 84'],
  ['main.placeStation', { name: '야음동' }, '측정소 야음동'],
  ['main.placeStationKm', { name: '야음동', km: 0.8 }, '측정소 야음동(약 0.8km)'],
  ['main.placeNoStation', {}, '측정소 고르지 못함'],
  ['main.tmsStored', { time: '11월 23일 23시 30분' }, '굴뚝 자료: 저장 자료(11월 23일 23시 30분)'],
  ['main.liveLoading', {}, '지금 자료를 받는 중이에요…'],
  ['main.partial', {}, ' 일부 자료는 받지 못해 배지에 표시했어요.'],
  ['main.shown', { label: '울산 남구 야음장생포동', note: '' }, '울산 남구 야음장생포동 결과를 표시했어요.'],
  ['main.demoShown', { label: '가상 위치' }, '시나리오(가상 위치) 결과를 표시했어요.'],
  ['main.demoBadge', {}, '발표용 가상 예시예요 — 사업장·측정값은 실제가 아니에요'], // UI-6 3.1
  ['main.complexFallback', {}, '대형 단지'],
  ['main.addrCandidates', {}, '주소 후보'],
  ['main.addrSearching', {}, '주소를 찾는 중이에요…'],
  ['main.addrCount', { n: 3 }, '후보 3개 — 눌러서 고르세요'],
];

test('UI3-SAME text.ui로 옮긴 문구 = 옮기기 전 화면 문장(글자 하나까지)', () => {
  for (const [path, vars, expected] of SAME) {
    const tpl = get(UI, path);
    assert.equal(typeof tpl, 'string', `text.ui.${path} 없음`);
    assert.equal(fill(tpl, vars), expected, `text.ui.${path}`);
  }
});

// 옮긴 문장이 코드에 다시 남아 있지 않은지(두 곳에 두면 한쪽만 고쳐지는 일이 생긴다)
test('UI3-SAME 옮긴 문장이 화면 코드에 하드코딩으로 남아 있지 않음', () => {
  const src = ['js/ui/cards.js', 'js/ui/map.js', 'js/main.js'].map((p) => [p, read(p).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')]);
  const literals = ['측정된 값 (', '판정 근거 (바람으로 추정', '점수 내역 = 풍향', '인접 구간(옅게)', '사업장 대략 위치(원·구역)', '(표로 보기)',
    '지도를 불러오지 못했어요', '바람 정보를 불러오지 못했어요', '기준 위치: ', '측정소 고르지 못함', '가상 시나리오 — ', '개 — 눌러서 고르세요', '주소를 찾는 중', '— 목록 보기', '— 자세히 보기',
    '울산 남구 격자 값', '지금 자료(기준 시각별)', '실시간 키 없음', '허용각 ±', '제외(바람 방향 아님)'];
  for (const [p, s] of src) {
    for (const lit of literals) assert.ok(!s.includes(lit), `${p}에 "${lit}" 하드코딩`);
  }
});

// ---------- UI3-TEXT ----------
test('UI3-TEXT 바꿀 말 — 근거 배지 3개', () => {
  assert.equal(TEXT.badges.stackWind, '바람으로 판단했어요');
  // S1 A(사람 결정 12/7): W-1은 측정값 또는 경보라 둘 다 담는다(판정 코드 그대로)
  assert.equal(TEXT.badges.measured, '동네 공기 측정값 때문이에요'); // UI-6 3.2
  assert.equal(TEXT.badges.noStation, '측정소 공기는 확인하지 못했어요');
  assert.equal(TEXT.badges.stationOk, '동네 공기도 확인했어요'); // UI-6 3.2
});

test('UI3-TEXT 바꿀 말 — "풍하" 없음(높음·보통 reason — UI-6 3.2에서 더 쉬운 말로, 뜻 그대로)', () => {
  assert.equal(TEXT['높음'].reason, '지금 바람으로 보면 주변 사업장 쪽에서 우리 집 쪽으로 불어올 수 있어요');
  assert.equal(TEXT['보통'].reason, '지금 바람으로 보면 일부 사업장 쪽 바람이 우리 집 가까이로 올 수 있어요');
  assert.equal(TEXT['낮음'].reason, '지금은 주변 굴뚝 쪽 바람이 아니에요', '낮음 reason은 그대로');
  const all = JSON.stringify(TEXT);
  assert.ok(!all.includes('풍하'), 'text에 "풍하"가 남음');
});

test('UI3-TEXT 바꿀 말 — 대기정체 발표 시각은 "6시"(0 붙이지 않음, hourLabel과 같게)', need(cards, 'stagnationLineText'), () => {
  const f = cards.mod.stagnationLineText;
  assert.equal(f({ level: '높음', issuedAt: '2026120606' }, TEXT.stagnation), '공기 머무름: 높음 · 6시 예보'); // UI-6 3.3
  assert.equal(f({ level: '보통', issuedAt: '2026120618' }, TEXT.stagnation), '공기 머무름: 보통 · 18시 예보');
  assert.equal(f({ level: '보통', issuedAt: '2026120600' }, TEXT.stagnation), '공기 머무름: 보통 · 0시 예보');
});

test('UI3-TEXT 바꿀 말 — 대략 위치 · 기준 대비 · 저장 자료 · 자료 없음 · "측정" 시각', () => {
  assert.equal(UI.cards?.cols?.precision, '대략 위치');
  assert.equal(UI.cards?.cols?.pct, '기준 대비');
  assert.equal(UI.map?.listCols?.precision, '대략 위치');
  assert.equal(UI.map?.listCols?.pct, '기준 대비');
  assert.equal(fill(UI.cards?.sourceBadge, { time: '9시' }), '저장 자료(9시 기준)');
  assert.equal(UI.main?.snapshotBadge, '저장해 둔 자료'); // UI-6 3.1
  assert.equal(UI.cards?.kindStored, '저장 자료');
  assert.equal(fill(UI.cards?.stationTime, { time: '11/29 9시', kind: '저장 자료' }), '11/29 9시 측정 · 에어코리아 저장 자료(확정 전 자료)');
  // 실시간에서 받지 못한 자료도 칸 이름은 "자료 없음"(바꿀 말 표)
  assert.equal(fill(UI.main?.noData, { name: '굴뚝' }), '굴뚝 자료 없음');
});

test('UI3-TEXT 바꿀 말 — "배출 농도" 띄어쓰기(하단 바·면책 전문)', () => {
  assert.ok(TEXT.noticeBar.text.includes('굴뚝 배출 농도는'), TEXT.noticeBar.text);
  const html = read('index.html');
  assert.ok(!html.includes('배출농도'), 'index.html에 "배출농도"가 남음');
  assert.ok(!read('data/explain_templates.json').includes('배출농도'), 'explain_templates.json에 "배출농도"');
});

// rules.json의 문자열 전부(깊이 무관)
const strings = (o) => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strings) : []);
const FORBIDDEN = RULES.explain.forbidden;
const ALLOWED = []; // UI-6 D2 — 범례 꼬리가 "퍼지는 범위 예측 아님"이 되어 허용 표현 없음(사람 12/9)
const clean = (s) => ALLOWED.reduce((a, w) => a.split(w).join(''), String(s));

test('UI3-TEXT text.ui 키 있음 + 금칙어 없음', () => {
  for (const k of ['cards', 'map', 'main', 'fold', 'why', 'fontScale']) assert.equal(typeof UI[k], 'object', `text.ui.${k} 없음`);
  for (const k of ['why', 'calc']) assert.equal(typeof UI.fold[k], 'string', `text.ui.fold.${k}`);
  for (const k of ['wind', 'windAway', 'station', 'alert', 'nearTitle', 'gradeLegend']) assert.equal(typeof UI.why[k], 'string', `text.ui.why.${k}`);
  assert.equal(TEXT.stationLine.unknown, '확인 못 함'); // D2 B
  assert.equal(UI.fontScale.smaller, '가− 글자 작게'); // S13 — 보이는 글자를 이름에 포함(WCAG 2.5.3)
  assert.equal(UI.fontScale.larger, '가+ 글자 크게');
  for (const k of ['group', 'smaller', 'larger', 'smallerLabel', 'largerLabel', 'now']) assert.equal(typeof UI.fontScale[k], 'string', `text.ui.fontScale.${k}`);
  assert.match(UI.fontScale.now, /\{pct\}/);
  for (const s of [...strings(UI), ...strings(TEXT.badges), TEXT['높음'].reason, TEXT['보통'].reason, TEXT.noticeBar.text]) {
    for (const w of FORBIDDEN) assert.ok(!clean(s).includes(w), `금칙어 "${w}": ${s}`);
  }
});

test('UI3-TEXT index.html 펼치기 제목·글자 크기 버튼 = rules.json 문구', () => {
  const html = read('index.html');
  const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const summary = (id) => new RegExp(`<button[^>]*data-fold="${id}"[^>]*>([^<]*)</button>`).exec(html)?.[1]; // UI-6: <details> 대신 버튼 3개
  assert.equal(summary('fold-why'), UI.fold.why);
  assert.equal(summary('fold-calc'), UI.fold.calc);
  assert.match(html, new RegExp(`id="font-down"[^>]*aria-label="${esc(UI.fontScale.smaller)}"[^>]*>${esc(UI.fontScale.smallerLabel)}<`));
  assert.match(html, new RegExp(`id="font-up"[^>]*aria-label="${esc(UI.fontScale.larger)}"[^>]*>${esc(UI.fontScale.largerLabel)}<`));
  assert.match(html, new RegExp(`role="group"[^>]*aria-label="${UI.fontScale.group}"`));
  // F-10 하단 바는 접기 밖(항상 보임), F-08 배지는 답 카드 안(접기 밖)
  assert.ok(html.indexOf('class="notice-bar"') > html.lastIndexOf('</details>'), '하단 안내 바가 접기 안에 있음');
  const why = html.indexOf('id="fold-why"');
  assert.ok(html.indexOf('id="advice-card"') < why && html.indexOf('col-map') > 0 && html.indexOf('col-map') < why, '답 카드·지도는 첫 화면(접기 위)');
  // 근거 표·지도 표·검증 링크는 "판정 계산 자세히" 안, 측정소 카드는 "왜 그런가요?" 안, AI 해설은 그 사이
  const calc = html.indexOf('id="fold-calc"');
  for (const id of ['evidence', 'map-list']) assert.ok(html.indexOf(`id="${id}"`) > calc, `#${id}가 판정 계산 자세히 밖`);
  // UI-5: 측정소 카드는 6타일로 바뀌어 첫 화면(답 카드 아래, 펼치기 밖)으로 옮김(tasks/UI-5.md 3.3) — 위치는 UI5-PLACE가 검사
  assert.ok(html.indexOf('id="station-card"') < why, '측정소 타일 카드가 펼치기 안');
  assert.ok(html.indexOf('id="explain-card"') > why && html.indexOf('id="explain-card"') < calc, 'AI 해설은 왜 그런가요? 바로 아래');
});

// ---------- UI3-WHY ----------
const NW = need(panel, 'whyLines');
const advise = (d) => d; // 시나리오 vm은 판정 결과가 들어 있다(advice는 whyLines가 쓰지 않음)
const demo = (k) => {
  const d = readJson(`data/fallback/demo-${k}.json`);
  return advise({ ...d, facilities: d.facilities.map((f) => ({ id: f.label, ...f })) });
};
const NO_ST = '근처 측정소 공기: 확인 못 함'; // D2 B
const AWAY = '지금 바람은 주변 사업장 쪽에서 오지 않아요';

test('UI3-WHY 시나리오 6종 — 바람 · 측정소 공기 · 대기정체(있을 때)', NW, () => {
  const w = (k) => panel.mod.whyLines(demo(k), TEXT);
  assert.deepEqual(w('w4'), [AWAY, '근처 측정소 공기: 보통']);
  assert.deepEqual(w('w0'), [AWAY, NO_ST]);
  assert.deepEqual(w('high'), ['점수가 가장 높은 사업장 A: 지금 바람이 그쪽에서 불어와요', '근처 측정소 공기: 보통']);
  assert.deepEqual(w('w1'), [AWAY, '근처 측정소 공기: 나쁨 (초미세먼지)']);
  // S18(사람 결정 12/7): 경보로 W-1이면 이유에 경보 줄(시나리오의 모의 경보 이름 — main.js withAlertName과 같은 틀)
  const named = (d) => ({ ...d, alert: { ...d.alert, name: fill(TEXT.alert.name, { item: TEXT.alert.itemNames[d.alert.item] ?? d.alert.item, level: d.alert.level ?? TEXT.alert.levelUnknown }) } });
  assert.deepEqual(panel.mod.whyLines(named(demo('alert')), TEXT), [AWAY, '근처 측정소 공기: 보통', fill(TEXT.ui.why.alert, { name: named(demo('alert')).alert.name })]);
  // 정온: 방향 문장 대신 정온 안내, 대기정체 줄(6시 발표 — 0 붙이지 않음)
  assert.deepEqual(w('calm'), ['바람이 거의 없어 어느 쪽에서 오는지 알기 어려워요', '근처 측정소 공기: 보통', '공기 머무름: 높음 · 6시 예보']);
});

// 예시 vm(직접 만든 고정값) — 구역 안·인접·사업장 없음·대기정체 확인 불가
const vm = (over = {}) => ({
  wind: { calm: false, vec: 250, wsd: 3, phi: 30 },
  station: { ok: true, grades: { pm10: '좋음', pm25: '좋음', o3: '좋음', no2: '좋음', so2: '좋음', co: '좋음' } },
  radius_km: 10,
  facilities: [],
  ...over,
});
const fac = (label, score, top = true) => ({ id: label, label, top, score: { align: 0, dist: 0, level: 0, total: 0, excluded: false, inside: false, distance_km: 1, delta_deg: null, ...score } });

test('UI3-WHY 예시 vm — 구역 안 · 인접 · 사업장 없음 · 대기정체 있음/확인 불가', NW, () => {
  const w = (o) => panel.mod.whyLines(vm(o), TEXT);
  assert.deepEqual(w({ facilities: [fac('K단지', { align: 3, inside: true, total: 8 }), fac('L', { excluded: true })] }),
    ['점수가 가장 높은 K단지: 우리 집이 이 구역 안에 있어요', '근처 측정소 공기: 좋음']);
  assert.deepEqual(w({ facilities: [fac('M', { align: 1, total: 4 })] }), ['점수가 가장 높은 M: 바람이 그쪽 옆에서 불어와요', '근처 측정소 공기: 좋음']);
  // top 표시가 없는 사업장만 있으면(반경 안 사업장 없음과 같음) 사업장 없음 문장
  assert.deepEqual(w({ facilities: [fac('N', { align: 3 }, false)] }), ['우리 집 10km 안에는 굴뚝을 재는 사업장이 없어요', '근처 측정소 공기: 좋음']);
  assert.deepEqual(w({ stagnation: { level: '보통', issuedAt: '2026120718' } }),
    ['우리 집 10km 안에는 굴뚝을 재는 사업장이 없어요', '근처 측정소 공기: 좋음', '공기 머무름: 보통 · 18시 예보']);
  // 대기정체를 받지 못했으면(null) 줄을 만들지 않는다 — 답 카드의 "확인 불가" 줄이 이미 알린다
  assert.deepEqual(w({ stagnation: null }), ['우리 집 10km 안에는 굴뚝을 재는 사업장이 없어요', '근처 측정소 공기: 좋음']);
});

test('UI3-WHY 새 계산 없음 — 입력 vm을 바꾸지 않고, 관문 결과가 없는 사업장은 바람 줄을 빼고 나머지만', NW, () => {
  const v = vm({ facilities: [fac('P', { align: 2 })] }); // 관문 점수가 일치·인접이 아닌 값 → 바람 문장 없음
  const before = JSON.stringify(v);
  assert.deepEqual(panel.mod.whyLines(v, TEXT), ['근처 측정소 공기: 좋음']);
  assert.equal(JSON.stringify(v), before);
});

// ---------- UI3-FONT ----------
const NF = need(cards, 'createFontScale', 'stepFontScale');

test('UI3-FONT 단계 — 올림·내림, 끝에서 멈춤, 모르는 값은 100%에서', NF, () => {
  const { stepFontScale, FONT_STEPS } = cards.mod;
  assert.deepEqual(FONT_STEPS, [0.9, 1, 1.15, 1.3]);
  assert.equal(stepFontScale(1, +1), 1.15);
  assert.equal(stepFontScale(1.15, +1), 1.3);
  assert.equal(stepFontScale(1.3, +1), 1.3);
  assert.equal(stepFontScale(1, -1), 0.9);
  assert.equal(stepFontScale(0.9, -1), 0.9);
  assert.equal(stepFontScale(2, +1), 1.15);
  assert.equal(stepFontScale(undefined, -1), 0.9);
});

test('UI3-FONT 저장 — 저장소에 남기고 다시 읽음, 저장소가 없거나 실패하면 메모리만', NF, () => {
  const mem = new Map();
  const ok = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const a = cards.mod.createFontScale(ok);
  assert.equal(a.value, 1);
  assert.equal(a.step(+1), 1.15);
  assert.equal(cards.mod.createFontScale(ok).value, 1.15, '다시 열면 저장한 값');
  const broken = { getItem: () => { throw new Error('막힘'); }, setItem: () => { throw new Error('막힘'); } };
  const b = cards.mod.createFontScale(broken);
  assert.equal(b.value, 1);
  assert.equal(b.step(+1), 1.15);
  assert.equal(b.step(+1), 1.3);
  assert.equal(b.value, 1.3, '저장 실패해도 메모리 값은 유지');
  const none = cards.mod.createFontScale(null);
  assert.equal(none.step(-1), 0.9);
  // 저장된 값이 단계에 없으면 100%
  mem.set('fontScale', '7');
  assert.equal(cards.mod.createFontScale(ok).value, 1);
});
