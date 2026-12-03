// @fixture tests/fixtures/kma_fcst.sample.json
// js/api/kmaFcst.js — 기상청 초단기예보(getUltraSrtFcst) 응답 → 하늘상태 { sky } (PRD 10.3.1, F-07 SKY 묶음)
// 호출은 fetchFcstSky(F-LIVE) — js/util/http.js를 거친다. 파서는 그대로 쓴다.
// SKY 코드 해석(1 맑음 / 3 구름많음 / 4 흐림)과 안정도 산정은 js/core/stability.js가 맡는다.
// 2(구름조금) 같은 값도 숫자 그대로 넘긴다 — 1·3·4 밖이면 pgClass가 null → v0.4 φ 폴백(F-07 S-1 A, Q-c)

import { getDataGoKr } from '../util/http.js';
import { kmaBaseTimes } from '../core/kmaTime.js';

const OK_CODE = '00'; // api-facts 3절: response.header.resultCode = "00" (fixture 확인)

// 문자열 전체가 숫자일 때만 숫자, 아니면 null (fcstValue는 문자열 — api-facts 3절)
function toNum(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

// fcstDate(YYYYMMDD) + fcstTime(HHmm) → 12자리 문자열. 문자열 비교로 시각 순서가 된다(api-facts 3절)
const fcstKey = (r) => `${r.fcstDate ?? ''}${r.fcstTime ?? ''}`;

// PRD 10.3.1 초단기예보 응답 → { sky, fcstDate, fcstTime, baseDate, baseTime, nx, ny }
// sky = category "SKY" 행 중 첫 예보 시각(fcstDate+fcstTime 최솟값)의 값. 행은 category별로 묶여 오므로 배열 순서에 기대지 않는다
// 결과 코드가 "00"이 아니면 오류를 던진다(문구 변환은 http.js 몫). SKY 행이 없거나 값이 숫자가 아니면 sky null
// TODO(V-19): 결측 표기는 api-facts 3절 ❓ — 확인 방법: 활용가이드. 지금은 숫자가 아니면 null, 1·3·4 밖은 pgClass가 걸러 냄
export function parseFcstSky(json) {
  const code = json?.response?.header?.resultCode;
  if (code !== OK_CODE) {
    throw new Error(`기상청 초단기예보 응답 오류(resultCode ${code}): ${json?.response?.header?.resultMsg ?? ''}`);
  }
  const items = json.response.body?.items?.item;
  const rows = Array.isArray(items) ? items : [];
  const first = rows
    .filter((r) => r.category === 'SKY')
    .reduce((best, r) => (best == null || fcstKey(r) < fcstKey(best) ? r : best), null);
  const any = first ?? rows[0];
  return {
    sky: toNum(first?.fcstValue),
    fcstDate: first?.fcstDate ?? null,
    fcstTime: first?.fcstTime ?? null,
    baseDate: any?.baseDate ?? null,
    baseTime: any?.baseTime ?? null,
    nx: any?.nx ?? null,
    ny: any?.ny ?? null,
  };
}

// PRD 10.3.1 초단기예보 호출 — 요청 파라미터는 api-facts 3절(✅). base_time = 1시간 전 HH30(✅)
// numOfRows=100: 60이면 잘려 SKY가 빠질 수 있음, 2026-12-03 호출에서 totalCount 66 = 받은 행 66(사람 결정)
export async function fetchFcstSky({ nx, ny, now }) {
  const { baseDate, baseTime } = kmaBaseTimes(now).fcst;
  const { json } = await getDataGoKr('/1360000/VilageFcstInfoService_2.0/getUltraSrtFcst', {
    pageNo: 1, numOfRows: 100, dataType: 'JSON', base_date: baseDate, base_time: baseTime, nx, ny,
  }, { label: '하늘상태', okCodes: [OK_CODE], itemsOf: (j) => j?.response?.body?.items?.item });
  return parseFcstSky(json);
}
