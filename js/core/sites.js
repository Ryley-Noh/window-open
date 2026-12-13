// js/core/sites.js — 연속지적도 필지 → 대형 단지 구역 (순수 함수, PRD v0.8.4 10.2.8 · F-27 방식 D)
// 앱 실행 때 js/api/vworld.js가 받은 필지(메모리)를 여기서 구역으로 만든다. 결과도 메모리에만 둔다(약관 제19조 ⑥ — 저장 금지).
// 입력 모양은 docs/api-facts.md 11절(✅ 2026-12-04): response.status·page·result.featureCollection,
//   geometry = MultiPolygon, 좌표 [경도, 위도] EPSG:4326 · properties.jibun 끝 글자 = 지목 부호(예 가짜 지번 "12-3장" = 공장용지)
// 판정 규칙은 다루지 않는다(판정은 zone.js scoreShapes가 구역 다각형을 그대로 받는다).
// 숫자(타일 크기·이어 붙임 거리·꼭짓점 수·단순화 간격)는 data/complexes.json params를 cfg 인자로 받는다(core 규칙).
import { pointInPolygon, EARTH_RADIUS_KM } from './geo.js';

// PRD 10.2.8 지목은 jibun 끝 글자 "장"(공장용지)만 — 잡·도·철 등 제외(사람 결정 12/4)
export const FACTORY_JIMOK = '장';
const SOURCE = '브이월드(공간정보 오픈플랫폼) 연속지적도 LP_PA_CBND_BUBUN';

// geo.js 지구 반지름으로 1° 길이 [m] — 수 km 안 평면 근사(가정)
const M_PER_DEG = (EARTH_RADIUS_KM * 1000 * Math.PI) / 180;

// 기준점 둘레 평면 좌표 [m] (x = 동쪽, y = 북쪽)
function projector(ref) {
  const kx = M_PER_DEG * Math.cos((ref.lat * Math.PI) / 180);
  return {
    to: (p) => ({ x: (p.lng - ref.lng) * kx, y: (p.lat - ref.lat) * M_PER_DEG }),
    from: (q) => ({ lat: ref.lat + q.y / M_PER_DEG, lng: ref.lng + q.x / kx }),
  };
}

function needNum(cfg, key) {
  const v = cfg?.[key];
  if (!(typeof v === 'number' && Number.isFinite(v) && v > 0)) throw new TypeError(`sites: cfg.${key}가 양수가 아님`);
  return v;
}

// ---------- 지목·중복 ----------

// PRD 10.2.8 jibun 끝 글자(숫자가 아닌 글자 1개) = 지목 부호. 없으면 null. 예 "12-3장" → "장", "2-1대" → "대"
// 부호 근거: 공간정보관리법 시행규칙 제64조(공장용지·주차장·하천·유원지는 둘째 글자 "장·차·천·원") + 1단계 실제 응답
export function jimokOf(jibun) {
  if (jibun == null) return null;
  const m = String(jibun).trim().match(/([^\d\s-])$/u);
  return m ? m[1] : null;
}

// PRD 10.2.8 공장용지 필지만
export function filterFactory(features) {
  return features.filter((f) => jimokOf(f?.properties?.jibun) === FACTORY_JIMOK);
}

// PRD 10.2.8 겹친 타일에서 같은 필지가 두 번 오면 pnu로 한 번만 남긴다(메모리 안에서만). pnu 없는 것은 그대로
export function dedupeByPnu(features) {
  const seen = new Set();
  return features.filter((f) => {
    const id = f?.properties?.pnu;
    if (id == null) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

// ---------- 도형 ----------

// PRD 10.2.8 Feature → 바깥 링 목록 [{lat,lng}] (구멍은 버림 — 외곽만 필요). 닫는 점은 뺀다
export function featureRings(feature) {
  const g = feature?.geometry;
  const polys = g?.type === 'MultiPolygon' ? g.coordinates : g?.type === 'Polygon' ? [g.coordinates] : [];
  return (Array.isArray(polys) ? polys : []).map((poly) => {
    const ring = (poly?.[0] ?? []).filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])).map(([lng, lat]) => ({ lat, lng }));
    const a = ring[0], b = ring[ring.length - 1];
    if (ring.length > 1 && a.lat === b.lat && a.lng === b.lng) ring.pop();
    return ring;
  }).filter((r) => r.length >= 3);
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function pointSegDist(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const len2 = ab.x * ab.x + ab.y * ab.y;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y) / len2));
  return Math.hypot(p.x - (a.x + t * ab.x), p.y - (a.y + t * ab.y));
}

