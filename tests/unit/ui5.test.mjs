// UI-5 — 대시보드형 화면 개편(UI-4 합침) (tasks/UI-5.md, PRD 9장 S1·S3·S4, 9.4·9.4.1, F-08·F-10·F-11·F-12, 13장, AGENTS 3.4)
// UI5-TILES: stationTiles(station, text) — 측정소 6타일(순서·등급 키·자료 없음·확인 불가). 새 계산 없음
// UI5-CARDS: 아래 3카드 데이터 — windCardData·topCardData·stagCardData(vm 값만, 정온·바람 오류·없음 포함)
// UI5-PLACE: 자료 기준 시각 칩은 "판정 계산 자세히" 안, #source-badge는 첫 화면, 구역 안내 문장은 정해진 두 곳에만,
//            지도 범례 기본 3개 + "퍼지는 범위 예측 아님"(UI-6 D2), 답 카드에서 측정소 한 줄·대기정체 줄을 뺌
// UI5-TEXT: 새 문구 키 있음 + 금칙어 없음, 머리 띠 문구 = rules.json(하단 띠는 UI1-TEXT 그대로)
// UI5-TARGET: 지도 사업장 버튼에 누르기 영역 클래스(24×24px 이상)
// UI5-B: 여유 항목 B2(이름표 "외 {n}곳" → rules.json)·B4(whyItems kind, 측정값 목록 aria-label)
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
const ORDER = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

// ---------- UI5-TILES ----------
const NT = need(cards, 'stationTiles');
const tile = (key, grade, level) => ({ key, name: TEXT.itemNames[key], grade, level });

test('UI5-TILES 6항목 순서·등급 키·등급 글자(시나리오 w4)', NT, () => {
  const r = cards.mod.stationTiles(demo('w4').station, TEXT);
  assert.deepEqual(r.tiles.map((t) => t.key), ORDER);
  assert.deepEqual(r.tiles, [
    tile('pm10', 'normal', '보통'), tile('pm25', 'good', '좋음'), tile('o3', 'normal', '보통'),
    tile('no2', 'good', '좋음'), tile('so2', 'good', '좋음'), tile('co', 'good', '좋음'),
  ]);
  assert.equal(r.notice, null);
});

test('UI5-TILES 나쁨 항목도 그대로(시나리오 w1 PM2.5 나쁨)', NT, () => {
  const r = cards.mod.stationTiles(demo('w1').station, TEXT);
  assert.deepEqual(r.tiles[1], tile('pm25', 'bad', '나쁨'));
  assert.equal(r.notice, null);
});

test('UI5-TILES 값 없음·예상 밖 문자열 → none 칩 + "자료 없음"', NT, () => {
  const st = { name: 'X', ok: true, grades: { pm10: '좋음', pm25: '매우나쁨', o3: null, no2: '측정자료확인중', so2: undefined }, time: null };
  const r = cards.mod.stationTiles(st, TEXT);
  assert.deepEqual(r.tiles, [
    tile('pm10', 'good', '좋음'), tile('pm25', 'verybad', '매우나쁨'), tile('o3', 'none', UI.cards.noData),
    tile('no2', 'none', UI.cards.noData), tile('so2', 'none', UI.cards.noData), tile('co', 'none', UI.cards.noData),
  ]);
  assert.equal(r.notice, null, 'PM10·PM2.5 등급이 있으면 확인됨(PRD 8.4.1)');
});

test('UI5-TILES 측정소 확인 불가 — 응답 없음이면 타일 없이 카드 문구(badges.noStation)', NT, () => {
  for (const st of [demo('w0').station, null, undefined, { ok: false, grades: {} }]) {
    assert.deepEqual(cards.mod.stationTiles(st, TEXT), { tiles: [], notice: TEXT.badges.noStation });
  }
});

test('UI5-TILES 응답은 있으나 PM2.5 없음 → 6타일 + 확인 불가 문구(stationConfirmed 그대로)', NT, () => {
  const r = cards.mod.stationTiles({ ok: true, grades: { pm10: '좋음' } }, TEXT);
  assert.equal(r.tiles.length, 6);
  assert.deepEqual(r.tiles[1], tile('pm25', 'none', UI.cards.noData));
  assert.equal(r.notice, TEXT.badges.noStation);
});

test('UI5-TILES 입력을 바꾸지 않음', NT, () => {
  const st = demo('w1').station;
  const before = JSON.stringify(st);
  cards.mod.stationTiles(st, TEXT);
  assert.equal(JSON.stringify(st), before);
});

