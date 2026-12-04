// js/core/geo.js — 거리·방위각·각도 차이·목적지·보간·점-다각형 포함 (순수 함수)
// 점은 { lat, lng } (WGS84, 십진 도). 거리는 km, 각도는 도(°)이며 0°=북, 시계방향.

// (가정) 평균 지구 반지름 [km] — 판정 임계값 아님
export const EARTH_RADIUS_KM = 6371;

const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;
const norm360 = (deg) => ((deg % 360) + 360) % 360;

// PRD 8.3 (1) 거리 d = 하버사인(주소, 사업장 대표점) [km]
export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

// PRD 8.3 (2) 방위각 θ: a → b 초기 방위 (0°=북, 시계방향), 반환 [0, 360)
export function bearingDeg(a, b) {
  const p1 = toRad(a.lat), p2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLng);
  const v = norm360(toDeg(Math.atan2(y, x)));
  return v >= 360 ? 0 : v; // 부동소수 반올림으로 360이 나오는 경우 방지
}

// PRD 8.3 (4) 풍향 일치도 Δ = min(|θ − D|, 360 − |θ − D|) — 0~180°로 정규화 (360° 경계, T8)
export function angleDiff(a, b) {
  const d = Math.abs(norm360(a) - norm360(b));
  return Math.min(d, 360 - d);
}

// PRD 8.3 (10) 원 도형 → 16각형 링 꼭짓점용: 시작점에서 방위·거리만큼 간 지점 (구면 정방향 공식)
export function destination(p, bearing, km) {
  const delta = km / EARTH_RADIUS_KM;
  const th = toRad(bearing);
  const p1 = toRad(p.lat), l1 = toRad(p.lng);
  const sinP2 = Math.sin(p1) * Math.cos(delta) + Math.cos(p1) * Math.sin(delta) * Math.cos(th);
  const p2 = Math.asin(Math.max(-1, Math.min(1, sinP2)));
  const l2 = l1 + Math.atan2(
    Math.sin(th) * Math.sin(delta) * Math.cos(p1),
    Math.cos(delta) - Math.sin(p1) * Math.sin(p2),
  );
  return { lat: toDeg(p2), lng: toDeg(l2) };
}

// PRD 8.3 (10) 도형 경계 대표점(0.5km 간격) 샘플링용 보간
// (가정) lat·lng 선형 보간 — 링 변이 수 km 규모라 대원 보간과의 차이가 미터 이하
export function interpolate(a, b, t) {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

// PRD 8.3 (10) 집이 도형(원의 16각형 링·구역 다각형) 안인지 — Q-14, v0.8.1 권장안 ②
// 레이 캐스팅(짝홀 규칙). 링은 닫는 점을 반복하지 않는다. 꼭짓점 3개 미만이면 false.
// (가정) lng=x, lat=y 평면 근사 — 울산 규모의 수 km 도형 기준
// (가정) 경계 위 점은 별도로 처리하지 않는다(결과가 안/밖 어느 쪽이든 될 수 있음)
export function pointInPolygon(point, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  const x = point.lng, y = point.lat;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].lng, yi = ring[i].lat;
    const xj = ring[j].lng, yj = ring[j].lat;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
