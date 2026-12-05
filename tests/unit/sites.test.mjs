// F-27 SITE-1~6 — 연속지적도 필지 → 대형 단지 구역, 앱 실행 때 메모리에서만 (PRD v0.8.4 10.2.8, 8.3 (10) Q-14)
// 대상: js/core/sites.js(구역 계산·응답 1쪽 읽기), js/core/siteShapes.js(메모리 구역 → 판정 링)
// 테스트 자료는 모두 가짜 도형이다(위도 34.0·경도 128.0 둘레 바다 위 평면 사각형). 실제 필지 좌표·pnu·지번·주소는 넣지 않는다
// (약관 제19조 ⑥ — 브이월드 응답은 저장하지 않으므로 fixture도 없다).
// 응답 모양은 docs/api-facts.md 11절(✅ 1단계): response.status·page·result.featureCollection, geometry = MultiPolygon [lng, lat],
// properties.jibun 끝 글자 = 지목 부호
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const s = await load('js/core/sites.js');
const c = await load('js/core/siteShapes.js');
const z = await load('js/core/zone.js');
const S = s.mod || {};
const C = c.mod || {};
const Z = z.mod || {};

// data/complexes.json params와 같은 모양(테스트용으로 고정 — 사람 결정 D-2·D-3, 카드 6~20점)
const CFG = { tile_km: 1.4, link_tol_m: 30, min_vertices: 6, max_vertices: 20, dp_step_m: 5 };

const O = { lat: 34.0, lng: 128.0 };
const M_PER_DEG_LAT = 111195; // geo.js 반지름 6371km 기준 1° 길이 [m]
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((O.lat * Math.PI) / 180);
// 원점에서 동쪽 x m, 북쪽 y m인 점 → [lng, lat] (GeoJSON 순서)
const P = (x, y) => [O.lng + x / M_PER_DEG_LNG, O.lat + y / M_PER_DEG_LAT];
// 가짜 필지: 왼쪽 아래 (x, y), 너비 w, 높이 h [m]. 지번은 "가짜숫자 + 지목 부호", pnu는 가짜 번호
let seq = 0;
function lot(x, y, w, h, jimok, pnu) {
  seq += 1;
  const ring = [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h), P(x, y)];
  return {
    type: 'Feature',
    geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
    properties: { pnu: pnu ?? `TEST${String(seq).padStart(6, '0')}`, jibun: `${900 + seq}${jimok}` },
  };
}
const HOME = { lat: O.lat + 50 / M_PER_DEG_LAT, lng: O.lng + 50 / M_PER_DEG_LNG }; // 첫 필지(0~100m) 한가운데
const HOME_C = { lat: O.lat, lng: O.lng };

// ---------- SITE-1 지목 거르기 ----------
test('SITE-1 지목 거르기: jibun 끝 글자 "장"(공장용지)만 남는다', need(s, 'filterFactory', 'jimokOf'), () => {
  const fs = [lot(0, 0, 10, 10, '장'), lot(0, 0, 10, 10, '도'), lot(0, 0, 10, 10, '잡'), lot(0, 0, 10, 10, '철'), lot(0, 0, 10, 10, '대')];
  fs.push({ ...lot(0, 0, 10, 10, '장'), properties: { pnu: 'TESTX', jibun: '산 12-3 장 ' } }); // 공백·산 번지
  fs.push({ ...lot(0, 0, 10, 10, '장'), properties: { pnu: 'TESTY', jibun: '77' } });        // 부호 없음
  const out = S.filterFactory(fs);
  assert.equal(out.length, 2);
  assert.ok(out.every((f) => S.jimokOf(f.properties.jibun) === '장'));
  assert.equal(S.jimokOf('12-3장'), '장'); // 가짜 지번
  assert.equal(S.jimokOf('2-1대'), '대');  // 문서 예시
  assert.equal(S.jimokOf('77'), null);
  assert.equal(S.jimokOf(undefined), null);
});