function segsCross(a, b, c, d) {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 !== 0 && d2 !== 0 && d3 !== 0 && d4 !== 0;
}

function segSegDist(a, b, c, d) {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(pointSegDist(a, c, d), pointSegDist(b, c, d), pointSegDist(c, a, b), pointSegDist(d, a, b));
}

const edges = (ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);

// PRD 10.2.8 D-3 두 필지(링 목록) 사이 최단 거리 [m]. 겹치거나 맞닿으면 0
export function parcelGapM(ringsA, ringsB) {
  const ref = ringsA[0]?.[0] ?? ringsB[0]?.[0];
  if (!ref) return Infinity;
  const pr = projector(ref);
  if (ringsA.some((ra) => ringsB.some((rb) => ra.some((p) => pointInPolygon(p, rb)) || rb.some((p) => pointInPolygon(p, ra))))) return 0;
  let min = Infinity;
  for (const ra of ringsA) {
    const ea = edges(ra.map(pr.to));
    for (const rb of ringsB) {
      const eb = edges(rb.map(pr.to));
      for (const [a, b] of ea) for (const [c, d] of eb) min = Math.min(min, segSegDist(a, b, c, d));
    }
  }
  return min;
}

// 점에서 링 경계까지 최단 거리 [m] (비교 표·단순화 검사용)
export function boundaryDistanceM(p, ring) {
  const pr = projector(p);
  const q = pr.to(p);
  let min = Infinity;
  for (const [a, b] of edges(ring.map(pr.to))) min = Math.min(min, pointSegDist(q, a, b));
  return min;
}

// 점에서 다각형까지 거리 [m] — 안이면 0
export function distanceToRingM(p, ring) {
  return pointInPolygon(p, ring) ? 0 : boundaryDistanceM(p, ring);
}

// ---------- 묶음 ----------

function bboxM(rings, pr) {
  const pts = rings.flat().map(pr.to);
  return { x0: Math.min(...pts.map((q) => q.x)), x1: Math.max(...pts.map((q) => q.x)), y0: Math.min(...pts.map((q) => q.y)), y1: Math.max(...pts.map((q) => q.y)) };
}
const bboxGap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));

// PRD 10.2.8 D-3 대표 좌표가 든 필지에서 시작해 tolM 안으로 이어진 필지 묶음(BFS). parcels = [{ rings }]
// 반환 { seed: 시작 필지 번호(없으면 -1), members: 번호 목록 }
export function connectedParcels(parcels, home, tolM) {
  const seed = parcels.findIndex((p) => p.rings.some((r) => pointInPolygon(home, r)));
  if (seed < 0) return { seed: -1, members: [] };
  const pr = projector(home);
  const boxes = parcels.map((p) => bboxM(p.rings, pr));
  const inSet = new Set([seed]);
  const queue = [seed];
  while (queue.length) {
    const i = queue.shift();
    for (let j = 0; j < parcels.length; j++) {
      if (inSet.has(j) || bboxGap(boxes[i], boxes[j]) > tolM) continue;
      if (parcelGapM(parcels[i].rings, parcels[j].rings) <= tolM) { inSet.add(j); queue.push(j); }
    }
  }
  return { seed, members: [...inSet].sort((a, b) => a - b) };
}

// ---------- 껍질·단순화 ----------

// PRD 10.2.8 볼록 껍질(모노톤 체인). 점 [{lat,lng}] → 반시계 방향 링(닫는 점 없음, 일직선 위 점 제외)
export function convexHull(points) {
  if (points.length < 3) return points.slice();
  const pr = projector(points[0]);
  const q = points.map((p) => ({ ...pr.to(p), p })).sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (arr) => {
    const h = [];
    for (const v of arr) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop();
      h.push(v);
    }
    h.pop();
    return h;
  };
  return [...half(q), ...half(q.slice().reverse())].map((v) => v.p);
}

