// UI-7 — 울산 밖 지도 가리기 · 울산 지역 안내 (tasks/UI-7.md, PRD 3장 범위 밖·F-01·9.4.1·10.2.8·13장)
// UI7-TEXT: "울산 지역" 칩(머리 띠 로고 옆)·입력칸 placeholder·empty.reason·map.startHint 문구 + 금칙어 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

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

// ---------- 2단계: 지도 덮개 ----------
// 테스트 도형은 모두 가짜(위도 34·경도 128 둘레 바다 위 사각형). 실제 울산 경계 좌표는 넣지 않는다
// (약관 제19조 ⑥ — 브이월드 응답은 저장하지 않으므로 fixture도 없다, F-27 SITE-6과 같은 방식)
// 응답 모양은 docs/api-facts.md 11·11.1절: response.status·page·result.featureCollection, MultiPolygon [lng, lat], properties.ctp_kor_nm(📄)
import { load, need } from './_helpers.mjs';

const s = await load('js/core/sites.js');
const v = await load('js/api/vworld.js');
const m = await load('js/ui/map.js');
const S = s.mod || {};

const MASK = UI.map?.mask ?? {};
const BOX = { south: 33.9, west: 127.9, north: 34.2, east: 128.3 };
const OUTER = { south: 30, west: 120, north: 43, east: 136 };
const CFG = { nameIncludes: '울산', simplifyM: 50, minAreaKm2: 0.05 };

// 부호 있는 넓이(x = 경도, y = 위도). 양수 = 반시계
const signed = (ring) => ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + p.lng * q.lat - q.lng * p.lat; }, 0) / 2;
// 가짜 정사각형 조각 [lng, lat] 링(닫는 점 포함). 한 변 sideDeg, 꼭짓점 사이에 dense개 점을 더 찍어 단순화 대상이 되게
function square(lng, lat, sideDeg, dense = 0) {
  const c = [[lng, lat], [lng + sideDeg, lat], [lng + sideDeg, lat + sideDeg], [lng, lat + sideDeg]];
  const out = [];
  c.forEach((a, i) => {
    const b = c[(i + 1) % 4];
    for (let k = 0; k <= dense; k++) out.push([a[0] + ((b[0] - a[0]) * k) / (dense + 1), a[1] + ((b[1] - a[1]) * k) / (dense + 1)]);
  });
  out.push(out[0]);
  return out;
}
const feature = (name, polys) => ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: polys.map((r) => [r]) }, properties: { ctp_kor_nm: name } });
const page = (features) => ({ response: { status: 'OK', record: { total: String(features.length), current: String(features.length) }, page: { total: '1', current: '1', size: '1000' }, result: { featureCollection: { type: 'FeatureCollection', features } } } });

// ---------- UI7-VW 시도 경계 응답 검사 ----------
const NB = need(s, 'sidoBoundary');
test('UI7-VW sidoBoundary: 이름에 "울산"이 든 1건 → 조각별 링(넓이 큰 순), 단순화·작은 조각 버림', NB, () => {
  const big = square(128.0, 34.0, 0.1, 50);    // 약 10km 사각형, 변마다 점 50개(일직선) → 단순화로 4개
  const small = square(128.2, 34.0, 0.02);     // 약 2km — 남김
  const tiny = square(128.25, 34.1, 0.001);    // 약 100m — 0.01km² 미만, 버림
  const out = S.sidoBoundary([feature('울산광역시', [small, big, tiny])], CFG);
  assert.ok(!out.error, `오류 ${out.error}`);
  assert.equal(out.rings.length, 2);
  assert.ok(out.rings[0].length <= 6, `큰 조각 꼭짓점 ${out.rings[0].length}개 — 단순화 안 됨`);
  assert.ok(Math.abs(signed(out.rings[0])) > Math.abs(signed(out.rings[1])), '넓이 큰 순이 아님');
  assert.deepEqual(Object.keys(out.rings[0][0]).sort(), ['lat', 'lng']);
  assert.equal(out.stats.pieces, 3);
  assert.equal(out.stats.kept, 2);
});

