// js/core/rules.js — 허용각·풍향 관문·사업장 점수 (순수 함수)
// φ는 이 파일에서만 계산한다(PRD 12.3). halfAngle(v0.6 분해)이 조회 1회에 한 번 φ를 정하고,
// 판정·도형 처리·지도 부채꼴·근거 표 머리글이 그 결과를 같이 쓴다.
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

// PRD 8.3 (7) ② 거리 구간 — v0.8.2 실측 보정(F-28c). v0.8.1까지 가정 3/7/10km(3/2/1점)
// 규칙 상수로 두고 config/rules.json으로 옮기지 않는다(PRD 8.9.4). 반경 10km(Q-9) 전제
const DIST_NEAR_KM = 5;   // PRD 8.3 (7) v0.8.2 실측 보정(F-28c) d ≤ 5km → 3
const DIST_MID_KM = 10;   // PRD 8.3 (7) v0.8.2 실측 보정(F-28c) 5 < d ≤ 10km → 2
const DIST_FAR_KM = 10;   // PRD 8.3 (7) v0.8.2 1점 구간 없음(= DIST_MID_KM). 구조 유지용

// F-28c 지금 값(시험 기준점) — 검증 도구가 "지금 값"을 숫자로 다시 쓰지 않고 이것을 받아 쓴다. 고정 객체
export const SCORE_DEFAULTS = Object.freeze({
  adjacentExtraDeg: ADJACENT_EXTRA_DEG,
  distKm: Object.freeze([DIST_NEAR_KM, DIST_MID_KM, DIST_FAR_KM]),
});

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

// PRD 8.3 (6) φ_연기 계수 — 2.15σy는 농도가 중심선의 10%로 떨어지는 폭(Briggs, 원문 확인 필요). F-07 Q-a
const PLUME_WIDTH_FACTOR = 2.15;

// PRD 8.3 (6) φ_연기 = atan(2.15 × σy/x 비율) (°). 계수가 숫자가 아니면 null
function plumeDeg(cls, sigmaYRatio) {
  const a = sigmaYRatio?.[cls];
  if (!Number.isFinite(a)) return null;
  return Math.atan(PLUME_WIDTH_FACTOR * a) * 180 / Math.PI;
}

// PRD 8.3 (6) φ_풍향 — windUncertDeg에서 wsd ≥ minWs인 첫 구간(minWs 내림차순, 파일 순서에 기대지 않음). 없으면 null
function windUncertaintyDeg(wsd, table) {
  if (!Array.isArray(table)) return null;
  const hit = [...table].sort((x, y) => y.minWs - x.minWs).find((b) => wsd >= b.minWs);
  return Number.isFinite(hit?.deg) ? hit.deg : null;
}

// PRD 8.3 (6)·12.3 허용각 φ = max(φ_min, √(φ_연기² + φ_풍향²)) — v0.6 분해
// cfg = { sigmaYRatio, windUncertDeg, phiMin } (config/rules.json을 호출부가 넘김)
// 정온(WSD < CALM_WSD)이면 방향 판정 불가가 먼저 → φ 없음(F-07 Q-b A안). WSD가 숫자가 아니면 오류
// 안정도(pg)가 없거나 cfg가 모자라면 v0.4 표로 폴백(T32)
export function halfAngle(wsd, pg, cfg) {
  if (!Number.isFinite(wsd)) throw new TypeError(`halfAngle: 풍속이 숫자가 아님(${wsd})`);
  if (wsd < CALM_WSD) return { phi: null, calm: true, source: 'v0.4' };

  const fallback = { phi: legacyHalfAngle(wsd), source: 'v0.4' };
  if (!pg || !cfg || !Number.isFinite(cfg.phiMin)) return fallback;
  const plume = plumeDeg(pg.cls, cfg.sigmaYRatio);
  const wind = windUncertaintyDeg(wsd, cfg.windUncertDeg);
  if (plume == null || wind == null) return fallback;

  const phi = Math.max(cfg.phiMin, Math.hypot(plume, wind));
  return { phi, plume, wind, cls: pg.cls, source: 'v0.6' };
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
// opts(선택, F-28c 검증 도구의 숫자 시험용): { adjacentExtraDeg, distKm: [가까움, 중간, 멂] }. 없으면 지금 상수(앱은 넘기지 않는다)
export function scoreFacility({ distanceKm, deltaDeg, phi, levelPct }, opts = {}) {
  const extra = opts.adjacentExtraDeg ?? ADJACENT_EXTRA_DEG;
  const [near, mid, far] = opts.distKm ?? SCORE_DEFAULTS.distKm;
  let align;
  if (deltaDeg <= phi) align = ALIGN_MATCH;
  else if (deltaDeg <= phi + extra) align = ALIGN_ADJACENT;
  else return { total: 0, excluded: true, phi };

  const dist = distanceKm <= near ? 3
    : distanceKm <= mid ? 2
    : distanceKm <= far ? 1 : 0;
  const level = levelScore(levelPct);

  return { total: align + dist + level, align, dist, level, phi, excluded: false };
}
