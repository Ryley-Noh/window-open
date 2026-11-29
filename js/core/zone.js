// js/core/zone.js — 도형 사업장 처리 (순수 함수, PRD 8.3 (10))
// 규칙은 rules.js의 scoreFacility·levelScore를 그대로 호출한다(복제 금지, PRD 12.3).
// φ는 인자로 받기만 한다. 정온(WSD < 0.5 m/s) 처리는 호출부(판정 종합)에서 먼저 한다.
import { haversineKm, bearingDeg, angleDiff, interpolate, destination, pointInPolygon } from './geo.js';
import { scoreFacility } from './rules.js';

const CIRCLE_VERTICES = 16;  // PRD 8.3 (10) (가정) 원 → 16각형 링
const SAMPLE_STEP_KM = 0.5;  // PRD 8.3 (10) (가정) 경계 대표점 간격 0.5km

// PRD 8.3 (10) 원(중심, 반경) → 16각형 링. r=0이면 점 하나(v0.4와 같은 결과, T20). 닫는 점은 반복하지 않음
export function circleRing(center, rKm, n = CIRCLE_VERTICES) {
  if (rKm <= 0) return [center];
  return Array.from({ length: n }, (_, i) => destination(center, (360 / n) * i, rKm));
}

// PRD 8.3 (10) 링 경계를 stepKm 간격의 가상 대표점으로 나눈다(마지막 → 첫 꼭짓점 변 포함). 점 하나는 그대로
export function sampleRing(ring, stepKm = SAMPLE_STEP_KM) {
  if (ring.length === 1) return ring;
  const pts = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(haversineKm(a, b) / stepKm));
    for (let k = 0; k < n; k++) pts.push(interpolate(a, b, k / n));
  }
  return pts;
}

// PRD 8.3 (10) 집이 도형(꼭짓점 3개 이상 — 원의 16각형 링 포함) 안에 있는지
function isInside(home, rings) {
  return rings.some((ring) => ring.length >= 3 && pointInPolygon(home, ring));
}

// PRD 8.3 (10) 도형까지의 최단거리 [km] — 반경 필터·정온 규칙 "3km 이내"가 같이 쓴다(Q-22 결정 F)
// 집이 도형 안이면 0, 아니면 경계 대표점(sampleRing)까지의 최단 거리
export function shapeDistanceKm(home, rings) {
  if (isInside(home, rings)) return 0;
  let min = Infinity;
  for (const ring of rings) {
    for (const p of sampleRing(ring)) min = Math.min(min, haversineKm(p, home));
  }
  return min;
}

// PRD 8.3 (10) 도형 사업장 점수 = 모든 링·모든 대표점의 scoreFacility 결과 중 최댓값 (규칙 변경 없음)
// (v0.7 Q-14, v0.8.1 권장안 ②) 집이 도형 안이면 풍향과 무관하게 일치 + 최근접 거리 + 배출 수준.
// 점수는 scoreFacility(거리 0, Δ 0)로 구해 rules.js 한 곳에서만 정한다(Q-22 결정 E). 정온 우선은 호출부에서 처리한다
// 같은 점수의 대표점이 여럿이면 처음 최댓값에 도달한 점을 돌려준다(스케치 그대로, 승인됨)
export function scoreShapes({ home, rings, vec, phi, levelPct }) {
  if (isInside(home, rings)) {
    return { ...scoreFacility({ distanceKm: 0, deltaDeg: 0, phi, levelPct }), inside: true, point: home };
  }
  // PRD 8.3 (3) 풍하 방향 D = (VEC + 180) mod 360
  const downwind = (vec + 180) % 360;
  let best = { total: 0, excluded: true, point: null };
  for (const ring of rings) {
    for (const p of sampleRing(ring)) {
      const r = scoreFacility({
        distanceKm: haversineKm(p, home),
        deltaDeg: angleDiff(bearingDeg(p, home), downwind),
        phi, levelPct,
      });
      if (r.total > best.total) best = { ...r, point: p };
    }
  }
  return best;
}