// ---------- UI5-CARDS ----------
const NC = need(panel, 'windCardData', 'topCardData', 'stagCardData');
const B = UI.bottom ?? {};
const OBS = (vm) => fill(B.windObserved, { time: cards.mod.dayHourLabel(vm.base_time) });

test('UI5-CARDS 바람 — 풍속(큰 글자) · 방향 · 관측 시각 · 꼬리 문구', NC, () => {
  const vm = demo('w4');
  assert.deepEqual(panel.mod.windCardData(vm, TEXT), {
    big: fill(B.windSpeed, { wsd: 3.2 }),
    lines: [fill(B.windFrom, { dir: '북북서' }), OBS(vm), B.windTail], // UI-6 3.3 각도 → 16방위 이름
  });
  assert.equal(fill(B.windSpeed, { wsd: 3.2 }), '초속 3.2m');
  assert.equal(OBS(vm), '11/29 15시 관측');
});

test('UI5-CARDS 바람 — 정온은 방향 대신 정온 문구(calmNote), 바람 오류는 오류 문구만', NC, () => {
  const vm = demo('calm');
  assert.deepEqual(panel.mod.windCardData(vm, TEXT), {
    big: fill(B.windSpeed, { wsd: 0.3 }), lines: [TEXT.calmNote, OBS(vm), B.windTail],
  });
  assert.deepEqual(panel.mod.windCardData({ windError: true }, TEXT), { big: null, lines: [UI.main.windError] });
});

test('UI5-CARDS 상위 3곳 — 근거 표와 같은 top 3곳·같은 순서, 모양 기호 + 거리 + 바람 문장(windSentence)', NC, () => {
  for (const k of ['w4', 'w0', 'high', 'w1', 'alert', 'calm']) {
    const vm = demo(k);
    const r = panel.mod.topCardData(vm, TEXT);
    const top = vm.facilities.filter((f) => f.top);
    assert.deepEqual(r.items.map((x) => x.id), top.map((f) => f.id), k);
    assert.equal(r.empty, null);
    r.items.forEach((x, i) => {
      const f = top[i];
      assert.equal(x.label, f.label);
      assert.equal(x.glyph, cards.mod.levelStyle(f.level_pct).glyph);
      assert.equal(x.distance, fill(TEXT.mapInfo.distance, { km: f.score.distance_km }));
      assert.equal(x.wind, panel.mod.windSentence(f, vm.wind, TEXT));
    });
  }
  const high = panel.mod.topCardData(demo('high'), TEXT);
  assert.deepEqual(high.items.map((x) => x.wind), Array(3).fill(TEXT.mapInfo.match));
  assert.equal(high.items[0].distance, '우리 집에서 1.72km');
  assert.deepEqual(panel.mod.topCardData(demo('w4'), TEXT).items.map((x) => x.wind), Array(3).fill(TEXT.mapInfo.away));
  assert.deepEqual(panel.mod.topCardData(demo('calm'), TEXT).items.map((x) => x.wind), Array(3).fill(TEXT.mapInfo.calm));
});

test('UI5-CARDS 상위 3곳 — 사업장 없음 문장, 바람 오류면 null(카드 숨김)', NC, () => {
  const vm = { wind: { calm: false }, radius_km: 10, facilities: [{ id: 'N', label: 'N', top: false, score: { align: 3 } }] };
  assert.deepEqual(panel.mod.topCardData(vm, TEXT), { items: [], empty: fill(TEXT.reasons.noFacility, { radius: 10 }) });
  assert.equal(panel.mod.topCardData({ windError: true }, TEXT), null);
});

test('UI5-CARDS 대기정체 — 단계(큰 글자) + 예보 시각(UI-6), 없음·실패·필드 없음은 확인 불가', NC, () => {
  assert.deepEqual(panel.mod.stagCardData(demo('calm'), TEXT), { big: '높음', line: '6시 예보' }); // UI-6 3.3 요약 칸 작은 글씨
  const unknown = { big: null, line: TEXT.stagnation.unknown };
  assert.deepEqual(panel.mod.stagCardData({ stagnation: null }, TEXT), unknown);
  assert.deepEqual(panel.mod.stagCardData(demo('w4'), TEXT), unknown);
  assert.deepEqual(panel.mod.stagCardData({ windError: true, stagnation: { level: '보통', issuedAt: '2026120718' } }, TEXT),
    { big: '보통', line: '18시 예보' }, '바람 오류여도 대기정체는 보인다');
});

