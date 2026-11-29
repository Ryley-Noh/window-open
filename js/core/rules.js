// js/core/rules.js — 허용각·풍향 관문·사업장 점수 (순수 함수)
// φ는 이 파일에서만 계산한다(PRD 12.3). halfAngle(v0.6 분해)은 F-07 4단계에서 추가한다.
// v0.4 숫자는 PRD가 고정한 규칙이라 상수로 둔다(사용자 승인 A안). 보정 대상(v0.6)은 cfg 인자로 받는다.

// PRD 8.3 (6)·(7) 정온 기준 (가정) — WSD < 0.5 m/s면 방향 판정 불가. 판정 종합(grade.js)·halfAngle이 같이 쓴다
export const CALM_WSD = 0.5;

// PRD 8.3 (6) v0.4 허용각 표 (가정)
const WS_STRONG = 3;      // PRD 8.3 (6) (가정) WSD ≥ 3 m/s
const WS_MODERATE = 1;    // PRD 8.3 (6) (가정) 1 ≤ WSD < 3 m/s
const PHI_STRONG = 30;    // PRD 8.3 (6) (가정) WSD ≥ 3 → 30°
const PHI_MODERATE = 45;  // PRD 8.3 (6) (가정) 1 ≤ WSD < 3 → 45°
const PHI_WEAK = 60;      // PRD 8.3 (6) (가정) 0.5 ≤ WSD < 1 → 60°

// PRD 8.3 (7) ① 풍향 관문 (가정)
export const ADJACENT_EXTRA_DEG = 30; // PRD 8.3 (7) (가정) φ < Δ ≤ φ + 30° → 인접
export const ALIGN_MATCH = 3;         // PRD 8.3 (7) (가정) 일치 점수
export const ALIGN_ADJACENT = 1;      // PRD 8.3 (7) (가정) 인접 점수

// PRD 8.3 (7) ② 거리 구간 (가정)
const DIST_NEAR_KM = 3;   // PRD 8.3 (7) (가정) d ≤ 3km → 3
const DIST_MID_KM = 7;    // PRD 8.3 (7) (가정) 3 < d ≤ 7km → 2
const DIST_FAR_KM = 10;   // PRD 8.3 (7) (가정) 7 < d ≤ 10km → 1

// PRD 8.3 (7) ③ 배출 수준 구간 (가정)
const LEVEL_HIGH_PCT = 70; // PRD 8.3 (7) (가정) P ≥ 70% → 2
const LEVEL_MID_PCT = 30;  // PRD 8.3 (7) (가정) 30 ≤ P < 70% → 1

// PRD 8.3 (6) v0.4 허용각 — 안정도를 모를 때의 폴백. 경계 포함(T19)
// 0.5 m/s 미만(정온)은 판정 쪽 정온 규칙에서 먼저 처리한다(PRD 8.3 (7) 정온)
export function legacyHalfAngle(wsd) {
  if (wsd >= WS_STRONG) return PHI_STRONG;
  if (wsd >= WS_MODERATE) return PHI_MODERATE;
  return PHI_WEAK;
}

// PRD 8.3 (7) ③ 배출 수준 점수 — scoreFacility와 zone.js 구역 안 처리가 같이 쓴다
export function levelScore(levelPct) {
  if (levelPct == null) return 0;
  if (levelPct >= LEVEL_HIGH_PCT) return 2;
  if (levelPct >= LEVEL_MID_PCT) return 1;
  return 0;
}

// PRD 8.3 (7) 사업장 점수 — 풍향 관문 → 거리 → 배출 수준. 관문 제외면 ②③ 계산 안 함
// phi는 허용각 함수(legacyHalfAngle / halfAngle) 결과를 받는다. 경계값은 포함(≤)
export function scoreFacility({ distanceKm, deltaDeg, phi, levelPct }) {
  let align;
  if (deltaDeg <= phi) align = ALIGN_MATCH;
  else if (deltaDeg <= phi + ADJACENT_EXTRA_DEG) align = ALIGN_ADJACENT;
  else return { total: 0, excluded: true, phi };

  const dist = distanceKm <= DIST_NEAR_KM ? 3
    : distanceKm <= DIST_MID_KM ? 2
    : distanceKm <= DIST_FAR_KM ? 1 : 0;
  const level = levelScore(levelPct);

  return { total: align + dist + level, align, dist, level, phi, excluded: false };
}