test('UI7-VW sidoBoundary: 이름이 울산이 아니면·1건이 아니면·조각이 없으면 쓰지 않음(→ 상자 덮개)', NB, () => {
  const sq = square(128.0, 34.0, 0.1);
  assert.equal(S.sidoBoundary([feature('부산광역시', [sq])], CFG).error, 'name');
  assert.equal(S.sidoBoundary([{ ...feature('x', [sq]), properties: {} }], CFG).error, 'name');
  assert.equal(S.sidoBoundary([], CFG).error, 'count');
  assert.equal(S.sidoBoundary([feature('울산광역시', [sq]), feature('울산광역시', [sq])], CFG).error, 'count');
  assert.equal(S.sidoBoundary([feature('울산광역시', [square(128, 34, 0.001)])], CFG).error, 'no-rings');
  assert.equal(S.sidoBoundary([{ type: 'Feature', geometry: null, properties: { ctp_kor_nm: '울산광역시' } }], CFG).error, 'no-rings');
});

const NV = need(v, 'fetchSidoFeatures');
test('UI7-VW fetchSidoFeatures: 요청 1회(LT_C_ADSIDO_INFO, POINT(경도 위도), domain), 응답 features를 돌려줌', NV, async () => {
  const urls = [];
  const f = feature('울산광역시', [square(128.0, 34.0, 0.1)]);
  const out = await v.mod.fetchSidoFeatures({ key: 'TESTKEY', domain: 'http://127.0.0.1:5500', point: { lat: 34.05, lng: 128.05 }, timeoutMs: 8000,
    request: async (url, t) => { urls.push([url, t]); return page([f]); } });
  assert.equal(urls.length, 1);
  const u = new URL(urls[0][0]);
  assert.equal(u.searchParams.get('data'), 'LT_C_ADSIDO_INFO');
  assert.equal(u.searchParams.get('request'), 'GetFeature');
  assert.equal(u.searchParams.get('crs'), 'EPSG:4326');
  assert.equal(u.searchParams.get('geomFilter'), 'POINT(128.05 34.05)');
  assert.equal(u.searchParams.get('domain'), 'http://127.0.0.1:5500');
  assert.equal(urls[0][1], 8000);
  assert.equal(out.length, 1);
});

test('UI7-VW fetchSidoFeatures: 오류 코드·빈 응답(NOT_FOUND)·모양 이상 → 코드만(오류 문장·키 없음)', NV, async () => {
  const call = (resp) => v.mod.fetchSidoFeatures({ key: 'TESTKEY', domain: '', point: { lat: 34, lng: 128 }, timeoutMs: 10, request: async () => resp });
  await assert.rejects(call({ response: { status: 'ERROR', error: { code: 'INCORRECT_KEY', text: 'TESTKEY 비밀 문장' } } }), (e) => e.code === 'INCORRECT_KEY' && !e.message.includes('TESTKEY'));
  await assert.rejects(call({ response: { status: '??' } }), (e) => e.code === 'BAD_STATUS');
  assert.deepEqual(await call({ response: { status: 'NOT_FOUND' } }), []);
  const timeout = v.mod.fetchSidoFeatures({ key: 'K', domain: '', point: { lat: 34, lng: 128 }, timeoutMs: 10, request: async () => { const e = new Error('x'); e.code = 'TIMEOUT'; throw e; } });
  await assert.rejects(timeout, (e) => e.code === 'TIMEOUT');
});

// ---------- UI7-MASK 덮개 다각형 ----------
const NM = need(s, 'maskRings');
test('UI7-MASK maskRings: 경계가 있으면 [큰 사각형, 경계 조각들], 바깥은 시계·안쪽은 반시계(방향이 반대)', NM, () => {
  const ccw = [{ lat: 34.0, lng: 128.0 }, { lat: 34.0, lng: 128.1 }, { lat: 34.1, lng: 128.1 }, { lat: 34.1, lng: 128.0 }];
  const cw = [...ccw].reverse().map((p) => ({ lat: p.lat, lng: p.lng + 0.15 }));
  const rings = S.maskRings([ccw, cw], BOX, OUTER);
  assert.equal(rings.length, 3);
  const lats = rings[0].map((p) => p.lat), lngs = rings[0].map((p) => p.lng);
  assert.deepEqual([Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)], [OUTER.south, OUTER.north, OUTER.west, OUTER.east]);
  assert.ok(signed(rings[0]) < 0, '바깥 링이 시계 방향이 아님');
  for (const r of rings.slice(1)) assert.ok(signed(r) > 0, '안쪽 링이 반시계 방향이 아님');
  // 입력을 바꾸지 않음
  assert.ok(signed(cw) < 0);
});

test('UI7-MASK maskRings: 경계가 없으면(null·빈 배열) 안쪽 = 울산 범위 상자', NM, () => {
  for (const b of [null, undefined, []]) {
    const rings = S.maskRings(b, BOX, OUTER);
    assert.equal(rings.length, 2);
    const lats = rings[1].map((p) => p.lat), lngs = rings[1].map((p) => p.lng);
    assert.deepEqual([Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)], [BOX.south, BOX.north, BOX.west, BOX.east]);
    assert.ok(signed(rings[0]) < 0 && signed(rings[1]) > 0);
  }
});

