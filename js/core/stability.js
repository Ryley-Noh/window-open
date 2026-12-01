// js/core/stability.js — Pasquill 대기 안정도 등급 (순수 함수, PRD 8.3 (6-1)·12.3)
// 안정도는 허용각 φ의 폭 설명에만 쓴다. 농도·확산 거리를 계산하지 않는다(PRD 8.3 (6-1)).
// 표와 경계는 PRD 표 그대로 코드 상수로 둔다(F-07 Q-a, 사람 승인 12/1).

// PRD 8.3 (6-1) Pasquill 표(Turner 워크북 Table 1 [S27], 원문 확인 필요 — 가정)
// 행: 지상 풍속 구간(WSD < maxWs) / 열: [낮·일사 강, 낮·일사 중, 낮·일사 약, 밤·구름많음, 밤·맑음]
// 두 등급에 걸친 원표 칸은 불안정한 쪽, 원표 빈칸(밤 2m/s 미만)은 F (가정)
const PASQUILL = [
  { maxWs: 2,        cls: ['A', 'A', 'B', 'F', 'F'] },
  { maxWs: 3,        cls: ['A', 'B', 'C', 'E', 'F'] },
  { maxWs: 5,        cls: ['B', 'B', 'C', 'D', 'E'] },
  { maxWs: 6,        cls: ['C', 'C', 'D', 'D', 'D'] },
  { maxWs: Infinity, cls: ['C', 'D', 'D', 'D', 'D'] },
];

// PRD 8.3 (6-1) 일사 구간(가정): 고도 > 60° 강 / 35~60° 중 / 0~35° 약, 0° 이하는 밤
const ELEV_NIGHT = 0;
const ELEV_STRONG = 60;
const ELEV_MODERATE = 35;
const COL_STRONG = 0, COL_MODERATE = 1, COL_WEAK = 2, COL_NIGHT_CLOUDY = 3, COL_NIGHT_CLEAR = 4;

// PRD 8.3 (6-1)·10.3.1 하늘상태 코드: 1 맑음 / 3 구름많음 / 4 흐림 (2019-06-04부터 2는 1에 포함 — 파서 몫)
const SKY_CLEAR = 1;
const SKY_CLOUDY = 3;
const SKY_OVERCAST = 4;

// PRD 8.3 (6-1) 대기 안정도 등급 — 하늘상태·풍속·태양고도 → { cls } | null
// 하늘상태가 1·3·4가 아니거나 풍속·고도가 숫자가 아니면 null → halfAngle이 v0.4로 폴백(T32, F-07 Q-c)
export function pgClass({ wsd, solarElevDeg, sky }) {
  if (sky !== SKY_CLEAR && sky !== SKY_CLOUDY && sky !== SKY_OVERCAST) return null;
  if (!Number.isFinite(wsd) || !Number.isFinite(solarElevDeg)) return null;
  if (sky === SKY_OVERCAST) return { cls: 'D' }; // PRD 8.3 (6-1) 흐림은 낮밤 모두 D (가정)

  const row = PASQUILL.find((r) => wsd < r.maxWs);
  let col;
  if (solarElevDeg > ELEV_NIGHT) {
    col = solarElevDeg > ELEV_STRONG ? COL_STRONG : solarElevDeg > ELEV_MODERATE ? COL_MODERATE : COL_WEAK;
    if (sky === SKY_CLOUDY) col = Math.min(col + 1, COL_WEAK); // 낮 구름많음 → 일사 한 단계 약하게 (가정)
  } else {
    col = sky === SKY_CLOUDY ? COL_NIGHT_CLOUDY : COL_NIGHT_CLEAR;
  }
  return { cls: row.cls[col] };
}
