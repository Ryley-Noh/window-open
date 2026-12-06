// @fixture tests/fixtures/airkorea_sido.sample.json
// js/api/airkorea.js — 에어코리아 시도별 실시간 측정정보 응답 → 측정소별 등급 (PRD 10.6, 8.4.1, F-REAL)
// 호출은 fetchSidoRealtime(F-LIVE) — js/util/http.js를 거친다. 파서는 그대로 쓴다.
// '나쁨' 판단과 '확인됨'(stationConfirmed)은 js/core/grade.js가 한다. 여기서는 코드 → 한글 변환만 한다.

import { getDataGoKr } from '../util/http.js';
import { normalizePmAlarm, normalizeOzone } from '../core/alert.js';

const OK_CODE = '00'; // api-facts 6.1절: response.header.resultCode = "00" (fixture 확인)

// api-facts 6.1절 등급 코드 (V-11). 이 네 문자열만 인정하고 그 밖은 null
const GRADE_NAME = { '1': '좋음', '2': '보통', '3': '나쁨', '4': '매우나쁨' };

// PRD 8.4.1 W-1 6개 항목(Q-12) → 응답 필드. PM은 24시간 기준 *Grade를 쓴다(*Grade1h 아님, F-REAL 결정)
const GRADE_FIELDS = {
  pm10: 'pm10Grade', pm25: 'pm25Grade', o3: 'o3Grade', no2: 'no2Grade', so2: 'so2Grade', co: 'coGrade',
};

// 등급 코드 → 한글. 빈칸·null·숫자형·그 밖의 문자열은 null (V-11, V-22)
function gradeName(raw) {
  return typeof raw === 'string' && Object.hasOwn(GRADE_NAME, raw) ? GRADE_NAME[raw] : null;
}

// PRD 10.6 시도별 실시간 → { [stationName]: { ok: true, grades: { pm10, pm25, o3, no2, so2, co }, time } }
// 측정소 이름은 원문 그대로. 결과 코드가 "00"이 아니면 오류를 던진다(문구 변환은 http.js 몫)
export function parseSidoRealtime(json) {
  const code = json?.response?.header?.resultCode;
  if (code !== OK_CODE) {
    throw new Error(`에어코리아 응답 오류(resultCode ${code}): ${json?.response?.header?.resultMsg ?? ''}`);
  }
  const out = {};
  for (const row of json.response.body?.items ?? []) {
    const grades = {};
    for (const [key, field] of Object.entries(GRADE_FIELDS)) grades[key] = gradeName(row[field]);
    out[row.stationName] = { ok: true, grades, time: row.dataTime ?? null };
  }
  return out;
}

// ---------- 미세먼지 경보·오존 주의보 (F-12, PRD 10.6, 8.4.1) ----------
// 경보 fixture tests/fixtures/airkorea_alarm_2026_pm10.sample.json · airkorea_alarm_empty.sample.json,
// 오존 fixture tests/fixtures/airkorea_ozone_2026.sample.json — api-facts 6.4·6.5절 ✅(2026-12-06)
// 행 → 공통 모양과 "발령 중" 판단은 js/core/alert.js. 여기서는 호출·쪽 넘기기·결과 코드만 본다

const ALARM_PATH = '/B552584/UlfptcaAlarmInqireSvc/getUlfptcaAlarmInfo';
const OZONE_PATH = '/B552584/OzYlwsndOccrrncInforInqireSvc/getOzAdvsryOccrrncInfo';
const PER_PAGE = 100;  // api-facts 6.4: numOfRows=100 한 쪽(사람 결정 12/6 — totalCount 보고 다음 쪽)
const MAX_PAGES = 10;  // 안전 상한(호출 폭주 방지): 1년 전국 발령 건수(2026: 미세먼지 PM10 156, 오존 309)보다 넉넉함

