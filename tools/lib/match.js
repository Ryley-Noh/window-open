// tools/lib/match.js — TMS 사업장명 ↔ 인허가(15154973) 이름 매칭 (순수 함수, F-02)
// PRD 10.2.3 규칙 1~5, 10.2.4 등급·도형(이번 카드 간이판: B 원만), 10.2.5 대형 단지 탐지(목록만)
// DOM·fetch 없음. 빌드 도구(tools/build-facilities.js)와 테스트(tests/unit/match.test.mjs)가 같이 쓴다.
// 인허가 레코드는 PRD 10.2.1 필드명 그대로 다룬다. BRNO·TELNO는 pickPermit에서 버리고 어디에도 쓰지 않는다.
import { haversineKm } from '../../js/core/geo.js';

// ---------- 상수 (근거: PRD) ----------

// PRD 10.2.1 사용할 응답 항목 — 이 밖의 필드(BRNO·TELNO 등)는 읽자마자 버린다(13장 개인정보)
export const PERMIT_FIELDS = [
  'BPLC_NM', 'ROAD_NM_ADDR', 'LOTNO_ADDR', 'CRD_INFO_X', 'CRD_INFO_Y',
  'SALS_STTS_CD', 'SALS_STTS_NM', 'BTP_NM', 'TPBIZ_SE_NM', 'MNG_NO',
];

// PRD 10.2.3 규칙 1 — 법인 표기 제거 대상
export const CORP_TOKENS = ['주식회사', '(주)', '㈜', '(유)'];

// PRD 10.2.3 규칙 1 — 영문→한글 대응 (PRD 표에 적힌 것만. 추가는 사람 확인 후)
// 앞뒤가 다른 영문자가 아닐 때만 바꾼다(예: "CLX"의 "LX"는 바꾸지 않음)
export const LATIN_TO_HANGUL = [
  ['P&P', '피앤피'],
  ['SK', '에스케이'],
  ['GS', '지에스'],
  ['LS', '엘에스'],
  ['HD', '에이치디'],
  ['LG', '엘지'],
  ['LX', '엘엑스'],
];

// PRD 10.2.3 규칙 2 — 후보 제한: 영업 중(SALS_STTS_CD "01") + 1~3종, 없으면 4종까지 넓혀 재검색
export const OPERATING_CODE = '01';
export const MIN_CLASS = 1;
export const MAX_CLASS = 3;
export const WIDENED_MAX_CLASS = 4;
// PRD 10.2.3 별칭표 — 4종 레코드와 잇는 별칭(㈜에너지울산)이 있으므로 별칭은 1~4종에서 찾는다
export const ALIAS_MAX_CLASS = 4;

// PRD 10.2.3 규칙 3 — 핵심명: 공장명 접미어 제거 (정규화된 이름 끝의 "(울산|온산)N공장"·"사업장")
export const FACTORY_SUFFIX_RE = /(울산|온산)?\d*(공장|사업장)$/;

// PRD 10.2.3 규칙 3 — 유사도(바이그램, 다이스 계수) 하한
export const FUZZY_THRESHOLD = 0.75;

// PRD 10.2.4 B 등급 — 출처 하나뿐: 원 r = 1km (가정)
export const B_RADIUS_KM = 1;
export const PERMIT_SOURCE = 'permit:15154973';
// PRD 10.2.7 source 표기 — 카카오 주소 검색 좌표 (F-02b)
export const KAKAO_SOURCE = 'kakao:address';

// PRD 10.2.5 대형 단지 기준(가정): ① 대표 좌표 0.5km 이내 공유 2곳 이상 ② 배출구 20개 이상
export const COMPLEX_RADIUS_KM = 0.5;
export const COMPLEX_MIN_STACKS = 20;

// 확인 필요 목록에 보여 줄 주소 앞부분 낱말 수 (시·구·도로명 정도 — 보고서 표시용)
export const ADDR_HEAD_TOKENS = 3;