test('SITE-1 겹친 타일에서 같은 pnu는 한 번만 (메모리 안 중복 제거)', need(s, 'dedupeByPnu'), () => {
  const a = lot(0, 0, 10, 10, '장', 'TESTDUP');
  const b = lot(0, 0, 10, 10, '장', 'TESTDUP');
  const d = lot(20, 0, 10, 10, '장', 'TESTOTHER');
  assert.equal(S.dedupeByPnu([a, b, d]).length, 2);
});

// ---------- SITE-2 이어진 묶음 ----------
// 시작 필지(0~100) → 20m 틈 → 둘째(120~220) → 25m 틈 → 셋째(245~345): 이어짐
// 넷째(385~485)는 셋째와 40m 틈 → 빠짐. 멀리 떨어진 공장용지(2000m) → 빠짐. 도로(지목 '도')는 거르기에서 빠짐
function chain() {
  return [
    lot(0, 0, 100, 100, '장', 'TEST-A'),
    lot(120, 0, 100, 100, '장', 'TEST-B'),
    lot(245, 0, 100, 100, '장', 'TEST-C'),
    lot(385, 0, 100, 100, '장', 'TEST-D'),
    lot(2000, 0, 100, 100, '장', 'TEST-FAR'),
    lot(100, 0, 20, 100, '도', 'TEST-ROAD'),
  ];
}
const xMaxM = (ring) => Math.max(...ring.map((p) => (p.lng - O.lng) * M_PER_DEG_LNG));

test('SITE-2 이어진 묶음: 시작 필지에서 30m 안으로 이어진 공장용지만, 떨어진 필지는 빠짐', need(s, 'buildSite'), () => {
  const r = S.buildSite(chain(), { home: HOME, cfg: CFG, grid: 2 });
  assert.equal(r.error, undefined);
  assert.equal(r.stats.factory, 5); // 도로 1필지 빠짐
  assert.equal(r.stats.cluster, 3); // A·B·C
  // 구역 동쪽 끝 = C의 동쪽 끝(345m) — D(485m)·FAR(2100m)는 들어오지 않음
  assert.ok(Math.abs(xMaxM(r.ring) - 345) < 1, `동쪽 끝 ${xMaxM(r.ring).toFixed(1)}m`);
});

test('SITE-2 틈 계산: 변 사이 최단 거리(m)', need(s, 'parcelGapM', 'featureRings'), () => {
  const [a, b, , d] = chain();
  const ra = S.featureRings(a), rb = S.featureRings(b), rd = S.featureRings(d);
  assert.ok(Math.abs(S.parcelGapM(ra, rb) - 20) < 0.5);
  assert.ok(Math.abs(S.parcelGapM(ra, rd) - 285) < 0.5);
  assert.equal(S.parcelGapM(ra, ra), 0);
});

test('SITE-2 대표 좌표가 든 필지가 공장용지가 아니면 seed-not-found (구역 없음)', need(s, 'buildSite'), () => {
  const fs = [lot(0, 0, 100, 100, '잡', 'TEST-J'), lot(120, 0, 100, 100, '장', 'TEST-B')];
  const r = S.buildSite(fs, { home: HOME, cfg: CFG, grid: 2 });
  assert.equal(r.error, 'seed-not-found');
  assert.equal(r.ring, undefined);
});

// ---------- SITE-3 볼록 껍질·단순화 ----------
// 반지름 600m 원 둘레로 작은 필지 40개를 붙여 놓아(서로 맞닿음) 껍질 꼭짓점이 20개를 넘게 만든다
function ringOfLots() {
  const fs = [lot(-50, -50, 100, 100, '장', 'TEST-CENTER')];
  for (let k = 1; k <= 6; k++) fs.push(lot(-50 + k * 95, -50, 100, 100, '장', `TEST-BAND${k}`)); // 가운데 → 바깥 원 띠
  for (let i = 0; i < 40; i++) {
    const a = (2 * Math.PI * i) / 40;
    fs.push(lot(600 * Math.cos(a) - 60, 600 * Math.sin(a) - 60, 120, 120, '장', `TEST-R${i}`));
  }
  return fs;
}

