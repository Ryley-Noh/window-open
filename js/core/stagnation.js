// js/core/stagnation.js — 대기정체지수(생활기상지수 V5) 발표 시각·지금 칸·단계 (순수 함수, F-13, PRD 8.3 (8), 10.4)
// 현재 시각은 인자로 받는다(Date.now() 금지). 모든 계산은 KST(UTC+9, 서머타임 없음) — 기기 시간대와 무관
// 응답 모양은 docs/api-facts.md 4절 ✅(2026-12-06): item.date = 발표 'YYYYMMDDHH', h3·h6…h78 = 발표 뒤 3시간 간격 값(문자열)
// 가산(+1·+2)과 calmStagnant는 grade.js judge()가 이 결과의 value로 정한다 — 여기서는 숫자를 바꾸지 않는다

const KST_OFFSET_MS = 9 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;

const ISSUE_HOURS = [6, 18];  // 사람 결정 12/6: 06·18시 기준 가장 최근 발표 (api-facts 4절)
const SLOT_STEP_H = 3;        // api-facts 4절 ✅: h3, h6, … 3시간 간격
const SLOT_MAX_H = 78;        // api-facts 4절 ✅: 마지막 칸 h78 — 넘으면 확인 불가(사람 결정 12/6 A안)

// PRD 10.4 단계 (S9, 사람 결정 12/6: 값이 클수록 정체). 이 네 문자열만 인정하고 그 밖은 null
const LEVELS = { '25': '낮음', '50': '보통', '75': '높음', '100': '매우높음' };

const pad2 = (v) => String(v).padStart(2, '0');

// 순간(ms) → KST 'YYYYMMDD'와 시(0~23)
function kstParts(ms) {
  const d = new Date(ms + KST_OFFSET_MS);
  return { ymd: `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`, h: d.getUTCHours() };
}

// 'YYYYMMDDHH'(KST) 발표 시각 → ms. 형식이 다르거나, 없는 날짜(13월·2월 30일 — 되돌려 맞추지 않음)거나,
// 시가 06·18이 아니면 null → 확인 불가 (사람 결정 12/6, 검토 R2)
function issueMs(s) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return null;
  const [y, mo, d, h] = [+m[1], +m[2], +m[3], +m[4]];
  if (!ISSUE_HOURS.includes(h)) return null;
  const t = new Date(Date.UTC(y, mo - 1, d, h));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return t.getTime() - KST_OFFSET_MS;
}

function toMs(now, fn) {
  const ms = now instanceof Date ? now.getTime() : NaN;
  if (!Number.isFinite(ms)) throw new Error(`${fn}: 올바른 시각(Date)이 아닙니다`);
  return ms;
}

// PRD 10.4 발표 시각(사람 결정 12/6) — [가장 최근 06·18시 발표, 그 앞 발표]. 앞 것이 아직 안 올라왔으면 두 번째로 부른다
export function stagIssueTimes(now) {
  const ms = toMs(now, 'stagIssueTimes');
  const out = [];
  // 지금 시각부터 한 시간씩 거슬러 06·18시를 두 번 찾는다(최대 24시간)
  for (let t = ms; out.length < 2; t -= HOUR_MS) {
    const { ymd, h } = kstParts(t);
    const code = `${ymd}${pad2(h)}`;
    if (ISSUE_HOURS.includes(h) && !out.includes(code)) out.push(code);
  }
  return out;
}

// PRD 10.4 지금 칸(사람 결정 12/6 A안): 발표 뒤 경과 e시간 → N = max(3, ceil(e/3)·3), e > 78 또는 e < 0이면 null
// 값이 단계 밖이거나 비었으면 null → judge 가산 0 + 화면 "대기정체지수 확인 불가"(PRD 10.4)
export function pickStagnation(item, now) {
  const nowMs = toMs(now, 'pickStagnation');
  const base = issueMs(item?.date);
  if (base == null) return null;
  const e = (nowMs - base) / HOUR_MS;
  if (e < 0 || e > SLOT_MAX_H) return null;
  const n = Math.max(SLOT_STEP_H, Math.ceil(e / SLOT_STEP_H) * SLOT_STEP_H);
  const slot = `h${n}`;
  const raw = item[slot];
  if (typeof raw !== 'string' || !Object.hasOwn(LEVELS, raw)) return null;
  return { value: Number(raw), level: LEVELS[raw], slot, issuedAt: item.date };
}