// PRD 10.2.8 닫힌 링 Douglas–Peucker. 0번과 가장 먼 꼭짓점에서 둘로 나눠 각각 단순화
export function simplifyRing(ring, tolM) {
  if (ring.length <= 3 || tolM <= 0) return ring.slice();
  const pr = projector(ring[0]);
  const q = ring.map(pr.to);
  let far = 1, farD = -1;
  q.forEach((v, i) => { const d = Math.hypot(v.x - q[0].x, v.y - q[0].y); if (d > farD) { farD = d; far = i; } });
  const keep = new Set([0, far]);
  const dp = (i0, i1) => { // i0 → i1 (링을 따라, i1은 i0보다 뒤 — 끝은 n으로 0을 뜻함)
    let maxD = -1, idx = -1;
    for (let k = i0 + 1; k < i1; k++) {
      const d = pointSegDist(q[k % q.length], q[i0 % q.length], q[i1 % q.length]);
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (idx >= 0 && maxD > tolM) { keep.add(idx % q.length); dp(i0, idx); dp(idx, i1); }
  };
  dp(0, far);
  dp(far, q.length);
  return [...keep].sort((a, b) => a - b).map((i) => ring[i]);
}

// PRD 10.2.8 꼭짓점이 maxVertices개 이하가 되는 가장 작은 허용 오차(dpStepM 단위)로 단순화. 껍질이 이미 그 이하면 0m
// 반복은 꼭짓점이 3개까지 줄면 끝나므로(허용 오차가 링 크기를 넘으면 0·far만 남음) 무한 반복하지 않는다
export function simplifyToRange(ring, { minVertices, maxVertices, dpStepM }) {
  let tol = 0;
  let out = ring.slice();
  while (out.length > maxVertices) { tol += dpStepM; out = simplifyRing(ring, tol); }
  return { ring: out, precisionM: tol, warn: out.length < minVertices ? `꼭짓점 ${out.length}개(< ${minVertices}) — 껍질이 단순함` : null };
}

// ---------- 단지 하나 ----------

// PRD 10.2.8 필지 Feature 목록(메모리) → 단지 외곽 { ring, precisionM, stats }. 실패하면 { error, stats }
// error: 'seed-not-found' | 'too-few-vertices' | 'edge' | 'area' — 실패한 단지는 원(r 1km)으로 판정한다
// cfg = data/complexes.json params { tile_km, link_tol_m, min_vertices, max_vertices, dp_step_m }
// grid = 그 단지의 받은 범위(home 둘레 grid×grid 타일, js/api/vworld.js와 같은 tileBoxes), maxAreaKm2 = 단지별 max_area_km2(null이면 검사 안 함)
// SITE-7 안전장치(사람 결정 12/4 — 30m 이어 붙임이 도로 건너 이웃 공장까지 묶어 산단 전체가 된 compare 결과):
//   ① 묶음 외곽(볼록 껍질)이 받은 범위 가장자리에서 link_tol_m 안이면 'edge' — 범위 밖에 이어진 필지가 더 있을 수 있음
//      BOX는 걸친 필지를 통째로 반환(docs/api-facts.md 11절 ✅, 12/5 — 상자 밖 꼭짓점이 오고 30m 구역이 받은 범위보다 넓었음)라서 범위를 넘는 묶음은 여기서 걸린다
//   ② 단순화한 구역 면적이 maxAreaKm2를 넘으면 'area' (같으면 통과)
// 결과에는 외곽·오차·집계만 싣는다(필지 속성·pnu 목록은 들고 다니지 않음). 실패해도 stats에 묶음 수·면적·가장자리·꼭짓점을 남긴다
export function buildSite(features, { home, cfg, grid, maxAreaKm2 = null }) {
  const tolM = needNum(cfg, 'link_tol_m');
  const tileKm = needNum(cfg, 'tile_km');
  const range = { minVertices: needNum(cfg, 'min_vertices'), maxVertices: needNum(cfg, 'max_vertices'), dpStepM: needNum(cfg, 'dp_step_m') };
  if (!(Number.isInteger(grid) && grid >= 1)) throw new TypeError('sites: grid는 1 이상 정수(받은 범위)');
  if (maxAreaKm2 != null && !(typeof maxAreaKm2 === 'number' && maxAreaKm2 > 0)) throw new TypeError('sites: maxAreaKm2는 양수 또는 null');
  const deduped = dedupeByPnu(features);
  const parcels = filterFactory(deduped).map((f) => ({ rings: featureRings(f) })).filter((p) => p.rings.length);
  const base = { input: features.length, deduped: deduped.length, factory: parcels.length };
  const { seed, members } = connectedParcels(parcels, home, tolM);
  if (seed < 0) return { error: 'seed-not-found', stats: base };
  const hull = convexHull(members.flatMap((i) => parcels[i].rings.flat()));
  const s = simplifyToRange(hull, range);
  const edge = hull.length >= 1 && touchesEdge(hull, tileBoxes(home, grid, tileKm), tolM);
  const areaKm2 = s.ring.length >= 3 ? polygonAreaKm2(s.ring) : 0;
  const stats = { ...base, cluster: members.length, hullVertices: hull.length, vertices: s.ring.length, areaKm2, edge, warn: s.warn };
  // 다각형이 못 되는 외곽(꼭짓점 3개 미만 — 일직선 필지 등)은 실패로 센다 → 그 단지는 원(사람 결정 12/4)
  if (s.ring.length < 3) return { error: 'too-few-vertices', stats };
  if (edge) return { error: 'edge', stats };
  if (maxAreaKm2 != null && areaKm2 > maxAreaKm2) return { error: 'area', stats };
  return { ring: s.ring, precisionM: s.precisionM, stats };
}

// PRD 10.2.7 속성 이름 그대로의 메모리 구역 객체(저장하지 않음). complex = data/complexes.json 항목
export function toZone(complex, built) {
  return {
    site_id: complex.site_id,
    kind: 'complex',
    label: complex.label,
    members: [...complex.members],
    origin: 'vworld',
    source: SOURCE,
    precision_m: built.precisionM,
    rings: [built.ring],
  };
}

// ---------- 응답 1쪽 읽기 ----------

const KNOWN_STATUS = new Set(['OK', 'NOT_FOUND', 'ERROR']);
const CODE_RE = /^[A-Z_]{1,40}$/;
const isNumStr = (v) => v != null && v !== '' && Number.isFinite(Number(v));

function pageError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// PRD 10.2.8 브이월드 GetFeature 응답(JSONP로 받은 객체) 1쪽 → { status, record, page, features, hasNext }
// docs/api-facts.md 11절 ✅: response.status(OK/NOT_FOUND/ERROR), page(total, current, size), result.featureCollection.features
// ERROR는 error.code만 담아 던진다(error.text는 싣지 않음, 코드 모양이 아니면 UNKNOWN).
// 알 수 없는 status, OK인데 page·features가 없거나 숫자가 아니면 오류로 멈춘다. 오류 객체의 code: 브이월드 코드 | BAD_STATUS | NO_PAGE | NO_FEATURES
export function readPage(j) {
  const r = j?.response ?? {};
  const status = r.status;
  if (!KNOWN_STATUS.has(status)) throw pageError('BAD_STATUS', '브이월드 응답 상태를 알 수 없음');
  if (status === 'ERROR') {
    const raw = String(r.error?.code ?? '');
    const code = CODE_RE.test(raw) ? raw : 'UNKNOWN';
    throw pageError(code, `브이월드 오류 ${code}`);
  }
  if (status === 'NOT_FOUND') return { status, record: r.record ?? null, page: r.page ?? null, features: [], hasNext: false };
  const page = r.page;
  if (!page || !isNumStr(page.current) || !isNumStr(page.total)) throw pageError('NO_PAGE', '브이월드 응답에 page(current·total)가 없음');
  const features = r.result?.featureCollection?.features;
  if (!Array.isArray(features)) throw pageError('NO_FEATURES', '브이월드 응답에 result.featureCollection.features가 없음');
  return { status, record: r.record ?? null, page, features, hasNext: Number(page.current) < Number(page.total) };
}

// ---------- 받을 범위 ----------

// PRD 10.2.8 D-2 대표 좌표 둘레 n×n 타일(한 변 sideKm). 문서상 BOX 면적 ≤ 2km² (1.4km → 1.96km²)
// 반환 [{ minLng, minLat, maxLng, maxLat, text: 'BOX(minLng,minLat,maxLng,maxLat)' }] — 1단계 확인: 경도 먼저
export function tileBoxes(center, n, sideKm) {
  const pr = projector(center);
  const side = sideKm * 1000;
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x0 = (i - n / 2) * side, y0 = (j - n / 2) * side;
      const sw = pr.from({ x: x0, y: y0 }), ne = pr.from({ x: x0 + side, y: y0 + side });
      const b = { minLng: r6(sw.lng), minLat: r6(sw.lat), maxLng: r6(ne.lng), maxLat: r6(ne.lat) };
      b.text = `BOX(${b.minLng},${b.minLat},${b.maxLng},${b.maxLat})`;
      out.push(b);
    }
  }
  return out;
}

