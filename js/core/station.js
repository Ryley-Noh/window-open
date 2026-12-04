// js/core/station.js — 집 좌표에서 직선거리가 가장 가까운 측정소 고르기 (순수 함수, F-01)
// PRD 10.6 (v0.8.3 결정): 측정소 목록(WGS84) + 직선거리. 후보는 울산 24곳 전부(도시대기·도로변대기·항만).
// 골라진 측정소가 도로변대기·항만이면 roadside: true → 측정소 카드에 안내(문구는 config/rules.json, 사람 승인).
import { haversineKm } from './geo.js';

// PRD 10.6 — 자동차·선박 배출 영향으로 주거지보다 높게 측정될 수 있는 측정망(에어코리아 mangName 값)
const ROADSIDE_MANG = new Set(['도로변대기', '항만']);

// PRD 10.6 가까운 측정소 — home { lat, lng }, stations [{ name, lat, lng, mang }]
// → { name, mang, km, roadside } | null(후보 없음). 같은 거리면 이름순(문자 코드 순)
export function nearestStation(home, stations) {
  let best = null;
  for (const s of stations ?? []) {
    const km = haversineKm(home, s);
    if (!Number.isFinite(km)) continue;
    if (best == null || km < best.km || (km === best.km && s.name < best.name)) {
      best = { name: s.name, mang: s.mang, km };
    }
  }
  return best && { ...best, roadside: ROADSIDE_MANG.has(best.mang) };
}
