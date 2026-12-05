// tools/lib/find.js — 위치 미확인 사업장 넓게 찾기 (순수 함수, F-02b 1단계)
// 카드 tasks/F-02b.md 1단계: 인허가 1~5종·영업 상태 전부에서 이름 일치·포함·핵심명·변형·주소 일치로 후보를 모은다.
// 후보 표는 사람이 고르기 위한 것이다. 여기서 매칭을 확정하지 않는다(확정은 2단계 aliases.json, 사람 승인).
// 인허가 레코드는 match.js pickPermit을 거친 허용 필드(PRD 10.2.1)만 받는다. DOM·fetch 없음.
// 카카오 addressSearch 응답은 docs/api-facts.md 9절 ✅ 필드(status, result[].x·y·address_name·address_type·address)만 읽는다.
import { normalizeName, coreName, parseBtpClass, OPERATING_CODE, geocodeQuery } from './match.js';

// 카카오 주소 검색어는 match.js 한 곳에서 만든다(빌드 도구와 같은 함수)
export { geocodeQuery };

// 카드 1단계 — 넓게 찾기 범위: 1~5종(PRD 10.2.1 종별 전체), 영업 상태 전부(휴업·폐업은 표시만)
export const WIDE_MIN_CLASS = 1;
export const WIDE_MAX_CLASS = 5;

// 카드 1단계 — 이름 변형·주소 단서 (카드 고정 목록. 사람이 더할 수 있음)
// variants: 정규화 뒤 인허가 이름에 들어 있으면 "변형"
// allOf: 모든 낱말이 인허가 이름 또는 주소에 있으면 "변형" — 이 항목은 핵심명 비교를 쓰지 않음(핵심명이 너무 짧음)
// addr: 도로명 + 건물번호(없으면 도로명만)가 주소에 있으면 "주소 일치" — 공개 자료 주소(카드 12/5 웹 검색, 참고)
export const SEARCH_HINTS = [
  { tms: '엘에스엠앤엠(주)', variants: ['엘에스니꼬', 'LS니꼬', 'LS-Nikko', '엘에스엠엔엠', 'LSMnM'], addr: [{ road: '산암로', no: '148' }] },
  { tms: '울산 지피에스 주식회사', variants: ['지피에스', 'GPS', '울산GPS'] },
  { tms: '㈜한화온산공장', allOf: ['한화', '온산'] },
  { tms: '주식회사 다원알로이 울산공장', addr: [{ road: '화산1길', no: '30' }] },
  { tms: 'NC울산㈜', addr: [{ road: '용잠로' }] },
];

// 관계 이름과 강한 순서 (정렬용)
export const RELATIONS = ['일치', '포함', '변형', '핵심명', '주소 일치'];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 카드 1단계 — 넓은 후보 풀: 1~5종 + 영업 상태 전부. 종별 해석 불가·이름 빈 레코드는 뺀다
export function widePool(records) {
  return records.filter((r) => {
    const c = parseBtpClass(r.BTP_NM);
    return c != null && c >= WIDE_MIN_CLASS && c <= WIDE_MAX_CLASS && normalizeName(r.BPLC_NM) !== '';
  });
}

// TMS 이름에 맞는 변형·주소 단서 (정규화 이름으로 찾음). 없으면 null
export function hintFor(tmsName) {
  const n = normalizeName(tmsName);
  return SEARCH_HINTS.find((h) => normalizeName(h.tms) === n) || null;
}

// 주소 단서 비교 — 건물번호가 있으면 뒤에 숫자가 이어지지 않아야 같은 번호(148 ≠ 1480)
function addrHit(addr, { road, no }) {
  const re = no
    ? new RegExp(`${escapeRe(road)}\\s*${escapeRe(no)}(?!\\d)`)
    : new RegExp(`${escapeRe(road)}(?!\\d*[가-힣])`); // "용잠로1길"·"용잠로번길"은 다른 도로
  return re.test(String(addr ?? ''));
}

// 한 레코드와 TMS 이름의 관계 목록 (없으면 빈 배열)
export function relationsOf(tmsName, record, hint = hintFor(tmsName)) {
  const tn = normalizeName(tmsName);
  const pn = normalizeName(record.BPLC_NM);
  const rel = [];
  if (!tn || !pn) return rel;
  if (pn === tn) rel.push('일치');
  else if (pn.includes(tn) || tn.includes(pn)) rel.push('포함');

  const addrs = [record.ROAD_NM_ADDR, record.LOTNO_ADDR].map((a) => String(a ?? ''));
  if (hint?.variants?.some((v) => { const nv = normalizeName(v); return nv && pn.includes(nv); })) rel.push('변형');
  if (hint?.allOf?.every((t) => pn.includes(normalizeName(t)) || addrs.some((a) => a.includes(t)))) {
    if (!rel.includes('변형')) rel.push('변형');
  }
  if (!hint?.allOf && !rel.length) {
    const core = coreName(tn);
    if (core && pn.includes(core)) rel.push('핵심명');
  }
  if (hint?.addr?.some((h) => addrs.some((a) => addrHit(a, h)))) rel.push('주소 일치');
  return rel;
}

// 카드 1단계 — 후보 목록: [{ record, relations }], 관계가 강한 순 → 같으면 영업 중 먼저 → 이름순
export function findCandidates(tmsName, records, hint = hintFor(tmsName)) {
  const rank = (rels) => Math.min(...rels.map((r) => RELATIONS.indexOf(r)));
  const open = (r) => (String(r.SALS_STTS_CD ?? '').trim() === OPERATING_CODE ? 0 : 1);
  return widePool(records)
    .map((record) => ({ record, relations: relationsOf(tmsName, record, hint) }))
    .filter((c) => c.relations.length)
    .sort((a, b) => rank(a.relations) - rank(b.relations)
      || open(a.record) - open(b.record)
      || String(a.record.BPLC_NM).localeCompare(String(b.record.BPLC_NM), 'ko'));
}

// 카카오 addressSearch(result, status) 해석 — api-facts 9절 ✅: status "OK", x = 경도·y = 위도(문자열)
// 0건·여러 건 응답 모양은 ❓이므로 status 값에 기대지 않고 "OK + 1건"만 좌표로 쓴다. 나머지는 표시만
export function pickGeocode(result, status) {
  const list = Array.isArray(result) ? result : [];
  if (status !== 'OK' || list.length === 0) return { state: 'none', count: 0 };
  if (list.length > 1) return { state: 'multi', count: list.length };
  const r = list[0];
  const lat = parseFloat(r.y);
  const lng = parseFloat(r.x);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { state: 'none', count: 0 };
  return {
    state: 'ok', lat, lng,
    address_name: r.address_name, address_type: r.address_type,
    ulsan: r.address?.region_1depth_name === '울산',
  };
}
