// js/core/kmaTime.js — 지금 시각 → 기상청 초단기실황·초단기예보 요청 base_date·base_time (순수 함수, F-LIVE)
// 현재 시각은 인자로 받는다(Date.now() 금지). 모든 계산은 KST(UTC+9, 서머타임 없음)로 한다 — 기기 시간대와 무관

const KST_OFFSET_MS = 9 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;

const pad2 = (v) => String(v).padStart(2, '0');

// 순간(ms) → KST 기준 { baseDate: 'YYYYMMDD', hh: 'HH' }. UTC 필드로 읽어 기기 시간대 영향을 없앤다
function kstParts(ms) {
  const d = new Date(ms + KST_OFFSET_MS);
  return {
    baseDate: `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`,
    hh: pad2(d.getUTCHours()),
  };
}

// PRD 10.3 초단기실황: "현재 시각 기준 이전 정시, 실패 시 1시간 전" → [먼저 부를 것, 대체]
// PRD 10.3.1 초단기예보: 1시간 전 HH30 (api-facts 3절 ✅ 2026-11-29·12-03 호출로 정상 응답 확인)
// TODO(V-19): 제공 시작 시각(정시·30분 몇 분 뒤부터 조회 가능)은 api-facts ❓ — 확인되면 예보도 같은 시각 HH30을 먼저 부를 수 있다
export function kmaBaseTimes(now) {
  const ms = now instanceof Date ? now.getTime() : NaN;
  if (!Number.isFinite(ms)) throw new Error('kmaBaseTimes: 올바른 시각(Date)이 아닙니다');
  const cur = kstParts(ms);
  const prev = kstParts(ms - HOUR_MS);
  return {
    ncst: [
      { baseDate: cur.baseDate, baseTime: `${cur.hh}00` },
      { baseDate: prev.baseDate, baseTime: `${prev.hh}00` },
    ],
    fcst: { baseDate: prev.baseDate, baseTime: `${prev.hh}30` },
  };
}
