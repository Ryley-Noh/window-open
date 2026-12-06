// @fixture tests/fixtures/kma_life_stag_namgu.sample.json
// js/api/kmaLifeIndex.js — 기상청 생활기상지수 V5 대기정체지수 호출·응답 → item (F-13, PRD 10.4)
// 요청·응답은 docs/api-facts.md 4절 ✅(2026-12-06)만 쓴다: getAirDiffusionIdxV5, areaNo·time, response.body.items.item[0]
// 발표 시각 고르기·지금 칸·단계는 js/core/stagnation.js가 한다. 여기서는 호출과 item 꺼내기만 한다
import { getDataGoKr } from '../util/http.js';

const PATH = '/1360000/LivingWthrIdxServiceV5/getAirDiffusionIdxV5';
const OK_CODE = '00'; // api-facts 4절: 정상 "00", 없는 코드 "01"(APPLICATION_ERROR)
const itemsOf = (j) => j?.response?.body?.items?.item;

// PRD 10.4 응답 → item 1개. 결과 코드가 "00"이 아니거나 행이 없으면 오류(→ 가산 0 + 확인 불가)
export function parseLifeIndex(json) {
  const code = json?.response?.header?.resultCode;
  if (code !== OK_CODE) throw new Error(`생활기상지수 응답 오류(resultCode ${code}): ${json?.response?.header?.resultMsg ?? ''}`);
  const item = itemsOf(json)?.[0];
  if (!item) throw new Error('생활기상지수: 받은 자료가 0건이에요');
  return item;
}

// PRD 10.4 호출 — issueTimes = core stagIssueTimes(now) 결과. 앞 발표가 아직 없으면(오류) 다음 발표로 한 번 더(사람 결정 12/6)
export async function fetchStagnationItem({ areaNo, issueTimes }) {
  let lastError = null;
  for (const time of issueTimes) {
    try {
      const { json } = await getDataGoKr(PATH, {
        pageNo: 1, numOfRows: 10, dataType: 'JSON', areaNo, time,
      }, { label: '대기정체지수', okCodes: [OK_CODE], itemsOf });
      return parseLifeIndex(json);
    } catch (e) {
      lastError = e;
      if (e?.kind === 'noKey' || e?.kind === 'config') break; // 키·설정 문제는 다시 불러도 같다
    }
  }
  throw lastError ?? new Error('대기정체지수: 발표 시각이 없어요');
}
