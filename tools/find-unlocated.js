// tools/find-unlocated.js — 위치 미확인 사업장 넓게 찾기 (F-02b 1단계, 카드 tasks/F-02b.md)
// 흐름: TMS fixture·별칭표 → 인허가 원본 파일 선택 → 필드 확인 → 허용 필드만 남김(pickPermit)
//       → 기존 매칭(match.js)으로 위치 미확인 사업장 고르기 → 넓게 찾기(find.js) → 좌표(인허가 proj4 / 카카오 주소)
//       → 후보 표 + 요약 복사
// 매칭을 확정하지 않는다. 사람이 고른 뒤 2단계에서 aliases.json·facilities.json에 반영한다.
// 민감 항목(BRNO·TELNO·대표자 등)은 pickPermit에서 버린다. 화면·클립보드·콘솔 어디에도 남기지 않는다(PRD 13장).
// 저장·내려받기·브라우저 저장소 없음. Live Server로 web/을 열고 /tools/find-unlocated.html에서 실행한다.
import { PERMIT_FIELDS, OPERATING_CODE, pickPermit, permitXY, matchFacility, countStacks } from './lib/match.js';
import { findCandidates, hintFor, geocodeQuery, pickGeocode, WIDE_MIN_CLASS, WIDE_MAX_CLASS } from './lib/find.js';

// PRD 10.2.1 좌표 변환 — EPSG:5174 (build-facilities.js와 같은 문자열, 바꾸지 않는다)
const EPSG5174 = '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m';
// 카카오 콜백 대기 한도 (kakao-probe.html과 같은 값)
const KAKAO_TIMEOUT_MS = 8000;

const GROUPS = {
  addrOnly: '① 주소만(인허가 일치, 좌표 없음)',
  review: '② 후보 여러 개(확인 필요)',
  unmatched: '③ 미매칭',
};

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
function stop(message) {
  out.append(el('p', { class: 'err' }, `멈춤: ${message}`));
}
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const mapLink = (label, p) => `https://map.kakao.com/link/map/${encodeURIComponent(label)},${p.lat},${p.lng}`;

// ---------- 준비: TMS fixture·별칭표·proj4·카카오 ----------
let TMS_NAMES = [];
let STACKS = new Map();
let ALIASES = [];
let geocoder = null;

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

async function prepare() {
  try {
    const [tms, alias] = await Promise.all([
      fetch('../tests/fixtures/tms_ulsan.sample.json').then((r) => { if (!r.ok) throw new Error(`TMS fixture ${r.status}`); return r.json(); }),
      fetch('../data/aliases.json').then((r) => { if (!r.ok) throw new Error(`aliases.json ${r.status}`); return r.json(); }),
    ]);
    STACKS = countStacks(tms.response.body.items);
    TMS_NAMES = [...STACKS.keys()];
    ALIASES = alias.aliases || [];
  } catch (e) {
    $('prep').textContent = '실패';
    stop(`준비 실패 — ${e.message}. Live Server로 web/을 열었는지 확인하세요.`);
    return;
  }
  if (typeof proj4 !== 'function') { $('prep').textContent = '실패'; stop('proj4를 불러오지 못했습니다(cdnjs). 인터넷 연결을 확인하세요.'); return; }
  proj4.defs('EPSG:5174', EPSG5174);
  let kakaoNote = '카카오 주소 검색 준비됨';
  try { geocoder = await kakaoReady(); } catch (e) { kakaoNote = `카카오 주소 검색 못 씀(${e.message}) — 인허가 좌표만 표시`; }
  $('prep').textContent = `TMS 사업장 ${TMS_NAMES.length}곳, 별칭 ${ALIASES.length}건, proj4 불러옴, ${kakaoNote}`;
  $('permitFile').disabled = false;
}

// ---------- 인허가 원본 읽기 (build-facilities.js와 같은 구조만 받음) ----------
function extractRecords(json) {
  if (Array.isArray(json)) return json;
  const apiItems = json?.response?.body?.items?.item;
  if (Array.isArray(apiItems)) return apiItems;
  if (Array.isArray(json?.items)) return json.items;
  if (Array.isArray(json?.items?.item)) return json.items.item;
  return null;
}

