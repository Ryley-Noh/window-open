// js/core/alert.js — 미세먼지 경보·오존 주의보 "지금 발령 중" 판단 (순수 함수, F-12, PRD 8.4.1 W-1, 10.6)
// 현재 시각은 인자로 받는다(Date.now() 금지). 시각은 KST 문자열을 그대로 읽는다 — 기기 시간대와 무관
// 응답 필드는 docs/api-facts.md 6.4·6.5절 ✅(2026-12-06 fixture)만 쓴다. 판정 등급·점수는 바꾸지 않는다(W-1은 표시 규칙)

const KST_OFFSET_MS = 9 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

// 오존 issueLvl — fixture 309행이 모두 "1"이고 발령 농도가 주의보 기준대(.12~) → "1" = 주의보만 인정(api-facts 6.5).
// 그 밖의 값은 뜻을 확인하지 못해 level null(발령 중 판단에는 쓴다)
const OZONE_LEVELS = { '1': '주의보' };
// 여러 건이 발령 중일 때 고르는 순서(사람 결정 12/6 배너 1개): 경보 > 주의보 > 단계 미상, 같으면 늦게 발령된 것
const LEVEL_RANK = { '경보': 2, '주의보': 1 };

const blank = (v) => v == null || (typeof v === 'string' && v.trim() === '');

// 'YYYY-MM-DD' + 시(0~23) → ms(KST). 형식이 다르거나 없는 날짜(2월 30일·13월)·시각이면 null.
// Date.UTC가 넘치는 값을 다음 날·달로 되돌려 맞추므로, 연·월·일이 그대로인지 다시 확인한다(검토 R2, 사람 결정 12/6)
function kstMs(date, hour) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof date === 'string' ? date : '');
  if (!m || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const t = new Date(Date.UTC(y, mo - 1, d, hour));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return t.getTime() - KST_OFFSET_MS;
}

// 미세먼지 시각 'HH:00' → 시(00~23만, '24:00'은 버림 — 사람 결정 12/6). 그 밖은 null
function pmHour(s) {
  const m = /^(\d{2}):00$/.exec(typeof s === 'string' ? s : '');
  return m ? Number(m[1]) : null;
}

// 오존 시각 '1'·'14'(앞 0 없음, api-facts 6.5) → 시. 범위(0~23)는 kstMs가 본다
function ozHour(s) {
  return typeof s === 'string' && /^\d{1,2}$/.test(s) ? Number(s) : null;
}

// PRD 10.6 경보 조회 연도(검토 R3) — 지금 시각의 KST 연도 'YYYY'. 1월 1일 0~9시(UTC로는 전년)도 새해
export function kstYear(now) {
  const ms = now instanceof Date ? now.getTime() : NaN;
  if (!Number.isFinite(ms)) throw new Error('kstYear: 올바른 시각(Date)이 아닙니다');
  return String(new Date(ms + KST_OFFSET_MS).getUTCFullYear());
}

// ms → 'YYYY-MM-DDTHH:00+09:00' (화면·해설 표시용)
function kstIso(ms) {
  const d = new Date(ms + KST_OFFSET_MS);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:00+09:00`;
}

// PRD 10.6 미세먼지 경보 행(getUlfptcaAlarmInfo) → 공통 모양. 항목은 요청한 itemCode('PM10'|'PM25')
// 해제 날짜·시각 중 하나라도 빈칸·null·없음이면 해제 안 됨(clearedMs null, 사람 결정 12/6).
// 해제 값이 있는데 형식이 다르면 해제 여부를 알 수 없어 행을 쓰지 않는다(issuedMs null) — 오래된 행이 계속 발령 중으로 남지 않게
export function normalizePmAlarm(row, itemCode) {
  const noClear = blank(row?.clearDate) || blank(row?.clearTime);
  const clearedMs = noClear ? null : kstMs(row.clearDate, pmHour(row.clearTime));
  const issuedMs = !noClear && clearedMs == null ? null : kstMs(row?.issueDate, pmHour(row?.issueTime));
  return {
    district: row?.districtName ?? null,
    area: row?.moveName ?? null,
    item: itemCode,
    level: row?.issueGbn === '경보' || row?.issueGbn === '주의보' ? row.issueGbn : null,
    issuedMs,
    clearedMs,
  };
}

// PRD 10.6 오존 주의보 행(getOzAdvsryOccrrncInfo) → 공통 모양. 해제 날짜가 없어 dataDate + 시로 읽는다.
// 해제 시각 < 발령 시각이면 다음 날 해제로 본다(fixture 17→1, 19→6 행, api-facts 6.5)
// 해제 시각이 있는데 형식이 다르면 미세먼지와 같이 행을 쓰지 않는다
export function normalizeOzone(row) {
  const issueH = ozHour(row?.issueTime);
  let issuedMs = kstMs(row?.dataDate, issueH);
  let clearedMs = null;
  if (!blank(row?.clearTime) && issuedMs != null) {
    const clearH = ozHour(row.clearTime);
    const sameDay = kstMs(row.dataDate, clearH);
    if (sameDay == null) issuedMs = null;
    else clearedMs = clearH < issueH ? sameDay + DAY_MS : sameDay;
  }
  return {
    district: row?.districtName ?? null,
    area: row?.moveName ?? null,
    item: 'O3',
    level: typeof row?.issueLvl === 'string' && Object.hasOwn(OZONE_LEVELS, row.issueLvl) ? OZONE_LEVELS[row.issueLvl] : null,
    issuedMs,
    clearedMs,
  };
}

// PRD 8.4.1 발령 중 = 지역이 region과 같고, 발령 ≤ 지금 < 해제(해제 없음이면 계속). 발령 시각을 못 읽은 행은 쓰지 않는다
// 반환: { item, level, district, area, issuedAt } 또는 null
export function activeAlert(rows, now, region) {
  const nowMs = now instanceof Date ? now.getTime() : NaN;
  if (!Number.isFinite(nowMs)) throw new Error('activeAlert: 올바른 시각(Date)이 아닙니다');
  const live = (rows ?? []).filter((r) => r && r.district === region && r.issuedMs != null
    && r.issuedMs <= nowMs && (r.clearedMs == null || nowMs < r.clearedMs));
  if (!live.length) return null;
  const rank = (r) => LEVEL_RANK[r.level] ?? 0;
  const best = live.reduce((a, b) => (rank(b) > rank(a) || (rank(b) === rank(a) && b.issuedMs > a.issuedMs) ? b : a));
  return { item: best.item, level: best.level, district: best.district, area: best.area, issuedAt: kstIso(best.issuedMs) };
}

// PRD 8.4.1 경보 상태 — results = [{ ok, rows }](미세먼지 PM10·PM25, 오존 각각). 받은 쪽에 발령 중이 있으면 active(W-1).
// 없고 하나라도 실패(또는 결과 없음)면 unknown → 카드 "경보 정보 확인 불가"(alertUnknown). 모두 성공이면 { active:false }
export function alertState(results, now, region) {
  const list = results ?? [];
  const rows = list.filter((r) => r?.ok).flatMap((r) => r.rows ?? []);
  const hit = activeAlert(rows, now, region);
  if (hit) return { active: true, ...hit };
  return list.length && list.every((r) => r?.ok) ? { active: false } : { active: false, unknown: true };
}
