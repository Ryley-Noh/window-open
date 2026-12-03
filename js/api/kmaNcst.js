// @fixture tests/fixtures/kma_ncst.sample.json
// js/api/kmaNcst.js — 기상청 초단기실황 응답 → 바람 { vec, wsd } (PRD 10.3, F-REAL)
// 호출은 fetchNcst(F-LIVE) — js/util/http.js를 거친다. 파서는 그대로 쓴다.
// VEC는 바람이 불어오는 방향이다. 풍하 방향 D = (VEC + 180) mod 360은 judge()/zone.js가 계산한다.

import { getDataGoKr } from '../util/http.js';
import { kmaBaseTimes } from '../core/kmaTime.js';

const OK_CODE = '00'; // api-facts 2절: response.header.resultCode = "00" (fixture 확인)

// 문자열 전체가 숫자일 때만 숫자, 아니면 null (obsrValue는 문자열 — api-facts 2절)
function toNum(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) ? v : null;
}

// PRD 10.3 초단기실황 응답 → { vec, wsd, baseDate, baseTime, nx, ny }
// 결과 코드가 "00"이 아니면 오류를 던진다(문구 변환은 http.js 몫). VEC·WSD가 없거나 숫자가 아니면 null
// TODO(V-9 다음 카드): 결측 표기(큰 음수 등)는 api-facts ❓ — 확인 방법: 기술문서
export function parseNcst(json) {
  const code = json?.response?.header?.resultCode;
  if (code !== OK_CODE) {
    throw new Error(`기상청 초단기실황 응답 오류(resultCode ${code}): ${json?.response?.header?.resultMsg ?? ''}`);
  }
  const rows = json.response.body?.items?.item ?? [];
  const pick = (cat) => rows.find((r) => r.category === cat);
  const vecRow = pick('VEC');
  const wsdRow = pick('WSD');
  const any = vecRow ?? wsdRow ?? rows[0];
  return {
    vec: toNum(vecRow?.obsrValue),
    wsd: toNum(wsdRow?.obsrValue),
    baseDate: any?.baseDate ?? null,
    baseTime: any?.baseTime ?? null,
    nx: any?.nx ?? null,
    ny: any?.ny ?? null,
  };
}

// PRD 10.3 — 1시간 전 정시로 다시 부를지 (12/03 사람 결정 S1-B):
// 받은 행 0, 또는 JSON resultCode 오류 중 22(한도)·30(미등록 키)이 아닌 것. xml·네트워크·시간 초과·http·parse는 다시 부르지 않는다
// TODO(V 번호 미정 — api-facts 2절 "base_time 제공 시각 ❓"): 발표 전 기상청 응답 모양(0건인지, 어떤 resultCode인지)
//   확인 방법: 정시 직후(HH:00~HH:10) 실제 호출 1회. 확인되면 그 코드만 남기도록 좁힌다
const NO_RETRY_CODES = new Set(['22', '30']);
export function shouldTryEarlierBase(err) {
  if (err?.kind === 'empty') return true;
  return err?.kind === 'resultCode' && !NO_RETRY_CODES.has(err.code);
}

// PRD 10.3 초단기실황 호출 — 요청 파라미터는 api-facts 2절(📄, 2026-12-03 호출 ✅)
// base_time: 이전 정시 → 자료가 없으면(shouldTryEarlierBase) 1시간 전 정시 1회 (PRD 10.3 base_time 규칙, 제공 시각 ❓). 같은 요청 반복은 하지 않는다
export async function fetchNcst({ nx, ny, now }) {
  let lastErr = null;
  for (const { baseDate, baseTime } of kmaBaseTimes(now).ncst) {
    try {
      const { json } = await getDataGoKr('/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst', {
        pageNo: 1, numOfRows: 20, dataType: 'JSON', base_date: baseDate, base_time: baseTime, nx, ny,
      }, { label: '바람', okCodes: [OK_CODE], itemsOf: (j) => j?.response?.body?.items?.item });
      return parseNcst(json);
    } catch (e) {
      if (!shouldTryEarlierBase(e)) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}