async function onFile(ev) {
  out.replaceChildren();
  const file = ev.target.files?.[0];
  if (!file) return;
  let json;
  // 오류 메시지에는 원문 조각이 들어갈 수 있어 고정 문구만 보여 준다(PRD 13장)
  try { json = JSON.parse(await file.text()); } catch { stop('JSON 형식 오류 — 파일을 읽지 못했습니다.'); return; }
  const list = extractRecords(json);
  json = null;
  if (!list || !list.length) { stop('레코드 배열을 찾지 못했습니다(배열 / response.body.items.item / items).'); return; }
  const missing = PERMIT_FIELDS.filter((k) => !(k in (list[0] || {})));
  if (missing.length) { stop(`PRD 10.2.1의 필드가 없습니다: ${missing.join(', ')} — 추측하지 않고 멈춥니다.`); return; }
  // 허용 필드만 남긴다 — 이후 코드는 원본 레코드를 보지 않는다
  const records = list.map(pickPermit);
  list.length = 0;
  await run(records);
}

// ---------- 좌표 ----------
function permitLatLng(r) {
  const xy = permitXY(r);
  if (!xy) return null;
  const [lng, lat] = proj4('EPSG:5174', 'WGS84', [xy.x, xy.y]);
  return { lat: round6(lat), lng: round6(lng) };
}

// 카카오 addressSearch 한 번 — 콜백 (result, status)만 쓴다(api-facts 9절 ✅)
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

function geocodeText(g) {
  if (!g) return '';
  if (g.state === 'ok') return `${round6(g.lat)}, ${round6(g.lng)} (${g.address_type}${g.ulsan ? '' : ', ⚠ 울산 아님'})`;
  if (g.state === 'multi') return `여러 건 ${g.count} — 표시만`;
  return `0건${g.error ? `(${g.error})` : ''} — 표시만`;
}

// ---------- 찾기 ----------
async function run(records) {
  // 지금 빌드와 같은 기준으로 위치 미확인 고르기: 매칭 + 인허가 좌표 있음 = 확보, 나머지 = 미확인
  const targets = [];
  for (const name of TMS_NAMES) {
    const result = matchFacility(name, records, ALIASES);
    const located = result.status === 'matched' && permitXY(result.permit);
    if (located) continue;
    const group = result.status === 'matched' ? 'addrOnly' : result.status === 'review' ? 'review' : 'unmatched';
    targets.push({ name, group, stacks: STACKS.get(name) || 0, result, hint: hintFor(name) });
  }
  const order = Object.keys(GROUPS);
  targets.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || b.stacks - a.stacks);

  for (const t of targets) {
    t.candidates = findCandidates(t.name, records, t.hint).map((c) => ({ ...c, latlng: permitLatLng(c.record), geo: null }));
  }

  // 좌표 없는 후보만 카카오 주소 검색 (같은 주소는 한 번만)
  const noCoord = targets.flatMap((t) => t.candidates.filter((c) => !c.latlng));
  const queries = [...new Set(noCoord.map((c) => geocodeQuery(c.record)).filter(Boolean))];
  const progress = el('p', { class: 'muted' }, '');
  out.append(progress);
  const geo = new Map();
  if (geocoder) {
    for (let i = 0; i < queries.length; i++) {
      progress.textContent = `카카오 주소 검색 ${i + 1}/${queries.length}…`;
      geo.set(queries[i], await addressSearch(queries[i]));
    }
  }
  for (const c of noCoord) c.geo = geocoder ? geo.get(geocodeQuery(c.record)) || { state: 'none', count: 0, error: '주소 없음' } : null;
  progress.textContent = geocoder ? `카카오 주소 검색 ${queries.length}건 끝` : '카카오 주소 검색을 쓰지 못해 건너뜀';

  render(targets, records.length);
}

// ---------- 표 ----------
const HEAD = ['#', '인허가 이름', '종별', '영업 상태', '주소', '인허가 좌표(WGS84)', '카카오 주소 좌표', 'TMS와 관계', '지도'];

function rowCells(t, c, i) {
  const r = c.record;
  const addr = String(r.ROAD_NM_ADDR || '').trim() || (String(r.LOTNO_ADDR || '').trim() ? `(지번) ${String(r.LOTNO_ADDR).trim()}` : '(주소 없음)');
  const open = String(r.SALS_STTS_CD ?? '').trim() === OPERATING_CODE;
  const status = `${String(r.SALS_STTS_NM || '').trim() || '(상태 없음)'}${open ? '' : ' — 표시만'}`;
  const pos = c.latlng || (c.geo?.state === 'ok' ? c.geo : null);
  return {
    open, pos,
    cells: [
      String(i + 1), r.BPLC_NM, r.BTP_NM, status, addr,
      c.latlng ? `${c.latlng.lat}, ${c.latlng.lng}` : '없음',
      c.latlng ? '—' : geocodeText(c.geo) || '(조회 안 함)',
      c.relations.join(' · '),
    ],
  };
}