test('SITE-3 볼록 껍질·단순화: 꼭짓점 6~20개, 원래 꼭짓점은 모두 결과 안이거나 precision_m 안', need(s, 'buildSite', 'featureRings', 'distanceToRingM'), () => {
  const fs = ringOfLots();
  const r = S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2 });
  assert.equal(r.error, undefined);
  assert.equal(r.stats.cluster, fs.length);
  assert.ok(r.stats.hullVertices > 20, `껍질 ${r.stats.hullVertices}개 — 단순화가 실제로 일어나야 함`);
  assert.ok(r.ring.length >= 6 && r.ring.length <= 20, `꼭짓점 ${r.ring.length}`);
  assert.ok(r.precisionM > 0);
  for (const f of fs) for (const ring of S.featureRings(f)) for (const p of ring) {
    const gap = S.distanceToRingM(p, r.ring); // 안이면 0
    assert.ok(gap <= r.precisionM + 1e-6, `꼭짓점이 결과 밖 ${gap.toFixed(1)}m > precision ${r.precisionM}m`);
  }
  // 결과에는 외곽·오차·집계만 — 필지 속성·pnu 목록을 들고 다니지 않음
  assert.deepEqual(Object.keys(r).sort(), ['precisionM', 'ring', 'stats']);
});

test('SITE-3 볼록 껍질: 사각형 4꼭짓점 + 안쪽 점 → 4꼭짓점', need(s, 'convexHull'), () => {
  const pts = [[0, 0], [100, 0], [100, 100], [0, 100], [50, 50], [10, 90]].map(([x, y]) => { const [lng, lat] = P(x, y); return { lat, lng }; });
  assert.equal(S.convexHull(pts).length, 4);
});

// ---------- 검토 F5 (12/4): 경계·직접 테스트 ----------
test('SITE-2 이어 붙임 경계: 틈이 tol과 같으면 포함(≤), 조금이라도 크면 빠짐 / 29.9m 이어짐·30.1m 빠짐', need(s, 'connectedParcels', 'parcelGapM', 'featureRings'), () => {
  const parcels = [lot(0, 0, 100, 100, '장'), lot(130, 0, 100, 100, '장')].map((f) => ({ rings: S.featureRings(f) }));
  const g = S.parcelGapM(parcels[0].rings, parcels[1].rings);
  assert.ok(Math.abs(g - 30) < 0.01, `틈 ${g}`);
  assert.deepEqual([...S.connectedParcels(parcels, HOME, g).members].sort(), [0, 1]); // 정확히 같으면 포함
  assert.deepEqual([...S.connectedParcels(parcels, HOME, g - 1e-6).members], [0]);
  const near = [lot(0, 0, 100, 100, '장'), lot(129.9, 0, 100, 100, '장')];
  const far = [lot(0, 0, 100, 100, '장'), lot(130.1, 0, 100, 100, '장')];
  assert.equal(S.buildSite(near, { home: HOME, cfg: CFG, grid: 2 }).stats.cluster, 2);
  assert.equal(S.buildSite(far, { home: HOME, cfg: CFG, grid: 2 }).stats.cluster, 1);
});

test('SITE-3 simplifyRing: 허용 오차 안의 꼭짓점만 빠지고, 0이면 그대로', need(s, 'simplifyRing'), () => {
  // 사각형(0~100m) 아랫변 가운데에 2m 튀어나온 점 하나
  const ring = [[0, 0], [50, -2], [100, 0], [100, 100], [0, 100]].map(([x, y]) => { const [lng, lat] = P(x, y); return { lat, lng }; });
  assert.equal(S.simplifyRing(ring, 0).length, 5);
  assert.equal(S.simplifyRing(ring, 1).length, 5);  // 2m > 1m → 남음
  assert.equal(S.simplifyRing(ring, 5).length, 4);  // 2m ≤ 5m → 빠짐
  assert.ok(!S.simplifyRing(ring, 5).includes(ring[1]));
});