// ---------- 정규화 ----------

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// PRD 10.2.3 규칙 1 — 법인 표기·공백·괄호·구두점 제거, 영문→한글, "제N공장"→"N공장"
export function normalizeName(name) {
  let s = String(name ?? '');
  for (const t of CORP_TOKENS) s = s.split(t).join('');
  s = s.toUpperCase();
  for (const [en, ko] of LATIN_TO_HANGUL) {
    s = s.replace(new RegExp(`(?<![A-Z])${escapeRe(en)}(?![A-Z])`, 'g'), ko);
  }
  s = s.replace(/[^가-힣A-Z0-9]/g, '');
  s = s.replace(/제(\d+)공장/g, '$1공장');
  return s;
}

// PRD 10.2.3 규칙 3 — 핵심명(공장명 접미어 제거). 입력은 정규화된 이름
export function coreName(normalized) {
  return normalized.replace(FACTORY_SUFFIX_RE, '');
}

// PRD 10.2.3 규칙 4 — 공장 번호(정규화된 이름의 마지막 "N공장"). 없으면 null
export function factoryNo(normalized) {
  const all = [...normalized.matchAll(/(\d+)공장/g)];
  return all.length ? Number(all[all.length - 1][1]) : null;
}

// PRD 10.2.3 규칙 3 — 바이그램 유사도(다이스 계수, 0~1)
export function bigramSimilarity(a, b) {
  if (a === b) return a.length ? 1 : 0;
  const grams = (s) => {
    const m = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) || 0) + 1);
    }
    return m;
  };
  const ga = grams(a);
  const gb = grams(b);
  const total = Math.max(a.length - 1, 0) + Math.max(b.length - 1, 0);
  if (!total) return 0;
  let common = 0;
  for (const [g, n] of ga) common += Math.min(n, gb.get(g) || 0);
  return (2 * common) / total;
}

// PRD 10.2.3 규칙 4 — 이름이 더 길게 일치하는 것: 가장 긴 공통 부분 문자열 길이
function longestCommonSubstring(a, b) {
  let best = 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = tmp;
    }
  }
  return best;
}

// ---------- 인허가 레코드 ----------

// PRD 10.2.1·13장 — 허용 필드만 남긴 사본 (BRNO·TELNO 등은 여기서 버린다)
export function pickPermit(raw) {
  const out = {};
  for (const k of PERMIT_FIELDS) out[k] = raw?.[k] ?? '';
  return out;
}

// PRD 10.2.1 BTP_NM(종별 1~5종) — 값 형식은 기술문서에 없어 "N종"의 숫자만 읽는다. 해석 불가면 null
export function parseBtpClass(btp) {
  const m = /([1-5])\s*종/.exec(String(btp ?? ''));
  return m ? Number(m[1]) : null;
}