test('UI5-CARDS 입력 vm을 바꾸지 않음', NC, () => {
  const vm = demo('calm');
  const before = JSON.stringify(vm);
  panel.mod.windCardData(vm, TEXT);
  panel.mod.topCardData(vm, TEXT);
  panel.mod.stagCardData(vm, TEXT);
  assert.equal(JSON.stringify(vm), before);
});

// ---------- UI5-PLACE ----------
const html = read('index.html');
const at = (s) => html.indexOf(s);

test('UI5-PLACE 자료 기준 시각 칩(#source-times)은 "판정 계산 자세히" 안, #source-badge는 첫 화면(펼치기 밖·답 카드 위)', () => {
  const calc = at('id="fold-calc"');
  assert.ok(at('id="source-times"') > calc, '#source-times가 판정 계산 자세히 밖');
  assert.ok(at('id="source-times"') < html.indexOf('</details>', calc), '#source-times가 판정 계산 자세히 뒤');
  assert.ok(at('id="source-badge"') > 0 && at('id="source-badge"') < at('id="advice-card"'), '#source-badge가 답 카드 아래');
  assert.ok(at('id="source-badge"') > at('id="result"') && at('id="source-badge"') < at('id="fold-why"'), '#source-badge가 결과 첫머리(펼치기 앞)에 없음');
});

test('UI5-PLACE 그리드 — 답 카드가 지도보다 먼저(좁은 화면 순서), 측정소 타일은 답 카드 다음·펼치기 밖, 아래 3카드는 펼치기 위', () => {
  const why = at('id="fold-why"');
  assert.ok(at('id="advice-card"') < at('col-map'), '답 카드가 지도보다 뒤');
  assert.ok(at('id="station-card"') > at('id="advice-card"') && at('id="station-card"') < why, '측정소 타일 카드 자리');
  // UI-6: 바람·대기정체 카드는 답 카드 안 요약 3칸(#summary)으로, 상위 3곳은 오른쪽 열 #top-card로 옮김
  for (const id of ['summary', 'top-card']) assert.ok(at(`id="${id}"`) > 0 && at(`id="${id}"`) < why, `#${id} 자리`);
  assert.ok(at('id="explain-card"') > why && at('id="explain-card"') < at('id="fold-calc"'), 'AI 해설은 두 펼치기 사이');
  assert.ok(at('id="map-wind"') > at('class="map-wrap') && at('id="map-wind"') < at('id="map-legend"'), '지도 위 바람 상자');
});

test('UI5-PLACE 머리 띠 — 주소 입력·검색·반경·글자 크기·판정 기준(시작 본문에는 입력칸 없음)', () => {
  const head = /<header[^>]*class="topbar"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? '';
  for (const s of ['id="addr"', 'type="submit"', 'id="font-down"', 'id="font-up"', 'href="validation.html"', '<h1']) assert.ok(head.includes(s), `머리 띠에 ${s} 없음`);
  assert.ok(/<label[^>]*for="addr"/.test(head), '주소 입력 label');
  // UI-6: 시작 본문 없음 — 입력칸은 머리 띠에 하나뿐, 예시·시나리오는 발표용 줄(?demo, UI6-DEMO가 검사)
  assert.equal((html.match(/id="addr"/g) ?? []).length, 1, '입력칸이 중복');
});