test('SITE-3 꼭짓점이 3개 미만이 되는 외곽은 실패(too-few-vertices) → 그 단지는 원', need(s, 'buildSite'), () => {
  const r = S.buildSite([lot(0, 0, 100, 100, '장')], { home: HOME, cfg: { ...CFG, max_vertices: 2 }, grid: 2 });
  assert.equal(r.error, 'too-few-vertices');
  assert.equal(r.ring, undefined);
});

test('touchesEdge: 받은 범위 가장자리 tol 안에 꼭짓점이 있으면 true', need(s, 'touchesEdge', 'tileBoxes'), () => {
  const boxes = S.tileBoxes(O, 2, CFG.tile_km); // 전체 2.8km 정사각형, 가장자리는 원점에서 1400m
  const sq = (half) => [P(-half, -half), P(half, -half), P(half, half), P(-half, half)].map(([lng, lat]) => ({ lat, lng }));
  assert.equal(S.touchesEdge(sq(1000), boxes, 30), false);
  assert.equal(S.touchesEdge(sq(1380), boxes, 30), true);
});

test('maxBoundaryGapM: 같은 링 0, 동심 정사각형(반 변 500·600m)은 약 100√2m(모서리)', need(s, 'maxBoundaryGapM'), () => {
  const sq = (half) => [P(-half, -half), P(half, -half), P(half, half), P(-half, half)].map(([lng, lat]) => ({ lat, lng }));
  assert.ok(S.maxBoundaryGapM(sq(500), sq(500)) < 1e-6);
  const g = S.maxBoundaryGapM(sq(500), sq(600));
  assert.ok(Math.abs(g - 100 * Math.SQRT2) < 1, `${g}`);
});

test('SITE-3 받을 범위(D-2): 1.4km 타일 n×n — 면적 ≤ 2km², 가운데가 대표 좌표, 경도 먼저 BOX 문자열', need(s, 'tileBoxes', 'polygonAreaKm2'), () => {
  for (const n of [2, 3]) {
    const boxes = S.tileBoxes(O, n, CFG.tile_km);
    assert.equal(boxes.length, n * n);
    for (const b of boxes) {
      const ring = [{ lat: b.minLat, lng: b.minLng }, { lat: b.minLat, lng: b.maxLng }, { lat: b.maxLat, lng: b.maxLng }, { lat: b.maxLat, lng: b.minLng }];
      const a = S.polygonAreaKm2(ring);
      assert.ok(a <= 2 && a > 1.9, `면적 ${a}`);
      assert.equal(b.text, `BOX(${b.minLng},${b.minLat},${b.maxLng},${b.maxLat})`);
      assert.ok(b.minLng > 127 && b.minLat < 35); // 경도(128) 먼저, 위도(34) 다음
    }
    const minLng = Math.min(...boxes.map((b) => b.minLng)), maxLng = Math.max(...boxes.map((b) => b.maxLng));
    assert.ok(Math.abs((minLng + maxLng) / 2 - O.lng) < 1e-5);
  }
});

// ---------- 구역 객체·SITE-4·SITE-5 공통 ----------
// T27과 같은 모양: 원점(HOME_C)을 둘러싼 사각형(한 변 약 2.1km)
const SQUARE = [P(-1060, -1060), P(1060, -1060), P(1060, 1060), P(-1060, 1060)].map(([lng, lat]) => ({ lat, lng }));
const COMPLEX_A = { site_id: 'complex-test-a', label: '테스트 단지 A', members: ['가짜단지A(주)'], center: HOME_C, grid: 2 };
const circle = (lat, lng) => ({ type: 'circle', lat, lng, r_km: 1, origin: 'permit' });
const FAC = [
  { tms_name: '가짜단지A(주)', grade: 'B', shapes: [circle(34.05, 128.05)] },
  { tms_name: '가짜단지B(주)', grade: 'B', shapes: [circle(34.06, 128.06)] }, // 구역 조회 실패한 단지의 구성원
  { tms_name: '가짜일반(주)', grade: 'B', shapes: [circle(34.07, 128.07)] },
];

