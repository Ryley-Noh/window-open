// js/core/kmaGrid.js — WGS84 위경도 → 기상청 격자(nx, ny) 변환과 격자별 캐시 키 (순수 함수, F-01)
// PRD 10.3 (v0.8.3): 주소 검색 위치와 예시 위치 모두 이 변환으로 격자를 구한다(고정 격자 102, 84를 쓰지 않는다).
// 근거: 기상청 단기예보 조회서비스 활용가이드의 Lambert Conformal Conic 변환(위경도 → 격자) 예제 코드를 JS로 옮김.
// 울산 3곳의 격자표(엑셀) 대조는 V-9 — 확인 전(tests/unit/address.test.mjs ADDR-1 todo).

// PRD 10.3 상수 표 그대로 (활용가이드 기준, 판정 임계값 아님)
const RE = 6371.00877; // 지구 반경 [km]
const GRID = 5.0;      // 격자 간격 [km]
const SLAT1 = 30.0;    // 표준위도 1 [°]
const SLAT2 = 60.0;    // 표준위도 2 [°]
const OLON = 126.0;    // 기준점 경도 [°]
const OLAT = 38.0;     // 기준점 위도 [°]
const XO = 43;         // 기준점 X 격자
const YO = 136;        // 기준점 Y 격자

const DEGRAD = Math.PI / 180;

// 투영 상수 — 입력과 무관하므로 한 번만 계산
const re = RE / GRID;
const slat1 = SLAT1 * DEGRAD;
const slat2 = SLAT2 * DEGRAD;
const olon = OLON * DEGRAD;
const olat = OLAT * DEGRAD;
const sn = Math.log(Math.cos(slat1) / Math.cos(slat2))
  / Math.log(Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5));
const sf = (Math.tan(Math.PI * 0.25 + slat1 * 0.5) ** sn) * Math.cos(slat1) / sn;
const ro = (re * sf) / (Math.tan(Math.PI * 0.25 + olat * 0.5) ** sn);

// PRD 10.3 좌표 변환 WGS84 → 기상청 격자 (활용가이드 LCC, 반올림은 가이드대로 floor(v + 0.5))
export function latLonToGrid(lat, lng) {
  const ra = (re * sf) / (Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5) ** sn);
  let theta = lng * DEGRAD - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return {
    nx: Math.floor(ra * Math.sin(theta) + XO + 0.5),
    ny: Math.floor(ro - ra * Math.cos(theta) + YO + 0.5),
  };
}

// F-01 카드 2단계 5 — 기상 자료 메모리 캐시 키에 격자를 넣는다(격자가 다르면 다른 값). kind = 'ncst' | 'fcst'
export function gridCacheKey(kind, { nx, ny }) {
  return `${kind}:${nx}:${ny}`;
}
