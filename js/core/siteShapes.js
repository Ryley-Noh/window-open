// js/core/siteShapes.js — 메모리 구역(대형 단지)을 사업장 도형에 붙이기 (순수 함수, PRD v0.8.4 10.2.8·8.3 (10))
// facilities.json 구조는 바꾸지 않는다(PRD 10.2.8). 구역 객체(js/core/sites.js toZone — 앱 실행 때 메모리에서만 만듦)의
// members에 이름(tms_name)이 있는 사업장만 원 대신 구역 다각형을 쓴다. 판정은 zone.js scoreShapes가 다각형을 그대로 처리한다.
// 구역을 받지 못한 단지(실패·seed-not-found·키 없음·조회 중)는 zones에 없으므로 원 그대로다.
import { circleRing } from './zone.js';

// PRD 10.2.8 구역 배열 → 사업장 이름 → 구역 도형 { type:'site', site_id, origin, rings }
function shapesByMember(zones) {
  const map = new Map();
  for (const z of Array.isArray(zones) ? zones : []) {
    const rings = (z?.rings ?? []).filter((r) => Array.isArray(r) && r.length >= 3);
    if (!rings.length || !Array.isArray(z.members)) continue;
    const shape = { type: 'site', site_id: z.site_id, origin: z.origin, rings };
    for (const name of z.members) map.set(name, shape);
  }
  return map;
}

// PRD 10.2.8 구역 구성원 사업장은 도형을 구역 하나로 바꾼 새 객체, 나머지는 그대로(같은 객체). 입력은 바꾸지 않는다
export function attachSites(facilities, zones) {
  const byName = shapesByMember(zones);
  if (!byName.size) return facilities;
  return facilities.map((f) => (byName.has(f.tms_name) ? { ...f, shapes: [byName.get(f.tms_name)] } : f));
}

// PRD 8.3 (10) 사업장 도형 → 판정 입력 링. 원은 16각형 링, 구역은 다각형 링 그대로
export function facilityRings(f) {
  const rings = [];
  for (const s of f?.shapes ?? []) {
    if (s.type === 'circle') rings.push(circleRing({ lat: s.lat, lng: s.lng }, s.r_km));
    else if (s.type === 'site' && Array.isArray(s.rings)) rings.push(...s.rings);
  }
  return rings;
}
