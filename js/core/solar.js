// js/core/solar.js — 태양고도 (순수 함수, PRD 8.3 (6-1)·12.3)
// 대기 안정도(stability.js)의 낮/밤·일사 구간을 정하는 데만 쓴다.

const KST_OFFSET_MS = 9 * 3600 * 1000; // PRD 12.3 "date는 KST 기준" — 한국 표준시 UTC+9 (F-07 Q-g)
const KST_MERIDIAN = 135;              // PRD 12.3 간이식 (lng − 135)/15 — KST 기준 경도
const DAY_MS = 86400000;

// PRD 8.3 (6-1)·12.3 태양고도(°) — 간이 천문식(오차 1° 안팎, 균시차 생략 — 가정)
// date는 절대 시각(Date). 실행 환경 시간대와 무관하게 KST 시각으로 바꿔 계산한다(F-07 Q-g)
export function solarElevation(lat, lng, date) {
  const rad = Math.PI / 180;
  const kst = new Date(date.getTime() + KST_OFFSET_MS); // getUTC*가 KST 달력 값을 돌려준다
  const year = kst.getUTCFullYear();
  const dayOfYear = Math.floor((kst.getTime() - Date.UTC(year, 0, 0)) / DAY_MS);
  const decl = 23.44 * Math.sin(2 * Math.PI * (284 + dayOfYear) / 365); // PRD 12.3 적위 간이식
  const solarTime = kst.getUTCHours() + kst.getUTCMinutes() / 60 + (lng - KST_MERIDIAN) / 15;
  const hourAngle = 15 * (solarTime - 12);
  const sinAlt = Math.sin(lat * rad) * Math.sin(decl * rad)
               + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(hourAngle * rad);
  return Math.asin(sinAlt) / rad;
}
