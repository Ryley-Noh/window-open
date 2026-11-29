// @fixture tests/fixtures/airkorea_sido.sample.json
// js/api/airkorea.js — 에어코리아 시도별 실시간 측정정보 응답 → 측정소별 등급 (PRD 10.6, 8.4.1, F-REAL)
// 파서만 둔다. 호출(fetch)은 다음 카드에서 js/util/http.js로 한다.
// '나쁨' 판단과 '확인됨'(stationConfirmed)은 js/core/grade.js가 한다. 여기서는 코드 → 한글 변환만 한다.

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