// totalCount 응답 한 쪽 → { total, rows }. 0건은 오류가 아니다(api-facts 6.4: items [] · "00")
function parsePage(json, normalize) {
  const code = json?.response?.header?.resultCode;
  if (code !== OK_CODE) {
    throw new Error(`에어코리아 응답 오류(resultCode ${code}): ${json?.response?.header?.resultMsg ?? ''}`);
  }
  const body = json.response.body ?? {};
  const total = Number(body.totalCount);
  return { total: Number.isFinite(total) ? total : 0, rows: (body.items ?? []).map(normalize) };
}

// PRD 10.6 미세먼지 경보 한 쪽 — itemCode 'PM10'|'PM25'(요청값)
export function parseAlarmPage(json, itemCode) {
  return parsePage(json, (r) => normalizePmAlarm(r, itemCode));
}

// PRD 10.6 오존 주의보 한 쪽
export function parseOzonePage(json) {
  return parsePage(json, normalizeOzone);
}

// 1쪽을 받은 뒤 더 받을 쪽 번호 [2, 3, …]. 상한 MAX_PAGES를 넘으면 오류 — 뒤쪽을 버리고 성공 처리하면
// 잘린 쪽의 울산 발령을 놓쳐 "발령 없음"이 되므로, 전체 실패(→ "경보 정보 확인 불가")로 둔다(검토 R1, 사람 결정 12/6)
export function restPages(total, perPage) {
  if (!Number.isFinite(total) || total <= perPage) return [];
  const last = Math.ceil(total / perPage);
  if (last > MAX_PAGES) throw new Error(`에어코리아: 받을 쪽이 ${last}쪽으로 상한 ${MAX_PAGES}쪽을 넘어요`);
  return Array.from({ length: last - 1 }, (_, i) => i + 2);
}

// 한 쪽 호출. 0건이면 http.js가 'empty'로 던지므로 빈 쪽으로 바꾼다(발령 없음은 정상)
async function fetchPage(path, params, pageNo, label, parse) {
  try {
    const { json } = await getDataGoKr(path, { ...params, returnType: 'json', numOfRows: PER_PAGE, pageNo },
      { label, okCodes: [OK_CODE], itemsOf: (j) => j?.response?.body?.items });
    return parse(json);
  } catch (e) {
    if (e?.kind === 'empty') return { total: 0, rows: [] };
    throw e;
  }
}

// 모든 쪽 → 행 목록. 한 쪽이라도 실패하면 전체 실패(→ 경보 확인 불가, PRD 8.4.1)
async function fetchAllPages(path, params, label, parse) {
  const first = await fetchPage(path, params, 1, label, parse);
  const rest = await Promise.all(restPages(first.total, PER_PAGE).map((p) => fetchPage(path, params, p, label, parse)));
  return [first, ...rest].flatMap((pg) => pg.rows);
}

// PRD 10.6 미세먼지 경보 발령 현황(조회 연도·항목) → 공통 모양 행 목록
// TODO(V-11): itemCode=PM25 응답 모양 확인 필요(api-facts 6.4 ❓) — 확인 방법: tools/air-probe.html "경보 — 2026 PM2.5" 줄을
// tests/fixtures/airkorea_alarm_2026_pm25.sample.json으로 저장. 그 전까지 PM10(✅)과 같은 모양으로 보고 같은 파서를 쓴다(사람 결정 12/6)
export function fetchAlarms({ year, itemCode }) {
  return fetchAllPages(ALARM_PATH, { year, itemCode }, '미세먼지 경보', (j) => parseAlarmPage(j, itemCode));
}

// PRD 10.6 오존 주의보 발생정보(조회 연도) → 공통 모양 행 목록
export function fetchOzoneAlerts({ year }) {
  return fetchAllPages(OZONE_PATH, { year }, '오존 주의보', parseOzonePage);
}

// PRD 10.6 시도별 실시간 호출 — 요청 파라미터는 api-facts 6절(✅ getCtprvnRltmMesureDnsty, ver 1.3)
export async function fetchSidoRealtime({ sidoName }) {
  const { json } = await getDataGoKr('/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty', {
    sidoName, returnType: 'json', numOfRows: 100, pageNo: 1, ver: '1.3',
  }, { label: '측정소', okCodes: [OK_CODE], itemsOf: (j) => j?.response?.body?.items });
  return parseSidoRealtime(json);
}