// 구역 꼭짓점이 받은 범위(타일 전체) 가장자리에서 tolM 안에 있으면 true — 범위를 넓혀야 할 수 있다는 신호(비교 도구용)
export function touchesEdge(ring, boxes, tolM) {
  const minLng = Math.min(...boxes.map((b) => b.minLng)), maxLng = Math.max(...boxes.map((b) => b.maxLng));
  const minLat = Math.min(...boxes.map((b) => b.minLat)), maxLat = Math.max(...boxes.map((b) => b.maxLat));
  const pr = projector({ lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 });
  const lo = pr.to({ lat: minLat, lng: minLng }), hi = pr.to({ lat: maxLat, lng: maxLng });
  return ring.some((p) => { const q = pr.to(p); return Math.min(q.x - lo.x, hi.x - q.x, q.y - lo.y, hi.y - q.y) <= tolM; });
}

// ---------- 비교 (tools/compare-sites.html — 숫자만 출력) ----------

// 다각형 면적 [km²] (평면 근사)
export function polygonAreaKm2(ring) {
  const pr = projector(ring[0]);
  const q = ring.map(pr.to);
  let a = 0;
  for (let i = 0; i < q.length; i++) { const j = (i + 1) % q.length; a += q[i].x * q[j].y - q[j].x * q[i].y; }
  return Math.abs(a) / 2 / 1e6;
}