// PRD 10.2.1 좌표 CRD_INFO_X·Y (EPSG:5174, 문자열) → 숫자. 없거나 숫자가 아니면 null
export function permitXY(r) {
  const x = parseFloat(r?.CRD_INFO_X);
  const y = parseFloat(r?.CRD_INFO_Y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

// PRD 10.2.3 규칙 2 — 영업 중 + MIN_CLASS~maxClass 종
export function candidatePool(records, maxClass = MAX_CLASS) {
  return records.filter((r) => {
    if (String(r.SALS_STTS_CD ?? '').trim() !== OPERATING_CODE) return false;
    const c = parseBtpClass(r.BTP_NM);
    return c != null && c >= MIN_CLASS && c <= maxClass && normalizeName(r.BPLC_NM) !== '';
  });
}

// 확인 필요 목록용 후보 요약 — 이름·종별·주소 앞부분만 (사용자 결정 2026-11-29)
export function summarizeCandidate(r) {
  const addr = String(r.ROAD_NM_ADDR || r.LOTNO_ADDR || '').trim();
  return {
    name: r.BPLC_NM,
    btp: r.BTP_NM,
    addr_head: addr.split(/\s+/).slice(0, ADDR_HEAD_TOKENS).join(' '),
  };
}

// 카카오 주소 검색어 — 도로명 주소 우선, 없으면 지번 주소 (F-02b)
export function geocodeQuery(record) {
  return String(record?.ROAD_NM_ADDR || '').trim() || String(record?.LOTNO_ADDR || '').trim();
}

// F-02b — 주소(도로명·지번)에 text가 들어 있는지. 공백은 하나로 맞추고, 끝이 숫자면 뒤에 숫자가 이어지지 않아야 함(사평로 2 ≠ 사평로 20)
export function addrHasText(record, text) {
  const squash = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const t = squash(text);
  if (!t) return false;
  const re = new RegExp(`${escapeRe(t)}${/\d$/.test(t) ? '(?!\\d)' : ''}`);
  return [record?.ROAD_NM_ADDR, record?.LOTNO_ADDR].some((a) => re.test(squash(a)));
}

// ---------- 매칭 ----------

// PRD 10.2.3 규칙 4 — 공장 번호 → 더 길게 일치 → 같은 좌표면 합침 → 그래도 여러 개면 null(확인 필요)
function resolveCandidates(tmsNorm, cands) {
  let list = cands;
  const no = factoryNo(tmsNorm);
  if (list.length > 1 && no != null) {
    const same = list.filter((r) => factoryNo(normalizeName(r.BPLC_NM)) === no);
    if (same.length) list = same;
  }
  if (list.length > 1) {
    const scored = list.map((r) => [r, longestCommonSubstring(tmsNorm, normalizeName(r.BPLC_NM))]);
    const best = Math.max(...scored.map(([, s]) => s));
    list = scored.filter(([, s]) => s === best).map(([r]) => r);
  }
  if (list.length > 1) {
    const keys = new Set(list.map((r) => {
      const xy = permitXY(r);
      return xy ? `${xy.x},${xy.y}` : null;
    }));
    if (keys.size === 1 && !keys.has(null)) return { permit: list[0], candidates: list };
  }
  return { permit: list.length === 1 ? list[0] : null, candidates: list };
}

// PRD 10.2.3 규칙 3 — 일치 → 포함 → 핵심명 → 유사도 순으로 첫 번째로 후보가 나온 단계
function findStage(tmsNorm, pool) {
  const named = pool.map((r) => [r, normalizeName(r.BPLC_NM)]);
  const exact = named.filter(([, n]) => n === tmsNorm);
  if (exact.length) return ['exact', exact.map(([r]) => r)];
  const contain = named.filter(([, n]) => tmsNorm.includes(n) || n.includes(tmsNorm));
  if (contain.length) return ['contain', contain.map(([r]) => r)];
  const core = coreName(tmsNorm);
  if (core) {
    const hit = named.filter(([, n]) => coreName(n) === core);
    if (hit.length) return ['core', hit.map(([r]) => r)];
  }
  const fuzzy = named
    .map(([r, n]) => [r, bigramSimilarity(tmsNorm, n)])
    .filter(([, s]) => s >= FUZZY_THRESHOLD)
    .sort((a, b) => b[1] - a[1]);
  if (fuzzy.length) return ['fuzzy', fuzzy.map(([r]) => r)];
  return null;
}

// PRD 10.2.3 규칙 1~5 — TMS 사업장 하나 매칭
// 반환: { tms_name, status: 'matched'|'review'|'unmatched', method, permit, candidates, widened, reason }
export function matchFacility(tmsName, records, aliases = []) {
  const tmsNorm = normalizeName(tmsName);
  const base = { tms_name: tmsName, status: 'unmatched', method: null, permit: null, candidates: [], widened: false, reason: '' };
  if (!tmsNorm) return { ...base, reason: '이름이 비어 있음' };

  // 규칙 5 — 별칭이 있으면 1~4보다 먼저
  const alias = aliases.find((a) => normalizeName(a.tms_name) === tmsNorm);
  if (alias) {
    const target = normalizeName(alias.permit_name);
    let hits = candidatePool(records, ALIAS_MAX_CLASS).filter((r) => normalizeName(r.BPLC_NM) === target);
    // F-02b — 같은 이름이 여러 건이면 사람이 고른 주소(permit_addr)로 하나만 남긴다. 맞는 주소가 없으면 매칭하지 않는다
    if (alias.permit_addr) hits = hits.filter((r) => addrHasText(r, alias.permit_addr));
    if (!hits.length) return { ...base, method: alias.method, reason: `별칭 대상 "${alias.permit_name}"${alias.permit_addr ? `(주소 "${alias.permit_addr}")` : ''}이(가) 후보(영업 중·1~${ALIAS_MAX_CLASS}종)에 없음` };
    const { permit, candidates } = resolveCandidates(tmsNorm, hits);
    const widened = permit ? parseBtpClass(permit.BTP_NM) > MAX_CLASS : false;
    return permit
      ? { ...base, status: 'matched', method: alias.method, permit, candidates, widened, reason: alias.reason || '' }
      : { ...base, status: 'review', method: alias.method, candidates, reason: '별칭 대상 후보 여러 개' };
  }

  // 규칙 2 — 1~3종에서 먼저, 없으면 4종까지
  for (const maxClass of [MAX_CLASS, WIDENED_MAX_CLASS]) {
    const stage = findStage(tmsNorm, candidatePool(records, maxClass));
    if (!stage) continue;
    const [method, hits] = stage;
    const widened = maxClass > MAX_CLASS;
    // PRD 10.2.4 — 유사도 매칭은 "검토"(사람 확인 전 판정 제외)
    if (method === 'fuzzy') return { ...base, status: 'review', method, candidates: hits, widened, reason: '유사도 매칭' };
    const { permit, candidates } = resolveCandidates(tmsNorm, hits);
    return permit
      ? { ...base, status: 'matched', method, permit, candidates, widened }
      : { ...base, status: 'review', method, candidates, widened, reason: '후보 여러 개' };
  }
  return { ...base, reason: `후보(영업 중·1~${WIDENED_MAX_CLASS}종)에서 찾지 못함` };
}

// 여러 사업장 매칭
export function matchAll(tmsNames, records, aliases = []) {
  return tmsNames.map((n) => matchFacility(n, records, aliases));
}

// ---------- 결과 레코드 ----------

// F-02b — 카카오 주소 좌표 계획. locations: data/locations.json의 항목(사람 승인)
// 인허가 좌표가 있으면 null(인허가 우선). 공개 주소 항목이 있으면 그 주소, 없으면 매칭된 인허가의 주소.
// 반환: { query, kind: 'manual-address'|'permit-address', entry } 또는 null(조회 안 함)
export function locationPlan(tmsName, result, locations = []) {
  if (result.status === 'matched' && permitXY(result.permit)) return null;
  const entry = findLocation(tmsName, locations);
  if (entry) {
    const q = String(entry.address ?? '').trim();
    return q ? { query: q, kind: 'manual-address', entry } : null;
  }
  if (result.status !== 'matched') return null;
  const q = geocodeQuery(result.permit);
  return q ? { query: q, kind: 'permit-address', entry: null } : null;
}

function findLocation(tmsName, locations) {
  const n = normalizeName(tmsName);
  return (locations || []).find((l) => normalizeName(l.tms_name) === n) || null;
}

// PRD 10.2.7 구조 + 10.2.4 간이판: 매칭 + 좌표 → B 원(r 1km), 그 밖은 unknown(shapes 없음, 판정 제외)
// latlng: build 도구가 EPSG:5174 → WGS84로 바꾼 { lat, lng } 또는 null
// geo(F-02b): 인허가 좌표가 없을 때 카카오 주소 좌표 { plan, lat, lng } — "OK + 1건"일 때만 넘긴다. 아니면 null
// locations(F-02b): 공개 주소가 없어 unknown으로 남는 곳의 사유(note)를 찾는 데 쓴다
export function toFacilityRecord(tmsName, result, latlng, geo = null, locations = []) {
  const rec = {
    tms_name: tmsName,
    match: null,
    grade: 'unknown',
    shapes: [],
    source: [PERMIT_SOURCE], // 매칭 실패여도 시도한 출처를 적는다(빈 배열 금지)
    stack_split: 'unknown',
    note: '',
  };
  const matched = result.status === 'matched';
  if (matched) {
    rec.match = { permit_name: result.permit.BPLC_NM, method: result.method };
    if (latlng && Number.isFinite(latlng.lat) && Number.isFinite(latlng.lng)) {
      rec.grade = 'B';
      rec.shapes = [{ type: 'circle', lat: latlng.lat, lng: latlng.lng, r_km: B_RADIUS_KM, origin: 'permit' }];
      if (result.widened) rec.note = '4종 확장 매칭';
      return rec;
    }
    rec.note = '인허가 좌표 없음(주소만)';
  } else if (result.status === 'review') {
    const why = result.method === 'fuzzy' ? '유사도 매칭' : '후보 여러 개';
    rec.note = `확인 필요(${why}) — 사람 확인 전 판정 제외(PRD 10.2.4 검토)`;
  } else {
    rec.note = `미매칭 — ${result.reason || '인허가 후보 없음'}`;
  }

  // F-02b — 카카오 주소 좌표로 B(r 1km). 인허가 매칭이 없으면 match는 null, 출처는 카카오 + 사람 확인 근거
  if (geo?.plan && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)) {
    const manual = geo.plan.kind === 'manual-address';
    rec.grade = 'B';
    rec.shapes = [{ type: 'circle', lat: geo.lat, lng: geo.lng, r_km: B_RADIUS_KM, origin: 'kakao' }];
    rec.source = [...(matched ? [PERMIT_SOURCE] : []), KAKAO_SOURCE, ...(manual && geo.plan.entry?.manual ? [`manual:${geo.plan.entry.manual}`] : [])];
    rec.note = manual
      ? `${geo.plan.entry?.note || '공개 주소'} — 카카오 주소 좌표(${geo.plan.query})`
      : `인허가 좌표 없음 — 인허가 주소를 카카오 주소 좌표로(${geo.plan.query})`;
    return rec;
  }
  const entry = findLocation(tmsName, locations);
  if (entry?.note) rec.note = `${rec.note} · ${entry.note}${entry.address ? ' — 카카오 주소 좌표 못 얻음' : ''}`;
  return rec;
}

// ---------- 위치 신뢰 등급 후보 (F-02c 1단계) ----------

// PRD 10.2.4 (가정 값) — A: 두 출처 1km 이내, r = √(용지면적/π) 없으면 0.5km, 상한 1.5km / 검토: 2km 이상(사람 확인 12/5)
export const A_AGREE_KM = 1;
export const REVIEW_KM = 2;
export const A_DEFAULT_RADIUS_KM = 0.5;
export const MAX_RADIUS_KM = 1.5;

// PRD 10.2.4 — 두 출처 거리(km) → { grade: 'A'|'B'|'review', r_km, reason }. areaM2: 용지면적(m², 없으면 null)
export function gradeByDistance(distKm, { areaM2 = null } = {}) {
  if (distKm <= A_AGREE_KM) {
    const hasArea = Number.isFinite(areaM2) && areaM2 > 0;
    const r = hasArea ? Math.min(Math.sqrt(areaM2 / Math.PI) / 1000, MAX_RADIUS_KM) : A_DEFAULT_RADIUS_KM;
    return { grade: 'A', r_km: r, reason: hasArea ? '두 출처 1km 이내 · 용지면적 반경' : '두 출처 1km 이내 · 용지면적 없음' };
  }
  if (distKm < REVIEW_KM) return { grade: 'B', r_km: B_RADIUS_KM, reason: '두 출처 1~2km 차이' };
  return { grade: 'review', r_km: null, reason: '두 출처 2km 이상 차이 — 사람 확인(빌드 멈춤)' };
}

// PRD 10.2.4 — 인허가 좌표 ↔ 카카오 주소 좌표로 등급 후보
// permitLatLng: 인허가 좌표(WGS84) 또는 null(카카오로만 위치를 얻은 곳 — 출처 하나)
// geo: find.js pickGeocode 반환값({ state, count, lat, lng, ulsan }) 또는 null(조회 못 함). "OK + 1건 + 울산"만 쓴다
// complex: 대형 단지(PRD 10.2.5) — 등급만 기록하고 도형은 F-27 규칙 그대로(keepShape, 원 대체 r 1km)
// 반환: { grade, r_km, dist_m(없으면 null), reason, keepShape }
export function gradeCandidate({ permitLatLng = null, geo = null, areaM2 = null, complex = false } = {}) {
  const keep = (g) => ({ ...g, keepShape: complex, r_km: complex && g.r_km != null ? B_RADIUS_KM : g.r_km });
  const stayB = (reason) => keep({ grade: 'B', r_km: B_RADIUS_KM, dist_m: null, reason });
  if (!permitLatLng) return stayB('출처 하나(인허가 좌표 없음) — B 그대로');
  if (!geo) return stayB('카카오 조회 못 함 — B 그대로');
  // 검토 R2(12/6): pickGeocode가 ok면 1건을 보장하지만, 단독 호출에서도 count가 1이 아니면 거리로 쓰지 않는다
  if (geo.state === 'multi' || (geo.state === 'ok' && geo.count != null && geo.count !== 1)) return stayB(`카카오 여러 건(${geo.count}) — B 그대로`);
  if (geo.state !== 'ok' || !Number.isFinite(geo.lat) || !Number.isFinite(geo.lng)) {
    return stayB(`카카오 0건${geo.error ? `(${geo.error})` : ''} — B 그대로`);
  }
  if (!geo.ulsan) return stayB('카카오 결과 울산 밖 — B 그대로');
  const distKm = haversineKm(permitLatLng, geo);
  const g = gradeByDistance(distKm, { areaM2 });
  return keep({ ...g, dist_m: distKm * 1000 });
}

// F-02c 2단계 — 등급 후보를 facilities 레코드에 반영(새 객체, 입력은 그대로)
// 인허가 원(origin permit)만 바꾼다: A → r 후보(0.5km, 대형 단지는 1km 그대로) / 거리 비교가 됐으면 source에 kakao:address
// 검토(2km 이상)는 사람 확인 전이라 B·r 1km 그대로 두고 note만 남긴다. 카카오로만 위치를 얻은 곳·unknown은 그대로
export function applyGrade(rec, cand) {
  const circle = rec?.shapes?.[0];
  if (!cand || rec.grade === 'unknown' || circle?.type !== 'circle' || circle.origin !== 'permit') return rec;
  const out = { ...rec, shapes: rec.shapes.map((s) => ({ ...s })), source: [...rec.source] };
  const d = cand.dist_m != null ? `${Math.round(cand.dist_m)}m` : null;
  if (d && !out.source.includes(KAKAO_SOURCE)) out.source.push(KAKAO_SOURCE);
  let note;
  if (cand.grade === 'A' || cand.grade === 'B') {
    out.grade = cand.grade;
    out.shapes[0].r_km = cand.r_km;
    note = d ? `${cand.grade} — 인허가·카카오 주소 좌표 ${d} 차이(PRD 10.2.4)` : `B — ${cand.reason}`;
  } else {
    note = `검토 — 인허가·카카오 주소 좌표 ${d} 차이, 사람 확인 전 B 유지`;
  }
  if (cand.keepShape) note += ' · 대형 단지(도형은 F-27, 원 대체 r 1km)';
  out.note = rec.note ? `${rec.note} · ${note}` : note;
  return out;
}

// ---------- TMS·대형 단지 ----------

// TMS 배출구 수: fact_manage_nm(원문 그대로) + stack_code 기준
export function countStacks(items) {
  const m = new Map();
  for (const it of items) {
    const name = it.fact_manage_nm;
    if (!m.has(name)) m.set(name, new Set());
    m.get(name).add(String(it.stack_code));
  }
  return new Map([...m].map(([k, s]) => [k, s.size]));
}

// PRD 10.2.5 대형 단지 탐지(목록만) — entries: [{ name, lat, lng, stacks }]
// clusters: 대표 좌표 0.5km 이내로 이어지는 2곳 이상 묶음, manyStacks: 배출구 20개 이상
export function detectComplexes(entries, { radiusKm = COMPLEX_RADIUS_KM, minStacks = COMPLEX_MIN_STACKS } = {}) {
  const pts = entries.filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng));
  const parent = pts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (haversineKm(pts[i], pts[j]) <= radiusKm) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  pts.forEach((p, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(p);
  });
  const clusters = [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((g) => ({ names: g.map((p) => p.name), stacks: g.reduce((s, p) => s + (p.stacks || 0), 0) }));
  const manyStacks = entries.filter((e) => (e.stacks || 0) >= minStacks).map((e) => ({ name: e.name, stacks: e.stacks }));
  return { clusters, manyStacks };
}
