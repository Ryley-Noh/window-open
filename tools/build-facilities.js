// tools/build-facilities.js — 사업장 위치 데이터셋 빌드 (F-02, PRD 10.2)
// 흐름: TMS fixture·별칭표 불러오기 → 인허가 원본 파일 선택 → 필드 확인 → 허용 필드만 남김 → 매칭(tools/lib/match.js)
//       → EPSG:5174 → WGS84(proj4, PRD 10.2.1 정의 그대로)
//       → (F-02b) 인허가 좌표가 없으면 카카오 주소 검색(인허가 주소 또는 data/locations.json 공개 주소, OK + 1건만) → 등급·도형
//       → (F-02c) 인허가 좌표가 있으면 인허가 주소를 카카오 주소 좌표와 비교 → 위치 신뢰 등급(PRD 10.2.4: A r 0.5km / B 1km, 대형 단지는 도형 그대로)
//       → 보고서 + 다운로드
// 민감 항목(BRNO·TELNO 등)은 pickPermit에서 버린다. 화면·콘솔·결과 파일 어디에도 남기지 않는다(PRD 13장).
// Live Server로 저장소 루트(web/)를 열고 /tools/build-facilities.html에서 실행한다.
import {
  PERMIT_FIELDS, MAX_CLASS, WIDENED_MAX_CLASS, OPERATING_CODE,
  pickPermit, parseBtpClass, permitXY, candidatePool, matchFacility,
  toFacilityRecord, summarizeCandidate, countStacks, detectComplexes, locationPlan,
  geocodeQuery, gradeCandidate, applyGrade,
} from './lib/match.js';
import { pickGeocode } from './lib/find.js';

// PRD 10.2.1 좌표 변환 — EPSG:5174 (보정계수 없는 Bessel 중부원점 TM, towgs84 7변수). 문자열을 바꾸지 않는다
const EPSG5174 = '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m';

// PRD 7장 F-02 목표: 사업장 90% 이상, 배출구 95% 이상
const GOAL_FACILITY = 0.9;
const GOAL_STACK = 0.95;
// 시범 확인(카카오맵 링크) 개수 — 작업 카드 "시범 3곳"
const PILOT_COUNT = 3;
// 카카오 콜백 대기 한도 (kakao-probe.html과 같은 값)
const KAKAO_TIMEOUT_MS = 8000;
// 좌표 변환 확인용 한국 범위 (scripts/check.mjs와 같은 범위)
const KOREA = { latMin: 33, latMax: 39, lngMin: 124, lngMax: 132 };

const $ = (id) => document.getElementById(id);
const out = $('out');

// ---------- 화면 도구 (textContent만 사용) ----------
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'onclick') e.addEventListener('click', v);
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c instanceof Node ? c : String(c));
  return e;
}
function table(headers, rows, numCols = []) {
  return el('table', {},
    el('thead', {}, el('tr', {}, headers.map((h) => el('th', {}, h)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => el('td', numCols.includes(i) ? { class: 'num' } : {}, c))))));
}
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '-');
function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function stop(message) {
  out.append(el('p', { class: 'err' }, `멈춤: ${message}`));
}

// ---------- 준비: TMS fixture·별칭표 ----------
let TMS_NAMES = [];
let STACKS = new Map();
let ALIASES = [];
let LOCATIONS = [];
let COMPLEX_MEMBERS = new Map(); // F-02c — tms_name → 대형 단지 label (data/complexes.json)
let geocoder = null;

// F-02b — 카카오 SDK(autoload=false) 준비. 못 쓰면 null(인허가 좌표만으로 빌드)
function kakaoReady() {
  return new Promise((resolve, reject) => {
    const k = window.kakao;
    if (!k?.maps?.load) { reject(new Error('카카오맵 SDK 없음(네트워크·등록 도메인 확인)')); return; }
    const t = setTimeout(() => reject(new Error('카카오 SDK 준비 시간 초과')), KAKAO_TIMEOUT_MS);
    k.maps.load(() => {
      clearTimeout(t);
      if (!k.maps.services) reject(new Error('services 라이브러리 없음'));
      else resolve(new k.maps.services.Geocoder());
    });
  });
}