// 경계 사이 최대 거리 [m] (양방향 하우스도르프, 경계를 stepM 간격으로 나눠 잰다 — (가정) 측정 간격 10m)
export function maxBoundaryGapM(ringA, ringB, stepM = 10) {
  const dense = (ring) => {
    const pr = projector(ring[0]);
    const out = [];
    for (const [a, b] of edges(ring)) {
      const qa = pr.to(a), qb = pr.to(b);
      const n = Math.max(1, Math.ceil(Math.hypot(qb.x - qa.x, qb.y - qa.y) / stepM));
      for (let k = 0; k < n; k++) out.push(pr.from({ x: qa.x + ((qb.x - qa.x) * k) / n, y: qa.y + ((qb.y - qa.y) * k) / n }));
    }
    return out;
  };
  const one = (from, to) => Math.max(...dense(from).map((p) => boundaryDistanceM(p, to)));
  return Math.max(one(ringA, ringB), one(ringB, ringA));
}

// ---------- UI-7 울산 밖 지도 덮개 (그림만 — 판정 입력 아님) ----------
// 시도 경계(브이월드 LT_C_ADSIDO_INFO, docs/api-facts.md 11.1절)도 연속지적도와 같이 앱 실행 때 받아 메모리에서만 쓴다(약관 제19조 ⑥).

// 부호 있는 넓이(x = 경도, y = 위도 그대로 — 방향 판단용). 양수 = 반시계
function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p.lng * q.lat - q.lng * p.lat; }
  return a / 2;
}
const withSign = (ring, positive) => ((signedArea(ring) > 0) === positive ? ring.slice() : ring.slice().reverse());