test('UI5-PLACE 구역 안내 문장(siteFailed)은 "왜 그런가요?"와 근거 표 아래 두 곳에서만 — 지도 범례에는 없음', () => {
  const uses = (p) => (read(p).match(/siteFailedText\(/g) ?? []).length;
  assert.equal((read('js/ui/cards.js').match(/text\.siteFailed\b/g) ?? []).length >= 1, true);
  for (const p of ['js/main.js', 'js/ui/map.js', 'js/ui/panel.js']) assert.ok(!/text\.siteFailed\b/.test(read(p)), `${p}가 siteFailed 문구를 직접 씀`);
  assert.equal(uses('js/ui/map.js'), 0, '지도 범례에 구역 안내');
  assert.ok(uses('js/ui/panel.js') >= 1, '"왜 그런가요?"에 구역 안내 없음');
  assert.ok(uses('js/main.js') >= 1, '근거 표 아래 구역 안내 없음');
});

const NS = need(cards, 'siteFailedText');
test('UI5-PLACE siteFailedText — 조회 끝 + 실패 단지가 있을 때만', NS, () => {
  const f = (sites) => cards.mod.siteFailedText(sites, TEXT);
  assert.equal(f({ status: 'done', failed: ['온산국가산단', null] }), fill(TEXT.siteFailed, { sites: `온산국가산단·${UI.main.complexFallback}` }));
  assert.equal(f({ status: 'loading', failed: ['A'] }), null);
  assert.equal(f({ status: 'done', failed: [] }), null);
  assert.equal(f(null), null);
});

const NL = need(mapMod, 'legendItems');
test('UI5-PLACE 지도 범례 기본 3개 — 우리 집 · 지금 바람이 불어오는 쪽 (퍼지는 범위 예측 아님) · 사업장(대략 위치)', NL, () => {
  const items = mapMod.mod.legendItems(demo('w4'), TEXT, false);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((x) => x.text), [UI.map.legendSectorShort, UI.map.legendHomeShort, UI.map.legendFacilityShort]);
  assert.ok(items[0].text.includes('지금 바람이 불어오는 쪽') && items[0].text.includes('퍼지는 범위 예측 아님')); // UI-6 D2 · R2(사람 12/9)
  // 정온 — 부채꼴이 없으므로 정온 안내가 그 자리
  assert.deepEqual(mapMod.mod.legendItems(demo('calm'), TEXT, false).map((x) => x.text), [TEXT.calmNote, UI.map.legendHomeShort, UI.map.legendFacilityShort]);
});

test('UI5-PLACE 지도 범례 — 구역 조회 중 안내·배출 수준 5종은 "지도 자세히"에서만, 구역 실패 문장은 어디에도 없음', NL, () => {
  const vm = { ...demo('w4'), sites: { status: 'loading', failed: ['온산국가산단'] } };
  const plain = mapMod.mod.legendItems(vm, TEXT, false).map((x) => x.text);
  assert.equal(plain.length, 3);
  const detail = mapMod.mod.legendItems(vm, TEXT, true).map((x) => x.text);
  assert.ok(detail.includes(TEXT.siteLoading));
  assert.ok(detail.includes(fill(UI.map.legendSector, { phi: 30 })), '자세히에는 허용각');
  for (const s of cards.mod.LEVEL_ORDER) assert.ok(detail.some((t) => t === s.name), s.name);
  const done = { ...vm, sites: { status: 'done', failed: ['온산국가산단'] } };
  for (const d of [false, true]) {
    assert.ok(!mapMod.mod.legendItems(done, TEXT, d).some((x) => x.text.includes('구역 정보를 불러오지 못해')), '범례에 구역 실패 문장');
  }
});

const NB = need(mapMod, 'windBoxText');
test('UI5-PLACE 지도 위 바람 상자 — 범례(자세히)와 같은 값, 화살표는 바람이 가는 쪽, 정온은 mapInfo.calm', NB, () => {
  assert.deepEqual(mapMod.mod.windBoxText(demo('w4'), TEXT), { text: fill(UI.map.windBox, { dir: '북북서', wsd: 3.2 }), rotate: 160 });
  assert.equal(fill(UI.map.windBox, { dir: '북북서', wsd: 3.2 }), '북북서쪽에서 불어와요 · 초속 3.2m'); // UI-6 3.3 각도 → 16방위
  assert.deepEqual(mapMod.mod.windBoxText(demo('calm'), TEXT), { text: TEXT.mapInfo.calm, rotate: null });
  assert.equal(mapMod.mod.windBoxText({ windError: true }, TEXT), null);
});

test('UI5-PLACE 답 카드에 측정소 한 줄·대기정체 줄을 그리지 않음(타일 카드·대기정체 카드로 옮김)', () => {
  const src = read('js/ui/cards.js');
  const body = /export function renderAdviceCard[\s\S]*?\r?\n}\r?\n/.exec(src)?.[0] ?? '';
  assert.ok(body, 'renderAdviceCard 없음');
  assert.ok(!body.includes('stationLineParts'), '답 카드에 측정소 한 줄');
  assert.ok(!body.includes('stagnationLineText') && !body.includes('text.stagnation'), '답 카드에 대기정체 줄');
});

// ---------- UI5-TEXT ----------
const strings = (o) => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(strings) : []);
const FORBIDDEN = RULES.explain.forbidden;
const ALLOWED = []; // UI-6 D2 — 범례 꼬리가 "퍼지는 범위 예측 아님"이 되어 허용 표현 없음(사람 12/9)
const clean = (s) => ALLOWED.reduce((a, w) => a.split(w).join(''), String(s));

