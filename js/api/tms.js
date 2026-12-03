// @fixture tests/fixtures/tms_ulsan.sample.json
// js/api/tms.js — 한국환경공단 굴뚝 TMS 실시간 호출 → 사업장별 배출 수준 (PRD 10.1, F-LIVE)
// 요청은 api-facts 1절(✅): B552584/cleansys/rltmMesureResult, areaNm·type=json. 응답 → 내부 형식은 core/tmsParse.js 그대로
import { getDataGoKr } from '../util/http.js';
import { parseTms } from '../core/tmsParse.js';

const PATH = '/B552584/cleansys/rltmMesureResult';

// PRD 10.1 — { facilities: parseTms 결과, measuredAt: 가장 늦은 mesure_dt("YYYY-MM-DD HH:mm") | null }
// 정상 resultCode "0", totalCount가 없을 수 있어 0건은 받은 행 수로 판단(api-facts 1절, http.js가 처리)
export async function fetchTms({ areaNm }) {
  const { items } = await getDataGoKr(PATH, { areaNm, type: 'json' }, {
    label: '굴뚝', okCodes: ['0'], itemsOf: (j) => j?.response?.body?.items,
  });
  const facilities = parseTms(items);
  const measuredAt = facilities.reduce((t, f) => (f.latestTime != null && (t == null || f.latestTime > t) ? f.latestTime : t), null);
  return { facilities, measuredAt };
}