// 상자 { south, west, north, east } → 반시계 링(남서 → 남동 → 북동 → 북서)
const boxRing = (b) => [{ lat: b.south, lng: b.west }, { lat: b.south, lng: b.east }, { lat: b.north, lng: b.east }, { lat: b.north, lng: b.west }];

// UI-7 2절 시도 경계 응답(features) 검사 → { rings: [[{lat,lng}]] 넓이 큰 순, stats } | { error, stats }
// 응답이 1건이 아니면 'count', 이름(properties.ctp_kor_nm, 📄)에 cfg.nameIncludes가 없으면 'name'(사람 결정 12/11 — 포함 검사),
// 조각마다 바깥 링을 cfg.simplifyM [m]로 단순화(Douglas–Peucker, simplifyRing)한 뒤 cfg.minAreaKm2 미만은 버림(사람 결정 12/11),
// 남은 조각이 없으면 'no-rings'. 실패하면 화면은 울산 범위 상자 덮개(UI-7 2.1). stats에는 개수만(좌표 없음)
export function sidoBoundary(features, cfg) {
  const name = cfg?.nameIncludes;
  if (typeof name !== 'string' || !name) throw new TypeError('sites: cfg.nameIncludes가 없음');
  const simplifyM = needNum(cfg, 'simplifyM');
  const minAreaKm2 = needNum(cfg, 'minAreaKm2');
  const list = Array.isArray(features) ? features : [];
  if (list.length !== 1) return { error: 'count', stats: { features: list.length } };
  const nm = list[0]?.properties?.ctp_kor_nm;
  if (typeof nm !== 'string' || !nm.includes(name)) return { error: 'name', stats: { features: 1 } };
  const pieces = featureRings(list[0]);
  let vertices = 0;
  for (const r of pieces) vertices += r.length;
  const kept = pieces.map((r) => simplifyRing(r, simplifyM))
    .filter((r) => r.length >= 3)
    .map((r) => ({ r, a: polygonAreaKm2(r) }))
    .filter((x) => x.a >= minAreaKm2)
    .sort((x, y) => y.a - x.a)
    .map((x) => x.r);
  const stats = { features: 1, pieces: pieces.length, kept: kept.length, vertices, keptVertices: kept.reduce((a, r) => a + r.length, 0) };
  if (!kept.length) return { error: 'no-rings', stats };
  return { rings: kept, stats };
}

// UI-7 2절 구멍 뚫린 덮개 다각형의 링 목록 [바깥, ...구멍]. 바깥 = outerBox(한반도를 덮는 큰 사각형, 시계 방향),
// 구멍 = 울산 경계 조각들(없으면 울산 범위 상자 box — 2.1). 구멍은 반시계로 맞춰 바깥과 방향이 반대(카카오 Polygon 구멍). 입력은 바꾸지 않음
export function maskRings(boundaryRings, box, outerBox) {
  const holes = Array.isArray(boundaryRings) && boundaryRings.length ? boundaryRings : [boxRing(box)];
  return [withSign(boxRing(outerBox), false), ...holes.map((r) => withSign(r, true))];
}

const pointInRing = (p, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (((a.lat > p.lat) !== (b.lat > p.lat)) && p.lng < (b.lng - a.lng) * (p.lat - a.lat) / (b.lat - a.lat) + a.lng) hit = !hit;
  }
  return hit;
};

const cross2 = (a, b) => a.lng * b.lat - a.lat * b.lng;

function segmentCrossing(a, b, c, d) {
  const r = { lng: b.lng - a.lng, lat: b.lat - a.lat };
  const s = { lng: d.lng - c.lng, lat: d.lat - c.lat };
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const q = { lng: c.lng - a.lng, lat: c.lat - a.lat };
  const t = cross2(q, s) / den;
  const u = cross2(q, r) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { point: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }, t, u };
}

function insertCrossings(ring, crossings, ringKey) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    out.push({ p: ring[i], id: null });
    crossings.filter((x) => x[ringKey] === i).sort((a, b) => a[`${ringKey}T`] - b[`${ringKey}T`])
      .forEach((x) => out.push({ p: x.point, id: x.id }));
  }
  return out;
}