test('UI5-TEXT 새 키 있음 + 금칙어 없음', () => {
  const want = {
    head: ['radiusTime', 'criteria', 'homeLink'], // UI-6: 반경은 답 카드 머리 "주변 10km · ○시 기준"
    tiles: ['title', 'place', 'placeBare', 'chip'],
    bottom: ['windSpeed', 'windFrom', 'windObserved', 'windTail'], // UI-6: 칸 제목은 text.ui.summary
  };
  for (const [g, keys] of Object.entries(want)) for (const k of keys) assert.equal(typeof UI[g]?.[k], 'string', `text.ui.${g}.${k}`);
  for (const k of ['windBox', 'legendSectorShort', 'legendHomeShort', 'legendFacilityShort', 'labelMore']) assert.equal(typeof UI.map[k], 'string', `text.ui.map.${k}`);
  assert.equal(typeof UI.why.measuredAria, 'string');
  assert.equal(typeof UI.cards.topTime, 'string');
  assert.equal(B.windTail, '바람이 바뀌면 판정도 바뀌어요'); // PRD 4장 F 문제 "바람이 바뀌면 판정도 바뀝니다"(해요체)
  for (const s of [...strings(UI.head), ...strings(UI.tiles), ...strings(UI.bottom), ...strings(UI.map), ...strings(UI.why), UI.cards.topTime]) {
    for (const w of FORBIDDEN) assert.ok(!clean(s).includes(w), `금칙어 "${w}": ${s}`);
  }
});

test('UI5-TEXT 머리 띠 문구 = rules.json(판정 기준·처음으로)', () => {
  const head = /<header[^>]*class="topbar"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? '';
  assert.ok(!head.includes('head-radius'), 'UI-6: 반경은 머리 띠에서 뺌');
  const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(head, new RegExp(`href="validation.html"[^>]*>${esc(UI.head.criteria)}<`));
  assert.match(head, new RegExp(`aria-label="${esc(UI.head.homeLink)}"`));
  assert.match(head, /창문 열래\? 말래\?/);
});

// ---------- UI5-TARGET ----------
test('UI5-TARGET 지도 사업장 버튼(이름표·묶음 목록)에 누르기 영역 클래스 map-hit — CSS 24×24px 이상', () => {
  const src = read('js/ui/map.js');
  assert.ok(/btn\.className = `map-fac map-hit/.test(src), '이름표 버튼에 map-hit');
  assert.ok(/b\.className = 'map-fac-item map-hit'/.test(src), '묶음 목록 버튼에 map-hit');
  const css = read('css/style.css');
  const rule = /\.map-hit\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(rule, /min-width:\s*24px/);
  assert.match(rule, /min-height:\s*24px/);
});

// ---------- UI5-B (여유 항목) ----------
const NG = need(mapMod, 'planLabels');
test('UI5-B2 이름표 "외 {n}곳"은 rules.json text.ui.map.labelMore', NG, () => {
  const circle = [{ type: 'circle', lat: 35.5, lng: 129.3, r_km: 0.5, origin: 'manual' }];
  const f = (id, top) => ({ id, label: id, level_pct: 10, precision: 'A', shapes: circle, top, score: { inside: false } });
  const { labels } = mapMod.mod.planLabels([f('가', true), f('나', false)], null, TEXT);
  assert.equal(labels[0].text, `${cards.mod.levelStyle(10).glyph} ${fill(UI.map.labelMore, { name: '가', n: 1 })}`);
  assert.ok(!/외 \$\{more\}곳|외 \{n\}곳'/.test(read('js/ui/map.js')) && !read('js/ui/map.js').includes('외 ${'), 'map.js에 "외 n곳" 하드코딩');
});

const NW = need(panel, 'whyItems');
test('UI5-B4 whyItems kind — 추정(바람·대기정체) / 측정값(측정소·경보)', NW, () => {
  const kinds = (vm) => panel.mod.whyItems(vm, TEXT).map((x) => x.kind);
  assert.deepEqual(kinds(demo('w4')), ['estimated', 'measured']);
  assert.deepEqual(kinds(demo('calm')), ['estimated', 'measured', 'estimated']);
  const a = demo('alert');
  assert.deepEqual(kinds({ ...a, alert: { ...a.alert, name: '초미세먼지(PM2.5) 주의보' } }), ['estimated', 'measured', 'measured']);
});