// 카카오 addressSearch 한 번 — 콜백 (result, status)만 쓴다(api-facts 9절 ✅). "OK + 1건"이 아니면 좌표 없음
function addressSearch(query) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ state: 'none', count: 0, error: '시간 초과' }), KAKAO_TIMEOUT_MS);
    try {
      geocoder.addressSearch(query, (result, status) => { clearTimeout(t); resolve(pickGeocode(result, status)); });
    } catch {
      clearTimeout(t);
      resolve({ state: 'none', count: 0, error: '호출 오류' });
    }
  });
}

async function prepare() {
  try {
    const [tms, alias, loc, cxDef] = await Promise.all([
      fetch('../tests/fixtures/tms_ulsan.sample.json').then((r) => { if (!r.ok) throw new Error(`TMS fixture ${r.status}`); return r.json(); }),
      fetch('../data/aliases.json').then((r) => { if (!r.ok) throw new Error(`aliases.json ${r.status}`); return r.json(); }),
      fetch('../data/locations.json').then((r) => { if (!r.ok) throw new Error(`locations.json ${r.status}`); return r.json(); }),
      fetch('../data/complexes.json').then((r) => { if (!r.ok) throw new Error(`complexes.json ${r.status}`); return r.json(); }),
    ]);
    COMPLEX_MEMBERS = new Map((cxDef.complexes || []).flatMap((c) => c.members.map((n) => [n, c.label])));
    const items = tms.response.body.items;
    STACKS = countStacks(items);
    TMS_NAMES = [...STACKS.keys()]; // fact_manage_nm 원문 그대로(공백 포함), 처음 나온 순서
    ALIASES = alias.aliases || [];
    LOCATIONS = loc.locations || [];
    const stackTotal = [...STACKS.values()].reduce((s, n) => s + n, 0);
    let kakaoNote = '카카오 주소 검색 준비됨';
    try { geocoder = await kakaoReady(); } catch (e) { kakaoNote = `카카오 주소 검색 못 씀(${e.message}) — 인허가 좌표만`; }
    $('prep').textContent = `TMS 사업장 ${TMS_NAMES.length}곳·배출구 ${stackTotal}개, 별칭 ${ALIASES.length}건, 공개 주소 ${LOCATIONS.length}건, proj4 ${typeof proj4 === 'function' ? '불러옴' : '없음(인터넷 확인)'}, ${kakaoNote}`;
    if (typeof proj4 !== 'function') { stop('proj4를 불러오지 못했습니다(cdnjs). 인터넷 연결을 확인하세요.'); return; }
    proj4.defs('EPSG:5174', EPSG5174);
    $('permitFile').disabled = false;
  } catch (e) {
    $('prep').textContent = '실패';
    stop(`준비 실패 — ${e.message}. Live Server로 저장소 루트(web/)를 열었는지 확인하세요.`);
  }
}

// ---------- 인허가 원본 읽기 ----------
// 파일 구조는 저장 방식에 따라 다를 수 있어, 배열 / API 응답(response.body.items.item) / { items } 만 받는다
function extractRecords(json) {
  if (Array.isArray(json)) return { shape: '배열', list: json };
  const apiItems = json?.response?.body?.items?.item;
  if (Array.isArray(apiItems)) return { shape: 'response.body.items.item', list: apiItems };
  if (Array.isArray(json?.items)) return { shape: 'items', list: json.items };
  if (Array.isArray(json?.items?.item)) return { shape: 'items.item', list: json.items.item };
  return null;
}