test('구역 객체: PRD 10.2.7 속성 이름(site_id·kind·label·members·origin·source·precision_m) + 메모리 링', need(s, 'toZone'), () => {
  const z0 = S.toZone(COMPLEX_A, { ring: SQUARE, precisionM: 15 });
  assert.deepEqual(Object.keys(z0).sort(), ['kind', 'label', 'members', 'origin', 'precision_m', 'rings', 'site_id', 'source'].sort());
  assert.equal(z0.origin, 'vworld');
  assert.equal(z0.kind, 'complex');
  assert.equal(z0.precision_m, 15);
  assert.match(z0.source, /브이월드/);
  assert.deepEqual(z0.rings, [SQUARE]);
  assert.deepEqual(z0.members, COMPLEX_A.members);
});

// siteShapes.js와 sites.js(toZone)가 둘 다 있어야 하는 테스트
const linkReady = () => { const a = need(c, 'attachSites', 'facilityRings'); return a.skip ? a : need(s, 'toZone'); };

// ---------- SITE-4 실패 → 원 유지 ----------
test('SITE-4 실패 → 원 유지: 구역을 받은 단지만 구역, 실패·seed-not-found 단지와 일반 사업장은 원 그대로', linkReady(), () => {
  const zones = [S.toZone(COMPLEX_A, { ring: SQUARE, precisionM: 15 })]; // B 단지는 실패해서 zones에 없음
  const out = C.attachSites(FAC, zones);
  assert.deepEqual(out[0].shapes.map((x) => x.type), ['site']);
  assert.equal(out[0].shapes[0].origin, 'vworld');
  assert.deepEqual(out[1], FAC[1]);
  assert.deepEqual(out[2], FAC[2]);
  assert.deepEqual(C.facilityRings(out[1]), [Z.circleRing({ lat: 34.06, lng: 128.06 }, 1)]);
  // 구역이 하나도 없으면(조회 중·전부 실패·키 없음) 입력 그대로
  assert.deepEqual(C.attachSites(FAC, []), FAC);
  assert.deepEqual(C.attachSites(FAC, null), FAC);
  // 입력을 바꾸지 않는다(순수 함수)
  assert.deepEqual(FAC[0].shapes.map((x) => x.type), ['circle']);
});

// ---------- SITE-5 판정 연결 ----------
test('SITE-5 판정 연결: 구역이 붙은 사업장은 원 대신 구역 다각형으로 scoreShapes(T27 모양 — 구역 안, VEC 0°/180° 모두 6)', linkReady(), () => {
  const out = C.attachSites(FAC, [S.toZone(COMPLEX_A, { ring: SQUARE, precisionM: 15 })]);
  const rings = C.facilityRings(out[0]);
  assert.deepEqual(rings, [SQUARE]);
  for (const vec of [0, 180]) {
    const r = Z.scoreShapes({ home: HOME_C, rings, vec, phi: 30, levelPct: 20 });
    assert.equal(r.inside, true, `VEC ${vec}`);
    assert.equal(r.total, 6, `VEC ${vec}`);
  }
});

// ---------- SITE-6 브이월드 응답 1쪽 읽기 ----------
const okPage = (current, total, n = 1) => ({ response: { status: 'OK', record: { total: String(n), current: String(n) }, page: { total: String(total), current: String(current), size: '1000' }, result: { featureCollection: { type: 'FeatureCollection', features: Array.from({ length: n }, () => lot(0, 0, 10, 10, '장')) } } } });

test('SITE-6 readPage: OK 1쪽 → features, 다음 쪽 없음', need(s, 'readPage'), () => {
  const r = S.readPage(okPage(1, 1, 3));
  assert.equal(r.status, 'OK');
  assert.equal(r.features.length, 3);
  assert.equal(r.hasNext, false);
});

test('SITE-6 readPage: page.total > 1 이면 다음 쪽 있음, 마지막 쪽은 없음', need(s, 'readPage'), () => {
  assert.equal(S.readPage(okPage(1, 3)).hasNext, true);
  assert.equal(S.readPage(okPage(3, 3)).hasNext, false);
});

