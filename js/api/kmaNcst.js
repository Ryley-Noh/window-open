// @fixture tests/fixtures/kma_ncst.sample.json
// js/api/kmaNcst.js — 기상청 초단기실황 응답 → 바람 { vec, wsd } (PRD 10.3, F-REAL)
// 파서만 둔다. 호출(fetch)은 다음 카드에서 js/util/http.js로 한다.
// VEC는 바람이 불어오는 방향이다. 풍하 방향 D = (VEC + 180) mod 360은 judge()/zone.js가 계산한다.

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