function render(targets, total) {
  const sum = Object.keys(GROUPS).map((g) => {
    const ts = targets.filter((t) => t.group === g);
    return `${GROUPS[g]} ${ts.length}곳·배출구 ${ts.reduce((s, t) => s + t.stacks, 0)}`;
  });
  out.append(
    el('h2', {}, `위치 미확인 ${targets.length}곳 — 인허가 ${total}건 중 ${WIDE_MIN_CLASS}~${WIDE_MAX_CLASS}종·영업 상태 전부에서 찾음`),
    el('p', {}, sum.join(' / ')),
    el('p', { class: 'muted' }, '관계: 일치(정규화 이름 같음) · 포함(한쪽이 다른 쪽을 포함) · 변형(카드 변형 목록) · 핵심명(공장명 접미어 뺀 이름 포함) · 주소 일치(카드 공개 주소). 회색 줄은 영업 중이 아님(표시만).'),
  );

  for (const t of targets) {
    const now = t.group === 'addrOnly' ? `지금: 인허가 "${t.result.permit.BPLC_NM}" 일치, 좌표 없음`
      : t.group === 'review' ? `지금: 후보 ${t.result.candidates.length}개(${t.result.method})로 확인 필요`
      : `지금: ${t.result.reason}`;
    const hintText = t.hint
      ? [t.hint.variants && `변형 ${t.hint.variants.join('·')}`, t.hint.allOf && `모두 포함 ${t.hint.allOf.join('+')}`, t.hint.addr && `주소 ${t.hint.addr.map((a) => `${a.road}${a.no ? ` ${a.no}` : ''}`).join('·')}`].filter(Boolean).join(' / ')
      : '변형 목록 없음 — 이름(일치·포함·핵심명)만';
    out.append(
      el('h3', {}, `${GROUPS[t.group].slice(0, 1)} ${JSON.stringify(t.name)} — 배출구 ${t.stacks}`),
      el('p', { class: 'muted' }, `${now}. 찾은 방법: ${hintText}`),
    );
    if (!t.candidates.length) { out.append(el('p', { class: 'warn' }, '후보 없음')); continue; }
    out.append(el('table', {},
      el('thead', {}, el('tr', {}, HEAD.map((h) => el('th', {}, h)))),
      el('tbody', {}, t.candidates.map((c, i) => {
        const { open, pos, cells } = rowCells(t, c, i);
        const link = pos ? el('a', { href: mapLink(c.record.BPLC_NM, pos), target: '_blank', rel: 'noopener' }, '보기') : '';
        return el('tr', open ? {} : { class: 'closed' }, cells.map((x) => el('td', {}, x)), el('td', {}, link));
      }))));
  }

  const md = summaryMd(targets, total);
  const box = el('textarea', { readonly: '' });
  box.value = md;
  const msg = el('span', { class: 'muted' }, '');
  out.append(
    el('h2', {}, '요약 복사'),
    el('p', {}, el('button', {
      onclick: async () => {
        try { await navigator.clipboard.writeText(md); msg.textContent = '복사됨 — 에이전트 채팅에 붙여 넣으세요.'; }
        catch { box.select(); msg.textContent = '자동 복사 실패 — 아래 칸을 직접 복사하세요(Ctrl+C).'; }
      },
    }, '요약 복사'), msg),
    box,
  );
}

// 요약 Markdown — 이름·종별·영업 상태·주소·좌표·관계만 (민감 항목 없음)
function summaryMd(targets, total) {
  const esc = (s) => String(s).replace(/\|/g, '\\|');
  const lines = [`# F-02b 1단계 후보 (${new Date().toISOString().slice(0, 10)}) — 인허가 ${total}건, ${WIDE_MIN_CLASS}~${WIDE_MAX_CLASS}종·영업 상태 전부`, ''];
  for (const t of targets) {
    lines.push(`## ${GROUPS[t.group].slice(0, 1)} ${JSON.stringify(t.name)} — 배출구 ${t.stacks}`);
    if (t.group === 'addrOnly') lines.push(`지금: 인허가 "${t.result.permit.BPLC_NM}" 일치, 좌표 없음`);
    else if (t.group === 'review') lines.push(`지금: 후보 ${t.result.candidates.length}개(${t.result.method})`);
    else lines.push(`지금: ${t.result.reason}`);
    lines.push('');
    if (!t.candidates.length) { lines.push('후보 없음', ''); continue; }
    lines.push(`| ${HEAD.slice(0, -1).join(' | ')} |`, `|${HEAD.slice(0, -1).map(() => '---').join('|')}|`);
    t.candidates.forEach((c, i) => lines.push(`| ${rowCells(t, c, i).cells.map(esc).join(' | ')} |`));
    lines.push('');
  }
  return lines.join('\n');
}

$('permitFile').addEventListener('change', onFile);
prepare();