test('SITE-6 readPage: NOT_FOUND → 0건, 다음 쪽 없음', need(s, 'readPage'), () => {
  const r = S.readPage({ response: { status: 'NOT_FOUND' } });
  assert.deepEqual(r.features, []);
  assert.equal(r.hasNext, false);
});

test('SITE-6 readPage: ERROR → error.code만 담아 던짐(text·키 없음)', need(s, 'readPage'), () => {
  const j = { response: { status: 'ERROR', error: { level: '2', code: 'INCORRECT_KEY', text: '인증키 정보가 올바르지 않습니다. key=FAKEKEY123' } } };
  assert.throws(() => S.readPage(j), (e) => e.code === 'INCORRECT_KEY' && e.message.includes('INCORRECT_KEY') && !e.message.includes('FAKEKEY123') && !e.message.includes('올바르지'));
  // 코드 자리에 이상한 값이 오면 그 값도 싣지 않는다
  assert.throws(() => S.readPage({ response: { status: 'ERROR', error: { code: 'key=FAKEKEY123' } } }), (e) => e.code === 'UNKNOWN' && !e.message.includes('FAKEKEY123'));
});

test('SITE-6 readPage: 알 수 없는 status·OK인데 page 없음·features 없음 → 오류로 멈춤', need(s, 'readPage'), () => {
  assert.throws(() => S.readPage({ response: { status: 'WAIT' } }), (e) => e.code === 'BAD_STATUS');
  assert.throws(() => S.readPage({}), (e) => e.code === 'BAD_STATUS');
  assert.throws(() => S.readPage(null), (e) => e.code === 'BAD_STATUS');
  const noPage = okPage(1, 1); delete noPage.response.page;
  assert.throws(() => S.readPage(noPage), (e) => e.code === 'NO_PAGE');
  const badPage = okPage(1, 1); badPage.response.page.total = 'x';
  assert.throws(() => S.readPage(badPage), (e) => e.code === 'NO_PAGE');
  const noFeat = okPage(1, 1); delete noFeat.response.result;
  assert.throws(() => S.readPage(noFeat), (e) => e.code === 'NO_FEATURES');
});

// ---------- SITE-7 안전장치 (사람 결정 12/4 — compare 결과 30m 이어 붙임이 산단 전체를 묶음) ----------
// ① 묶음 외곽이 받은 범위(대표 좌표 둘레 grid×grid 타일) 가장자리에서 link_tol_m 안이면 그 단지 실패(edge) → 원
//    (범위 밖에 이어진 필지가 더 있을 수 있어 구역이 잘린 것)
// ② complexes.json 단지별 max_area_km2를 넘으면 실패(area) → 원. null이면 검사하지 않음
// 실패해도 stats에 묶음 수·면적·가장자리·꼭짓점을 남긴다(compare 표용)
// grid 2 → 받은 범위는 원점 ±1400m
const edgeChain = () => [lot(-50, -50, 100, 100, '장', 'TEST-E0'), lot(60, -50, 1400, 100, '장', 'TEST-E1')]; // 1460m까지 → 가장자리 넘음

test('SITE-7 ① 묶음이 받은 범위 가장자리에 닿으면 edge 실패(구역 없음), stats.edge = true', need(s, 'buildSite'), () => {
  const r = S.buildSite(edgeChain(), { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: null });
  assert.equal(r.error, 'edge');
  assert.equal(r.ring, undefined);
  assert.equal(r.stats.edge, true);
  assert.equal(r.stats.cluster, 2);
  assert.ok(r.stats.areaKm2 > 0);
});

test('SITE-7 ① 가장자리에서 link_tol_m보다 멀면 통과, stats.edge = false', need(s, 'buildSite'), () => {
  const fs = [lot(-50, -50, 100, 100, '장'), lot(60, -50, 1300, 100, '장')]; // 1360m까지 → 가장자리와 40m(> 30m)
  const r = S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: null });
  assert.equal(r.error, undefined);
  assert.equal(r.stats.edge, false);
  // 이어 붙임 거리를 50m로 늘리면 같은 묶음이 가장자리 판정(거리 기준 = link_tol_m)
  const r50 = S.buildSite(fs, { home: HOME_C, cfg: { ...CFG, link_tol_m: 50 }, grid: 2, maxAreaKm2: null });
  assert.equal(r50.error, 'edge');
});