function toLatLng(r) {
  const xy = permitXY(r);
  if (!xy) return null;
  const [lng, lat] = proj4('EPSG:5174', 'WGS84', [xy.x, xy.y]);
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

async function onFile(ev) {
  out.replaceChildren();
  const file = ev.target.files?.[0];
  if (!file) return;
  let json;
  // 오류 메시지(e.message)에는 원문 조각이 들어갈 수 있어(V8) 고정 문구만 보여 준다(PRD 13장)
  try { json = JSON.parse(await file.text()); } catch { stop('JSON 형식 오류 — 파일을 읽지 못했습니다.'); return; }
  const ext = extractRecords(json);
  json = null; // 원본 참조를 바로 놓는다
  if (!ext || !ext.list.length) { stop('레코드 배열을 찾지 못했습니다(배열 / response.body.items.item / items).'); return; }

  // 1) 필드 확인 — 허용 필드(PRD 10.2.1) 10개의 있음/없음만 본다. 원본의 다른 키 이름(민감 항목 포함)은 화면에 내지 않는다(F-02b R1)
  const first = ext.list[0] || {};
  const missing = PERMIT_FIELDS.filter((k) => !(k in first));
  out.append(
    el('h2', {}, '1. 인허가 필드 확인 (PRD 10.2.1)'),
    el('p', {}, `파일 구조: ${ext.shape}, 레코드 ${ext.list.length}건`),
    el('p', { class: 'muted' }, `허용 필드 ${PERMIT_FIELDS.length}개 중 있음 ${PERMIT_FIELDS.length - missing.length}개 (다른 항목 이름·값은 표시하지 않음)`),
  );
  if (missing.length) {
    stop(`PRD 10.2.1의 허용 필드가 없습니다: ${missing.join(', ')} — 추측하지 않고 멈춥니다. 이 이름을 사람에게 알려 주세요.`);
    return;
  }
  out.append(el('p', { class: 'ok' }, `필요한 필드 ${PERMIT_FIELDS.length}개 모두 있음`));

  // 2) 허용 필드만 남긴다 — 이후 코드는 원본 레코드를 보지 않는다
  const records = ext.list.map(pickPermit);
  ext.list.length = 0;

  await run(records);
}

// ---------- 빌드·보고서 ----------
async function run(records) {
  // 원본 규모 (PRD 10.2.1 울산 규모와 비교)
  const operating = records.filter((r) => String(r.SALS_STTS_CD).trim() === OPERATING_CODE);
  const noXY = records.filter((r) => !permitXY(r));
  const pool3 = candidatePool(records, MAX_CLASS);
  const btpValues = [...new Set(records.map((r) => String(r.BTP_NM ?? '')))].sort();
  const btpBad = btpValues.filter((v) => v.trim() !== '' && parseBtpClass(v) == null);
  out.append(
    el('h2', {}, '2. 원본 규모 (PRD 10.2.1: 2,101건 · 영업/정상 1,559 · 좌표 없음 95 · 후보 풀 253)'),
    table(['항목', '건수'], [
      ['전체', records.length],
      [`영업 중 (SALS_STTS_CD "${OPERATING_CODE}")`, operating.length],
      ['좌표 없음', noXY.length],
      [`후보 풀 (영업 중 + 1~${MAX_CLASS}종)`, pool3.length],
      [`넓힌 후보 풀 (영업 중 + 1~${WIDENED_MAX_CLASS}종)`, candidatePool(records, WIDENED_MAX_CLASS).length],
    ], [1]),
    el('p', { class: 'muted' }, `BTP_NM 값 종류: ${btpValues.map((v) => v || '(빈 값)').join(', ')}`),
  );
  if (btpBad.length) {
    out.append(el('p', { class: 'warn' }, `⚠ "N종"으로 해석하지 못한 BTP_NM 값: ${btpBad.join(', ')} — 이 레코드들은 후보에서 빠집니다. 사람 확인 필요.`));
  }

  // 매칭 + 좌표 변환
  const rows = TMS_NAMES.map((name) => {
    const result = matchFacility(name, records, ALIASES);
    const latlng = result.status === 'matched' ? toLatLng(result.permit) : null;
    return { name, stacks: STACKS.get(name) || 0, result, latlng, plan: locationPlan(name, result, LOCATIONS), geo: null };
  });
  // F-02b — 인허가 좌표가 없는 곳만 카카오 주소 검색(같은 주소는 한 번)
  const progress = el('p', { class: 'muted' }, '');
  out.append(progress);
  const geoByQuery = new Map();
  for (const r of rows.filter((x) => x.plan)) {
    if (!geocoder) { r.geo = { state: 'none', count: 0, error: '카카오 못 씀' }; continue; }
    if (!geoByQuery.has(r.plan.query)) {
      progress.textContent = `카카오 주소 검색: ${r.plan.query}`;
      geoByQuery.set(r.plan.query, await addressSearch(r.plan.query));
    }
    r.geo = geoByQuery.get(r.plan.query);
  }
  progress.textContent = `카카오 주소 검색 ${geoByQuery.size}건`;
  // 등급·도형 — 카카오는 "OK + 1건"만 좌표로. 좌표는 소수 6자리(인허가 변환과 같은 자릿수)
  for (const r of rows) {
    // PRD 10.2.3(v0.8.4) — 카카오 "OK + 1건 + 울산"만 좌표로 쓴다(F-02b R2)
    const ok = r.geo?.state === 'ok' && r.geo.ulsan ? { plan: r.plan, lat: Math.round(r.geo.lat * 1e6) / 1e6, lng: Math.round(r.geo.lng * 1e6) / 1e6 } : null;
    r.kakao = ok;
    r.record = toFacilityRecord(r.name, r.result, r.latlng, ok, LOCATIONS);
  }
  // F-02c — 인허가 좌표가 있는 곳: 인허가 주소를 카카오 주소 좌표로 → 두 출처 거리 → 등급(PRD 10.2.4). 같은 주소는 한 번
  for (const r of rows.filter((x) => x.latlng && x.record.grade !== 'unknown')) {
    r.gradeQuery = geocodeQuery(r.result.permit);
    let geo = null;
    if (geocoder && r.gradeQuery) {
      if (!geoByQuery.has(r.gradeQuery)) {
        progress.textContent = `등급 확인 — 카카오 주소 검색: ${r.gradeQuery}`;
        geoByQuery.set(r.gradeQuery, await addressSearch(r.gradeQuery));
      }
      geo = geoByQuery.get(r.gradeQuery);
    }
    r.gradeGeo = geo;
    r.complex = COMPLEX_MEMBERS.get(r.name) || '';
    r.cand = gradeCandidate({ permitLatLng: r.latlng, geo, complex: !!r.complex });
    r.record = applyGrade(r.record, r.cand);
  }
  progress.textContent = `카카오 주소 검색 ${geoByQuery.size}건(같은 주소는 한 번)`;
  const facilities = rows.map((r) => r.record);
  const builtAt = new Date().toISOString().slice(0, 10);
  const facilitiesJson = JSON.stringify({ built_at: builtAt, facilities }, null, 2) + '\n';

  // 좌표 범위 확인
  const outOfKorea = rows.filter((r) => r.latlng && (r.latlng.lat < KOREA.latMin || r.latlng.lat > KOREA.latMax || r.latlng.lng < KOREA.lngMin || r.latlng.lng > KOREA.lngMax));

  // 3) 방법별 결과
  const totalF = rows.length;
  const totalS = rows.reduce((s, r) => s + r.stacks, 0);
  const located = rows.filter((r) => r.record.grade !== 'unknown');
  const locS = located.reduce((s, r) => s + r.stacks, 0);
  const methods = ['exact', 'contain', 'core', 'fuzzy', 'alias', 'manual'];
  const methodRows = methods.map((m) => {
    const hit = rows.filter((r) => r.result.method === m && r.result.status !== 'unmatched');
    const loc = hit.filter((r) => r.record.grade !== 'unknown');
    return [m, hit.length, hit.reduce((s, r) => s + r.stacks, 0), loc.length, loc.reduce((s, r) => s + r.stacks, 0)];
  });
  const unmatched = rows.filter((r) => r.result.status === 'unmatched');
  const unmatchedLoc = unmatched.filter((r) => r.record.grade !== 'unknown'); // F-02b 공개 주소 + 카카오
  methodRows.push(['미매칭', unmatched.length, unmatched.reduce((s, r) => s + r.stacks, 0), unmatchedLoc.length, unmatchedLoc.reduce((s, r) => s + r.stacks, 0)]);
  methodRows.push(['합계', totalF, totalS, located.length, locS]);
  const goalLine = `위치 확보율: 사업장 ${located.length}/${totalF} (${pct(located.length, totalF)}, 목표 ${GOAL_FACILITY * 100}%) · 배출구 ${locS}/${totalS} (${pct(locS, totalS)}, 목표 ${GOAL_STACK * 100}%)`;
  out.append(
    el('h2', {}, '3. 매칭 결과 (방법별)'),
    table(['방법', '사업장', '배출구', '위치 확보 사업장', '위치 확보 배출구'], methodRows, [1, 2, 3, 4]),
    el('p', { class: located.length / totalF >= GOAL_FACILITY && locS / totalS >= GOAL_STACK ? 'ok' : 'warn' }, goalLine),
    el('p', { class: 'muted' }, 'fuzzy와 "후보 여러 개"는 확인 필요로 unknown 처리(사용자 결정 2026-11-29). 매칭됐지만 좌표가 없는 곳도 unknown(카카오 보완은 F-02b).'),
  );
  if (outOfKorea.length) out.append(el('p', { class: 'err' }, `좌표 변환 결과가 한국 범위 밖: ${outOfKorea.map((r) => r.name).join(', ')}`));

  // 3b) F-02b 카카오 주소 좌표 — 0건·여러 건·울산 밖이면 멈춤(사람 보고)
  const planned = rows.filter((r) => r.plan);
  const geoBad = planned.filter((r) => r.geo?.state !== 'ok' || !r.geo.ulsan);
  const geoText = (g) => (!g ? '—' : g.state === 'ok' ? `OK 1건 · ${g.address_name} (${g.address_type})${g.ulsan ? '' : ' ⚠ 울산 아님'}` : g.state === 'multi' ? `여러 건 ${g.count}` : `0건${g.error ? `(${g.error})` : ''}`);
  out.append(
    el('h2', {}, `3b. 카카오 주소 좌표 (F-02b — 인허가 좌표 없음 ${planned.length}곳)`),
    table(['TMS 이름', '배출구', '조회 주소', '종류', '카카오 결과', 'WGS84', '등급', '지도'], planned.map((r) => [
      JSON.stringify(r.name), r.stacks, r.plan.query, r.plan.kind === 'manual-address' ? '공개 주소(locations.json)' : '인허가 주소',
      geoText(r.geo), r.kakao ? `${r.kakao.lat}, ${r.kakao.lng}` : '—', r.record.grade,
      r.kakao ? el('a', { href: `https://map.kakao.com/link/map/${encodeURIComponent(r.name.trim())},${r.kakao.lat},${r.kakao.lng}`, target: '_blank', rel: 'noopener' }, '보기') : '',
    ]), [1]),
  );
  if (geoBad.length) out.append(el('p', { class: 'err' }, `멈춤(보고): 카카오 결과가 "OK + 1건 + 울산"이 아닌 곳 ${geoBad.length}곳 — ${geoBad.map((r) => JSON.stringify(r.name)).join(', ')}. 이 곳은 unknown으로 남습니다. facilities.json을 넣기 전에 사람에게 알리세요.`));

  // 3c) F-02c 위치 신뢰 등급 — 인허가 좌표 ↔ 카카오 주소 좌표
  const graded = rows.filter((r) => r.cand);
  const gradeCount = (g) => graded.filter((r) => r.cand.grade === g);
  const reviewRows = gradeCount('review');
  const gradeRows = [...graded].sort((a, b) => (b.cand.dist_m ?? -1) - (a.cand.dist_m ?? -1)).map((r) => [
    JSON.stringify(r.name), r.stacks, r.gradeQuery || '—', geoText(r.gradeGeo),
    r.cand.dist_m == null ? '—' : Math.round(r.cand.dist_m), { A: 'A', B: 'B', review: '검토' }[r.cand.grade],
    r.record.grade, r.record.shapes[0]?.r_km ?? '—', r.complex ? `${r.complex}(도형 그대로)` : '', r.cand.reason,
  ]);
  const gradeSummary = `등급(인허가 좌표 ${graded.length}곳): A ${gradeCount('A').length} · B ${gradeCount('B').length} · 검토 ${reviewRows.length} — 최종 facilities 등급: A ${rows.filter((r) => r.record.grade === 'A').length} · B ${rows.filter((r) => r.record.grade === 'B').length} · unknown ${rows.filter((r) => r.record.grade === 'unknown').length}`;
  out.append(
    el('h2', {}, `3c. 위치 신뢰 등급 (F-02c — PRD 10.2.4, 인허가 좌표 ${graded.length}곳)`),
    el('p', { class: geocoder ? '' : 'err' }, geocoder ? gradeSummary : '멈춤(보고): 카카오를 쓰지 못해 등급 비교를 못 했습니다(모두 B 그대로). facilities.json을 넣지 마세요.'),
    table(['TMS 이름', '배출구', '조회 주소(인허가)', '카카오 결과', '거리(m)', '등급 후보', '최종 등급', 'r(km)', '대형 단지', '사유'], gradeRows, [1, 4, 7]),
  );
  if (reviewRows.length) out.append(el('p', { class: 'err' }, `멈춤(보고): 두 출처가 2km 이상 차이 나는 곳 ${reviewRows.length}곳 — ${reviewRows.map((r) => JSON.stringify(r.name)).join(', ')}. B로 두었고, 사람이 지도로 보고 정합니다.`));

  // 4) 미매칭 — F-02b: 위치를 어떻게 확보했는지 칸 추가(공개 주소 + 카카오 / 미확보)
  out.append(
    el('h2', {}, `4. 미매칭 (${unmatched.length}곳)`),
    table(['TMS 이름', '배출구', '이유', '위치 확보 방법'], unmatched.map((r) => [JSON.stringify(r.name), r.stacks, r.result.reason, locatedBy(r)]), [1]),
  );

  // 5) 확인 필요 — 후보 이름·종별·주소 앞부분만
  const review = rows.filter((r) => r.result.status === 'review');
  out.append(
    el('h2', {}, `5. 확인 필요 (${review.length}곳 — 유사도 매칭·후보 여러 개)`),
    table(['TMS 이름', '배출구', '방법', '후보 (이름 / 종별 / 주소 앞부분)'], review.map((r) => [
      JSON.stringify(r.name), r.stacks, r.result.method,
      el('div', {}, r.result.candidates.map((c) => { const s = summarizeCandidate(c); return el('div', {}, `${s.name} / ${s.btp} / ${s.addr_head}`); })),
    ]), [1]),
  );

  // 6) 매칭됐지만 좌표 없음
  const noCoord = rows.filter((r) => r.result.status === 'matched' && !r.latlng);
  out.append(
    el('h2', {}, `6. 매칭됐지만 인허가 좌표 없음 (${noCoord.length}곳 — F-02b 카카오 보완)`),
    table(['TMS 이름', '배출구', '인허가 (이름 / 종별 / 주소 앞부분)', '위치 확보 방법'], noCoord.map((r) => { const s = summarizeCandidate(r.result.permit); return [JSON.stringify(r.name), r.stacks, `${s.name} / ${s.btp} / ${s.addr_head}`, locatedBy(r)]; }), [1]),
  );

  // 7) 눈으로 볼 매칭 (contain·core·별칭·4종 확장)
  const eyeball = rows.filter((r) => r.result.status === 'matched' && (r.result.method !== 'exact' || r.result.widened));
  out.append(
    el('h2', {}, `7. 눈으로 확인 권장 (포함·핵심명·별칭·4종 확장 매칭 ${eyeball.length}곳)`),
    table(['TMS 이름', '방법', '인허가 이름', '종별', '배출구'], eyeball.map((r) => [JSON.stringify(r.name), r.result.method + (r.result.widened ? ' (4종 확장)' : ''), r.result.permit.BPLC_NM, r.result.permit.BTP_NM, r.stacks]), [4]),
  );

  // 8) 대형 단지 후보 (PRD 10.2.5 — 목록만, 구역은 F-26)
  const cx = detectComplexes(rows.map((r) => { const p = r.latlng ?? r.kakao; return { name: r.name, lat: p?.lat ?? null, lng: p?.lng ?? null, stacks: r.stacks }; }));
  out.append(
    el('h2', {}, '8. 대형 단지 후보 (PRD 10.2.5 — 목록만, 구역 다각형은 F-26)'),
    el('p', {}, `① 대표 좌표 0.5km 이내 공유 묶음 ${cx.clusters.length}개`),
    table(['묶음', '사업장', '배출구 합계'], cx.clusters.map((c, i) => [i + 1, c.names.map((n) => JSON.stringify(n)).join(', '), c.stacks]), [2]),
    el('p', {}, `② 배출구 20개 이상 ${cx.manyStacks.length}곳`),
    table(['사업장', '배출구'], cx.manyStacks.map((m) => [JSON.stringify(m.name), m.stacks]), [1]),
  );

  // 9) 좌표 변환 시범 확인 — 배출구가 많은 B 등급 3곳
  const pilots = rows.filter((r) => r.record.grade === 'B' && r.latlng).sort((a, b) => b.stacks - a.stacks).slice(0, PILOT_COUNT);
  out.append(
    el('h2', {}, '9. 좌표 변환 확인 (사람이 카카오맵에서 눈으로 확인)'),
    table(['TMS 이름', '인허가 주소 앞부분', 'WGS84', '카카오맵'], pilots.map((r) => [
      JSON.stringify(r.name), summarizeCandidate(r.result.permit).addr_head, `${r.latlng.lat}, ${r.latlng.lng}`,
      el('a', { href: `https://map.kakao.com/link/map/${encodeURIComponent(r.name.trim())},${r.latlng.lat},${r.latlng.lng}`, target: '_blank', rel: 'noopener' }, '지도에서 보기'),
    ])),
    el('p', { class: 'muted' }, '핀이 인허가 주소의 공장 부지 안(또는 바로 옆)에 있으면 변환 정상. 약 345m 어긋나 있으면 towgs84 누락을 의심.'),
  );

  // 10) 다운로드
  const reportMd = buildReportMd({ builtAt, records, operating, noXY, pool3, methodRows, goalLine, unmatched, review, noCoord, cx, pilots, planned, geoText, gradeSummary, gradeRows });
  out.append(
    el('h2', {}, '10. 내려받기'),
    el('p', {}, el('button', { onclick: () => download('facilities.F-02c.json', facilitiesJson) }, 'facilities.F-02c.json 내려받기'),
      el('button', { onclick: () => download('F-02c.build-report.md', reportMd, 'text/markdown') }, '보고서(.md) 내려받기')),
    el('p', { class: 'muted' }, '내려받은 파일은 tools/data/out/(git 제외)에 둔다. 판정 전/후 비교(tools/compare-facilities.mjs)와 사람 확인 뒤에만 data/facilities.json으로 넣는다.'),
  );
}

// F-02b — 한 행의 위치 확보 방법(보고서 표기용)
function locatedBy(r) {
  if (r.latlng) return '인허가 좌표';
  if (r.kakao) return r.kakao.plan.kind === 'manual-address' ? '공개 주소 + 카카오 주소 좌표' : '카카오 보완(인허가 주소)';
  return r.plan ? '미확보(카카오 결과 OK 1건 아님)' : '미확보';
}

// 보고서 Markdown — 이름·종별·주소 앞부분·건수만 (민감 항목 없음)
function buildReportMd(d) {
  const mdTable = (h, rows) => [`| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n');
  const cand = (cs) => cs.map((c) => { const s = summarizeCandidate(c); return `${s.name} / ${s.btp} / ${s.addr_head}`; }).join('<br>');
  return [
    `# F-02 빌드 보고서 (${d.builtAt})`,
    '',
    `원본: 전체 ${d.records.length}건, 영업 중 ${d.operating.length}, 좌표 없음 ${d.noXY.length}, 후보 풀(1~3종) ${d.pool3.length}`,
    '',
    '## 방법별',
    mdTable(['방법', '사업장', '배출구', '위치 확보 사업장', '위치 확보 배출구'], d.methodRows),
    '',
    d.goalLine,
    '',
    `## 미매칭 (${d.unmatched.length})`,
    mdTable(['TMS 이름', '배출구', '이유', '위치 확보 방법'], d.unmatched.map((r) => [JSON.stringify(r.name), r.stacks, r.result.reason, locatedBy(r)])),
    '',
    `## 확인 필요 (${d.review.length})`,
    mdTable(['TMS 이름', '배출구', '방법', '후보'], d.review.map((r) => [JSON.stringify(r.name), r.stacks, r.result.method, cand(r.result.candidates)])),
    '',
    `## 좌표 없음 (${d.noCoord.length})`,
    mdTable(['TMS 이름', '배출구', '인허가', '위치 확보 방법'], d.noCoord.map((r) => [JSON.stringify(r.name), r.stacks, cand([r.result.permit]), locatedBy(r)])),
    '',
    `## 카카오 주소 좌표 (${d.planned.length})`,
    mdTable(['TMS 이름', '배출구', '조회 주소', '종류', '카카오 결과', 'WGS84', '등급'], d.planned.map((r) => [JSON.stringify(r.name), r.stacks, r.plan.query, r.plan.kind, d.geoText(r.geo), r.kakao ? `${r.kakao.lat}, ${r.kakao.lng}` : '—', r.record.grade])),
    '',
    '## 위치 신뢰 등급 (F-02c)',
    d.gradeSummary,
    '',
    mdTable(['TMS 이름', '배출구', '조회 주소', '카카오 결과', '거리(m)', '등급 후보', '최종 등급', 'r(km)', '대형 단지', '사유'], d.gradeRows),
    '',
    '## 대형 단지 후보',
    mdTable(['구분', '사업장', '배출구'], [
      ...d.cx.clusters.map((c, i) => [`0.5km 묶음 ${i + 1}`, c.names.map((n) => JSON.stringify(n)).join(', '), c.stacks]),
      ...d.cx.manyStacks.map((m) => ['배출구 20+', JSON.stringify(m.name), m.stacks]),
    ]),
    '',
    '## 좌표 변환 시범',
    mdTable(['TMS 이름', 'WGS84'], d.pilots.map((r) => [JSON.stringify(r.name), `${r.latlng.lat}, ${r.latlng.lng}`])),
    '',
  ].join('\n');
}

$('permitFile').addEventListener('change', onFile);
prepare();