function pathBetween(entries, from, to) {
  const out = [entries[from]];
  for (let i = (from + 1) % entries.length; i !== (to + 1) % entries.length; i = (i + 1) % entries.length) out.push(entries[i]);
  return out;
}

function midpointInside(path, ring) {
  let score = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i].p, b = path[i + 1].p;
    if (pointInRing({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }, ring)) score++;
  }
  return score;
}

// UI-9 2절 울산 경계와 앞바다를 단순 이어 붙이기 — 실패하면 기존 경계만 반환(판정 입력 아님)
export function withSea(boundaryRings, seaRing) {
  const original = Array.isArray(boundaryRings) ? boundaryRings.map((r) => r.slice()) : [];
  if (!original.length || !Array.isArray(seaRing) || seaRing.length < 3) return { rings: original, failure: 'crossings=0' };
  const largest = original.reduce((best, r, i) => Math.abs(signedArea(r)) > Math.abs(signedArea(original[best])) ? i : best, 0);
  const city = original[largest];
  const crossings = [];
  for (let i = 0; i < city.length; i++) {
    const a = city[i], b = city[(i + 1) % city.length];
    for (let j = 0; j < seaRing.length; j++) {
      const c = seaRing[j], d = seaRing[(j + 1) % seaRing.length];
      const hit = segmentCrossing(a, b, c, d);
      if (hit && !crossings.some((x) => Math.hypot(x.point.lat - hit.point.lat, x.point.lng - hit.point.lng) < 1e-9)) {
        crossings.push({ ...hit, cityEdge: i, cityEdgeT: hit.t, seaEdge: j, seaEdgeT: hit.u, id: crossings.length });
      }
    }
  }
  if (crossings.length !== 2) return { rings: original, failure: `crossings=${crossings.length}` };
  const [a, b] = crossings;
  const cityEntries = insertCrossings(city, crossings, 'cityEdge');
  const seaEntries = insertCrossings(seaRing, crossings, 'seaEdge');
  const cityA = cityEntries.findIndex((x) => x.id === a.id), cityB = cityEntries.findIndex((x) => x.id === b.id);
  const seaA = seaEntries.findIndex((x) => x.id === a.id), seaB = seaEntries.findIndex((x) => x.id === b.id);
  if ([cityA, cityB, seaA, seaB].some((i) => i < 0)) return { rings: original, failure: 'crossings=2' };
  const cityAB = pathBetween(cityEntries, cityA, cityB);
  const cityBA = pathBetween(cityEntries, cityB, cityA);
  // UI-9 2-보완 (2): keep = 앞바다 밖으로 남길 울산 경계(시작 → 끝), add = keep의 끝에서 시작해 시작으로 돌아오는 바다 쪽 경로
  const keep = midpointInside(cityAB, seaRing) >= midpointInside(cityBA, seaRing) ? cityBA : cityAB;
  const sStart = keep[0].id === a.id ? seaA : seaB;
  const sEnd = keep[keep.length - 1].id === a.id ? seaA : seaB;
  const fwd = pathBetween(seaEntries, sEnd, sStart); // 끝 → 시작 (바다 고리 순서)
  const back = pathBetween(seaEntries, sStart, sEnd).reverse(); // 끝 → 시작 (거꾸로)
  const add = midpointInside(fwd, city) <= midpointInside(back, city) ? fwd : back;
  const merged = [...keep.map((x) => x.p), ...add.slice(1, -1).map((x) => x.p)]; // 끝점·시작점 중복 없이
  if (merged.length < 4 || Math.abs(signedArea(merged)) < 1e-12) return { rings: original, failure: 'crossings=2' };
  const result = original.filter((_, i) => i !== largest && !original[i].every((p) => pointInRing(p, seaRing)));
  result.unshift(merged);
  return { rings: result, failure: null };
}

// UI-7 1절 지도 중심 되돌림 — 상자 안(경계 포함)이면 그대로, 밖이면 상자 위 가장 가까운 점(위도·경도 각각 자르기)
export function clampToBox(p, box) {
  return { lat: Math.min(box.north, Math.max(box.south, p.lat)), lng: Math.min(box.east, Math.max(box.west, p.lng)) };
}