test('SITE-7 ② max_area_km2를 넘으면 area 실패, 같거나 작으면 통과, null이면 검사 안 함', need(s, 'buildSite'), () => {
  const fs = ringOfLots(); // 지름 약 1.3km 원 둘레 → 면적 약 1.3km²
  const base = S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: null });
  assert.equal(base.error, undefined);
  const a = base.stats.areaKm2;
  assert.ok(a > 1 && a < 1.6, `면적 ${a}`);
  assert.equal(S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: 1.0 }).error, 'area');
  assert.equal(S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: a }).error, undefined); // 같으면 통과(≤)
  assert.equal(S.buildSite(fs, { home: HOME_C, cfg: CFG, grid: 2 }).error, undefined);               // 없으면 검사 안 함
});

test('SITE-7 순서: seed-not-found가 먼저, 가장자리가 면적보다 먼저', need(s, 'buildSite'), () => {
  const notSeed = [lot(-50, -50, 100, 100, '잡'), lot(60, -50, 1400, 100, '장')];
  assert.equal(S.buildSite(notSeed, { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: 0.001 }).error, 'seed-not-found');
  assert.equal(S.buildSite(edgeChain(), { home: HOME_C, cfg: CFG, grid: 2, maxAreaKm2: 0.001 }).error, 'edge');
});

test('SITE-7 grid가 1 이상 정수가 아니면 오류(받은 범위를 모르면 가장자리 검사를 할 수 없음)', need(s, 'buildSite'), () => {
  assert.throws(() => S.buildSite(edgeChain(), { home: HOME_C, cfg: CFG }), TypeError);
  assert.throws(() => S.buildSite(edgeChain(), { home: HOME_C, cfg: CFG, grid: 0 }), TypeError);
});

// ---------- 재확인 참고 4 (사람 결정 12/4): 일직선(면적 0) 필지 실제 경우 ----------
// 일직선 필지는 껍질이 2점이지만, 집(대표 좌표)이 면적 0 도형 "안"일 수 없어 too-few-vertices보다 먼저 seed-not-found로 실패한다(→ 원).
// 정상 필지에 붙은 일직선 필지는 구역을 망가뜨리지 않는다. too-few-vertices는 cfg max_vertices < 3 같은 경우의 안전망으로 남는다
const lineLot = (x0, x1, y) => ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[P(x0, y), P(x1, y), P((x0 + x1) / 2, y), P(x0, y)]]] }, properties: { pnu: `TEST-LINE-${x0}`, jibun: '999장' } });

test('재확인 4 일직선 필지: 껍질 2점, 대표 좌표가 그 선 위면 seed-not-found(구역 없음 → 원)', need(s, 'buildSite', 'convexHull', 'featureRings'), () => {
  const f = lineLot(0, 100, 0);
  assert.equal(S.convexHull(S.featureRings(f)[0]).length, 2);
  const onLine = { lat: O.lat, lng: O.lng + 50 / M_PER_DEG_LNG };
  const r = S.buildSite([f], { home: onLine, cfg: CFG, grid: 2 });
  assert.equal(r.error, 'seed-not-found');
  assert.equal(r.ring, undefined);
});

test('재확인 4 정상 필지에 맞닿은 일직선 필지는 묶여도 구역이 다각형(≥ 3점)으로 남음', need(s, 'buildSite'), () => {
  const fs = [lot(0, 0, 100, 100, '장', 'TEST-N'), lineLot(100, 300, 50)];
  const r = S.buildSite(fs, { home: HOME, cfg: CFG, grid: 2 });
  assert.equal(r.error, undefined);
  assert.equal(r.stats.cluster, 2);
  assert.ok(r.ring.length >= 3);
});
