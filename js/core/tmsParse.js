// js/core/tmsParse.js — TMS 측정값 파싱·배출 수준 P 계산·배출구 분포 요약 (순수 함수, PRD 12.2)
// 입력은 TMS 응답의 response.body.items 배열(호출부가 넘긴다). 필드명은 docs/api-facts.md 1절(✅)만 쓴다.
// 단위는 기술문서 확인 전이라 쓰지 않는다(P%만 계산).
import { levelScore } from './rules.js';

// PRD 10.1 항목 7종 — 응답 필드 접두어 그대로({k}_mesure_value, {k}_exhst_perm_stdr_value)
export const TMS_ITEMS = ['tsp', 'sox', 'nox', 'hcl', 'hf', 'nh3', 'co'];

// PRD 10.1 값 형식 — 측정값·기준값은 문자열. 문자열 전체가 숫자일 때만 숫자(F-04 결정 D-3)
// null·공란·상태 문자열("측정자료확인중" 등)·"1.2(가동중지)" 같은 섞인 값은 null
// 10진수 표기만 받는다(F-04 리뷰 반영): "26.92", "-1.5", "0.00" O / "0x10", "1e2", "+5", ".5", "5." X. 앞뒤 공백은 허용
const DECIMAL = /^-?\d+(\.\d+)?$/;
export function toNumber(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!DECIMAL.test(s)) return null;
  return Number(s);
}

// PRD 8.3 (5), 10.1 — 배출구 1개(응답 레코드 1건)
// 항목 pct = 측정값 ÷ 기준 × 100. 기준이 공란·0이거나 측정값이 숫자가 아니면 제외(null)
// 숫자가 아닌 측정값 문자열은 status로 보관한다(T25). null은 측정 대상 아님이라 상태가 아니다
export function parseStack(item) {
  const items = {};
  const statuses = [];
  let levelPct = null;
  for (const k of TMS_ITEMS) {
    const rawValue = item[`${k}_mesure_value`];
    const value = toNumber(rawValue);
    const std = toNumber(item[`${k}_exhst_perm_stdr_value`]);
    const status = rawValue != null && value == null && String(rawValue).trim() !== '' ? String(rawValue) : null;
    const pct = value != null && std != null && std > 0 ? (value / std) * 100 : null;
    items[k] = { value, std, pct, status };
    if (status != null && !statuses.includes(status)) statuses.push(status);
    if (pct != null && (levelPct == null || pct > levelPct)) levelPct = pct;
  }
  return {
    // PRD 10.1 배출구 키 = fact_manage_nm + stack_code (사업장끼리 stack_code가 겹침). 이름은 원문 그대로(D-1)
    key: `${item.fact_manage_nm}#${item.stack_code}`,
    facility: item.fact_manage_nm,
    stackCode: item.stack_code,
    time: item.mesure_dt,
    items,
    levelPct,
    statuses,
  };
}

// F-04 결정 D-2: 같은 배출구 키가 또 나오면 mesure_dt가 더 최근인 레코드를 남긴다
// - mesure_dt 형식 "YYYY-MM-DD HH:mm"(fixture 확인)이라 문자열 비교로 시각 순서가 된다
// - null(시각 없음)은 가장 오래된 것으로 본다 — 시각이 있는 레코드를 덮어쓰지 않는다(리뷰 반영)
// - 시각이 같으면 먼저 나온 레코드를 남긴다(사람 결정 2026-11-29, 엄격한 > 비교)
function isNewer(time, prevTime) {
  if (time == null) return false;
  if (prevTime == null) return true;
  return String(time) > String(prevTime);
}

// PRD 8.3 (5)·Q-15 사업장 P = 모든 배출구·항목 중 최댓값, F-05 배출구 분포 요약, 10.1 측정 시각
// 반환: 응답에 처음 나온 순서의 Facility[] — { name, levelPct, latestTime, summary: { n, over70, noData }, stacks }
// items가 없거나(null·undefined, 0건 응답) 빈 배열이면 빈 배열 (PRD 13장 — 한 API가 비어도 나머지는 계속)
export function parseTms(items) {
  const byFacility = new Map(); // 사업장명 → Map(stack_code → Stack)
  for (const item of items ?? []) {
    const name = item.fact_manage_nm;
    if (!byFacility.has(name)) byFacility.set(name, new Map());
    const stacks = byFacility.get(name);
    const stack = parseStack(item);
    const prev = stacks.get(stack.stackCode);
    if (!prev || isNewer(stack.time, prev.time)) stacks.set(stack.stackCode, stack);
  }

  const out = [];
  for (const [name, stackMap] of byFacility) {
    const stacks = [...stackMap.values()];
    let levelPct = null;
    let latestTime = null;
    let over70 = 0;
    let noData = 0;
    for (const s of stacks) {
      if (s.levelPct == null) noData += 1;
      else if (levelPct == null || s.levelPct > levelPct) levelPct = s.levelPct;
      // PRD 8.3 (7) ③ 배출 수준 2점 구간(P ≥ 70%, 가정) = F-05 "70% 이상"
      if (levelScore(s.levelPct) === 2) over70 += 1;
      if (s.time != null && (latestTime == null || String(s.time) > latestTime)) latestTime = String(s.time);
    }
    // F-05 분모 = 응답에 나온 배출구 수(고유 키 수), "70% 이상"·"자료 없음"은 배출구 단위(D-4)
    out.push({ name, levelPct, latestTime, summary: { n: stacks.length, over70, noData }, stacks });
  }
  return out;
}