// ---------- UI7-CLAMP 중심 되돌림 ----------
const NC = need(s, 'clampToBox');
test('UI7-CLAMP clampToBox: 안이면 그대로, 밖이면 상자 위 가장 가까운 점', NC, () => {
  const inside = { lat: 34.0, lng: 128.0 };
  assert.deepEqual(S.clampToBox(inside, BOX), inside);
  assert.deepEqual(S.clampToBox({ lat: 35, lng: 128.1 }, BOX), { lat: BOX.north, lng: 128.1 });
  assert.deepEqual(S.clampToBox({ lat: 34.1, lng: 127 }, BOX), { lat: 34.1, lng: BOX.west });
  assert.deepEqual(S.clampToBox({ lat: 30, lng: 140 }, BOX), { lat: BOX.south, lng: BOX.east });
  assert.deepEqual(S.clampToBox({ lat: BOX.north, lng: BOX.east }, BOX), { lat: BOX.north, lng: BOX.east }); // 경계 위는 안
});

// ---------- 설정·출처 ----------
test('UI7-MASK rules.json ui.map 덮개 설정(카드 1·2·3장 값)', () => {
  assert.equal(MASK.opacity, 0.92);
  assert.ok(MASK.opacity >= 0.85 && MASK.opacity <= 1);
  assert.equal(MASK.attribution, '행정 경계: 브이월드(공간정보 오픈플랫폼)');
  assert.equal(MASK.simplifyM, 50);
  assert.equal(MASK.minAreaKm2, 0.05);
  assert.equal(MASK.sidoName, '울산');
  assert.deepEqual(MASK.sidoPoint, { lat: 35.54, lng: 129.31 });
  assert.equal(UI.map.maxLevel, 10);
  assert.deepEqual(UI.map.ulsanBox, { south: 35.32, west: 128.96, north: 35.73, east: 129.58 });
  // 시도 조회 점·처음 지도 중심이 상자 안, 상자가 바깥 사각형 안
  const inBox = (p, b) => p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
  assert.ok(inBox(MASK.sidoPoint, UI.map.ulsanBox) && inBox(UI.map.initialView, UI.map.ulsanBox));
  const o = MASK.outerBox;
  assert.ok(o.south < UI.map.ulsanBox.south && o.north > UI.map.ulsanBox.north && o.west < UI.map.ulsanBox.west && o.east > UI.map.ulsanBox.east);
  assert.ok(UI.map.initialView.level <= UI.map.maxLevel, '처음 지도 레벨이 최대 축소보다 큼');
  for (const w of FORBIDDEN) assert.ok(!MASK.attribution.includes(w));
});

test('UI7-MASK attributionText: 구역·행정 경계 출처를 늘 보이는 작은 줄에 합침', need(m, 'attributionText'), () => {
  const f = m.mod.attributionText;
  assert.equal(f({ sites: false, boundary: false }, TEXT), '');
  assert.equal(f({ sites: true, boundary: false }, TEXT), TEXT.siteAttribution);
  assert.equal(f({ sites: false, boundary: true }, TEXT), MASK.attribution);
  assert.equal(f({ sites: true, boundary: true }, TEXT), `${TEXT.siteAttribution} · ${MASK.attribution}`);
});

// ---------- UI7-STORE 경계 좌표 저장 금지 ----------
test('UI7-STORE 경계를 다루는 파일에 저장 코드가 없음(브라우저 저장소·캐시·내려받기), vworld.js는 http.js·cache.js를 쓰지 않음', () => {
  const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const banned = [/\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/i, /\bcaches\s*\./, /\bnew\s+Blob\b/, /\.download\s*=/, /createObjectURL/, /\bwriteFile/];
  for (const f of ['js/api/vworld.js', 'js/core/sites.js', 'js/ui/map.js', 'js/main.js']) {
    const src = strip(read(f));
    for (const re of banned) assert.ok(!re.test(src), `${f}: ${re}`);
  }
  assert.ok(!/from\s+['"][^'"]*util\/(http|cache)\.js['"]/.test(strip(read('js/api/vworld.js'))));
  // 시도 경계는 data/에 파일로 두지 않음
  assert.ok(!/sido|boundary|ulsan[-_]?(line|border)/i.test(readdirSync(root('data/')).join(' ')), 'data/에 경계 파일');
});
