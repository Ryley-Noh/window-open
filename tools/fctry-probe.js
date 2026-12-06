// tools/fctry-probe.js — 공장등록필지(15087615) 응답 모양 확인 (F-02c 1b 시험, 사람 실행)
// 확인할 것(사람 12/5): 행 단위(공장/필지), 같은 공장 여러 행, 회사명 부분 일치, 지번 주소 필드 유무, 페이지·totalCount, CORS, 면적 단위(m²)
// 요청: api-facts 8절 ✅ — serviceKey, cmpnyNm(필수), pageNo, numOfRows, type. 11/25 호출의 type 값은 기록 없음 → 형식 파라미터 4가지 비교
// 2차(12/5): 1차는 6회 모두 200·"00"인데 XML로 와서 행을 세지 않았음 → XML도 DOMParser로 읽어 같은 표로 낸다
// 응답 값은 PRD 10.2.2 "실제 호출 확인" 필드 8개만 화면에 낸다. 대표자(rprsntvNm)·전화(cmpnyTelno)는 값을 읽지 않는다.
// 그 밖의 항목은 이름·값을 내지 않고, 값이 주소처럼 보이는 항목만 이름을 알린다(지번 주소 필드 찾기).
// 저장·내려받기·콘솔 출력·브라우저 저장소 없음. 키는 http.js maskKey로 가린다.
import { encodeServiceKey, maskKey } from '../js/util/http.js';

const ENDPOINT = 'https://apis.data.go.kr/B550624/fctryRegistLndpclInfo/getFctryLndpclService';
// PRD 10.2.2 응답 필드(실제 호출 확인 2026-11-25) — 값을 화면에 내는 것은 이 8개뿐
const SHOWN = ['fctryManageNo', 'cmpnyNm', 'rnAdres', 'cvplChrgOrgnztNm', 'fctryLndpclAr', 'fctryDongBuldAr', 'spfcSeCodeNm', 'irsttNm'];
// PRD 10.2.2 저장하지 않는 항목 — 이름도 화면에 내지 않고, 값을 읽지 않는다
const FORBIDDEN = new Set(['rprsntvNm', 'cmpnyTelno']);
// 요청 한도: 개발계정 1,000건/일(PRD 10.2.2) — 이 도구는 최대 12회
const TIMEOUT_MS = 8000;

// 형식 파라미터 비교(사람 12/5 2차) — 카프로 한 회사로
const FORMAT_PARAMS = [['type', 'json'], ['_type', 'json'], ['returnType', 'json'], [null, null]];
const fmtLabel = (fp) => (fp[0] ? `${fp[0]}=${fp[1]}` : '(형식 파라미터 없음)');

// 시험 호출 (사람 12/5 지정 3곳) — 형식 파라미터는 api-facts 8절의 type=json
const MAIN = [
  { key: 'dh', label: '① 부분 이름 "대한유화" — 같은 회사 공장 2곳 구분', name: '대한유화' },
  { key: 'dhFull', label: '② 전체 표기 "대한유화(주)" — 부분 일치인지 비교', name: '대한유화(주)' },
  { key: 'cp', label: '③ "카프로"', name: '카프로' },
  { key: 'hy', label: '④ "한융금속"', name: '한융금속' },
  { key: 'p1', label: '⑤ 페이지: "대한유화" 1쪽 1행', name: '대한유화', pageNo: 1, numOfRows: 1 },
  { key: 'p2', label: '⑥ 페이지: "대한유화" 2쪽 1행', name: '대한유화', pageNo: 2, numOfRows: 1 },
];
// 0건일 때만 부르는 이름 변형(사람 12/5 2차) — 등록명 차이 확인. 카프로는 변형 없음
const VARIANTS = { dh: '대한유화공업', hy: '한융금속주식회사' };

const $ = (id) => document.getElementById(id);
const out = $('out');
let RAW_KEY = '';
const mask = (s) => maskKey(String(s ?? ''), RAW_KEY);
// fctryManageNo(공장관리번호)는 업체를 식별할 수 있어 화면에는 "공장1·공장2…"로만 낸다(같은 공장 묶기용, 이 화면 안에서만 유지)
const FAC_LABEL = new Map();
const facLabel = (v) => { const k = String(v ?? ''); if (!k) return '(없음)'; if (!FAC_LABEL.has(k)) FAC_LABEL.set(k, `공장${FAC_LABEL.size + 1}`); return FAC_LABEL.get(k); };

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'onclick') e.addEventListener('click', v);
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c instanceof Node ? c : mask(c));
  return e;
}
function table(headers, rows, numCols = []) {
  return el('table', {},
    el('thead', {}, el('tr', {}, headers.map((h) => el('th', {}, h)))),
    el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c, i) => el('td', numCols.includes(i) ? { class: 'num' } : {}, c))))));
}
const mdTable = (h, rows) => [`| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((c) => String(c ?? '').replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n');

async function prepare() {
  try {
    const { CONFIG } = await import('../js/config.js');
    RAW_KEY = String(CONFIG?.DATA_GO_KR_KEY ?? '').trim();
  } catch { RAW_KEY = ''; }
  if (!RAW_KEY || RAW_KEY.startsWith('여기에')) { $('prep').textContent = 'js/config.js에 DATA_GO_KR_KEY가 없어 호출할 수 없음'; return; }
  $('prep').textContent = '키 준비됨(화면에 내지 않음)';
  $('run').disabled = false;
}

// ---------- 응답 해석 ----------
const pathGet = (o, p) => p.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const META = ['totalCount', 'numOfRows', 'pageNo'];

// JSON — 모양을 모르므로 후보 경로를 모두 보고 어디서 찾았는지 알린다
function readJson(json) {
  const hp = ['header', 'response.header'].find((p) => pathGet(json, p) && typeof pathGet(json, p) === 'object');
  const bp = ['body', 'response.body'].find((p) => pathGet(json, p) && typeof pathGet(json, p) === 'object');
  const header = hp ? pathGet(json, hp) : {};
  const body = bp ? pathGet(json, bp) : {};
  let itemsPath = null;
  let items = [];
  for (const sub of ['items.item', 'items']) {
    const v = pathGet(body, sub);
    if (Array.isArray(v)) { items = v; itemsPath = `${bp}.${sub}`; break; }
    if (v && typeof v === 'object' && sub === 'items.item') { items = [v]; itemsPath = `${bp}.${sub}(객체 1개)`; break; }
  }
  if (!itemsPath && body?.items === '') itemsPath = `${bp}.items(빈 문자열)`;
  // 대표자·전화 값은 들고 있지 않는다(있음만 남김)
  items = items.map((it) => Object.fromEntries(Object.entries(it || {}).map(([k, v]) => [k, FORBIDDEN.has(k) ? null : v])));
  const meta = Object.fromEntries(META.map((k) => [k, k in (body || {}) ? body[k] : '(없음)']));
  return { format: 'JSON', root: hp ? hp.split('.')[0] : '(?)', code: header?.resultCode ?? '(없음)', msg: header?.resultMsg ?? '', itemsPath: itemsPath || '(못 찾음)', items, meta };
}

// XML — DOMParser로 header·body·item을 읽는다. item의 자식 요소 이름 → 글자. 대표자·전화는 글자를 읽지 않는다
function readXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const root = doc.documentElement?.tagName ?? '(?)';
  const first = (tag) => doc.getElementsByTagName(tag)[0]?.textContent ?? null;
  const itemEls = [...doc.getElementsByTagName('item')];
  const items = itemEls.map((ie) => {
    const o = {};
    for (const c of ie.children) o[c.tagName] = FORBIDDEN.has(c.tagName) ? null : c.textContent;
    return o;
  });
  const hasItems = doc.getElementsByTagName('items').length > 0;
  const meta = Object.fromEntries(META.map((k) => [k, first(k) ?? '(없음)']));
  // 오류 응답(OpenAPI_ServiceResponse 등)은 resultCode 대신 returnReasonCode·returnAuthMsg로 온다
  const code = first('resultCode') ?? first('returnReasonCode') ?? '(없음)';
  const msg = first('resultMsg') ?? first('returnAuthMsg') ?? first('errMsg') ?? '';
  return { format: 'XML', root, code, msg, itemsPath: hasItems ? `${root} … items > item` : '(items 요소 없음)', items, meta };
}

// 주소처럼 보이는 값(시·군·구 + 동·읍·면·리·로·길)
const ADDR_LIKE = /(울산|광역시|[가-힣]+[시군구])\s?.*([가-힣0-9]+(동|읍|면|리|로|길))/;

// 행들의 항목 이름 분석 — 값은 SHOWN만. 그 밖은 개수와 "주소처럼 보이는 항목 이름"만
function keyReport(items) {
  const shownPresent = Object.fromEntries(SHOWN.map((k) => [k, items.filter((it) => k in it).length]));
  const other = new Set();
  const addrLike = new Set();
  let forbiddenPresent = false;
  for (const it of items) {
    for (const k of Object.keys(it)) {
      if (SHOWN.includes(k)) continue;
      if (FORBIDDEN.has(k)) { forbiddenPresent = true; continue; }
      other.add(k);
      if (typeof it[k] === 'string' && ADDR_LIKE.test(it[k])) addrLike.add(k);
    }
  }
  return { shownPresent, otherCount: other.size, addrLike: [...addrLike], forbiddenPresent };
}

// 같은 공장(fctryManageNo) 여러 행 — 행 수, 면적 값이 모두 같은지
function groupReport(items) {
  const g = new Map();
  for (const it of items) {
    const k = facLabel(it.fctryManageNo);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(it);
  }
  return [...g].map(([k, rs]) => {
    const areas = rs.map((r) => String(r.fctryLndpclAr ?? ''));
    return { no: k, rows: rs.length, sameArea: new Set(areas).size === 1, areas };
  });
}

// 면적(m²로 가정) → 원 반경 km — 단위가 m²이면 큰 공장이 수백 m~1km대가 나와야 함(사람이 눈으로 판단)
function rKm(v) {
  const a = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(a) && a > 0 ? (Math.sqrt(a / Math.PI) / 1000).toFixed(3) : '—';
}

async function call({ label, name, pageNo = 1, numOfRows = 100, fmt = FORMAT_PARAMS[0] }) {
  let qs = `serviceKey=${encodeServiceKey(RAW_KEY)}&cmpnyNm=${encodeURIComponent(name)}&pageNo=${pageNo}&numOfRows=${numOfRows}`;
  if (fmt[0]) qs += `&${fmt[0]}=${fmt[1]}`;
  const url = `${ENDPOINT}?${qs}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = performance.now();
  const res = { label, name, fmt: fmtLabel(fmt), items: [] };
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store', referrerPolicy: 'no-referrer' });
    res.http = r.status;
    res.cors = '통과';
    res.contentType = (r.headers.get('content-type') || '(없음)').split(';')[0];
    const text = await r.text();
    let parsed = null;
    try { parsed = readJson(JSON.parse(text)); } catch { parsed = readXml(text); }
    Object.assign(res, parsed ?? { format: 'JSON·XML 모두 아님(본문 표시 안 함)' });
  } catch (e) {
    res.http = '—';
    res.cors = e?.name === 'AbortError' ? '시간 초과' : '실패(CORS 차단 또는 네트워크 — TypeError)';
  } finally {
    clearTimeout(t);
    res.ms = Math.round(performance.now() - t0);
  }
  return res;
}

async function run() {
  $('run').disabled = true;
  out.replaceChildren();
  FAC_LABEL.clear();
  const step = async (spec) => { $('prep').textContent = `호출 중: ${spec.label}`; return call(spec); };
  const R = {};
  for (const spec of MAIN) R[spec.key] = await step(spec);
  // 형식 파라미터 비교 — 카프로
  const fmts = [];
  for (const fp of FORMAT_PARAMS) fmts.push(await step({ label: `형식 비교 "카프로" · ${fmtLabel(fp)}`, name: '카프로', fmt: fp }));
  // 0건이면 이름 변형
  const variants = [];
  for (const [k, v] of Object.entries(VARIANTS)) {
    if (R[k].items.length === 0) variants.push(await step({ label: `변형 "${v}" (${R[k].name} 0건)`, name: v }));
  }
  const n = MAIN.length + fmts.length + variants.length;
  $('prep').textContent = `호출 ${n}회 끝`;
  render(R, fmts, variants);
  $('run').disabled = false;
}

function render(R, fmts, variants) {
  const md = [`## F-02c 1b 공장등록필지 응답 모양 2차 (${new Date().toISOString().slice(0, 16).replace('T', ' ')}, 15087615)`, ''];
  const push = (title, nodes, mdLines) => { out.append(el('h2', {}, title), ...nodes); md.push(`### ${title}`, ...mdLines, ''); };
  const mainList = MAIN.map((s) => R[s.key]);

  // 1. 호출 요약 (모든 호출)
  const sumHead = ['호출', '형식 파라미터', 'HTTP', 'CORS', 'Content-Type', '형식', '최상위', '결과 코드', 'items 위치', '행 수', 'totalCount', 'numOfRows', 'pageNo', '시간(ms)'];
  const sumRows = [...mainList, ...fmts, ...variants].map((r) => [r.label, r.fmt, r.http, r.cors, r.contentType ?? '—', r.format ?? '—', r.root ?? '—', `${r.code ?? ''} ${r.msg ?? ''}`.trim() || '—', r.itemsPath ?? '—', r.items.length, r.meta?.totalCount ?? '—', r.meta?.numOfRows ?? '—', r.meta?.pageNo ?? '—', r.ms]);
  push('1. 호출 요약', [table(sumHead, sumRows, [9, 13])], [mdTable(sumHead, sumRows)]);

  // 2. 형식 파라미터 비교 (카프로)
  const fmtHead = ['형식 파라미터', '형식', 'Content-Type', '결과 코드', '행 수', 'totalCount'];
  const fmtRows = fmts.map((r) => [r.fmt, r.format ?? '—', r.contentType ?? '—', `${r.code ?? ''} ${r.msg ?? ''}`.trim() || '—', r.items.length, r.meta?.totalCount ?? '—']);
  push('2. 형식 파라미터 비교 ("카프로")', [table(fmtHead, fmtRows, [4])], [mdTable(fmtHead, fmtRows)]);

  // 3. 항목 (①~④ + 변형 + 형식 비교의 행 모두)
  const all = [...mainList.slice(0, 4), ...variants, ...fmts].flatMap((r) => r.items);
  const kr = keyReport(all);
  const keyRows = SHOWN.map((k) => [k, `${kr.shownPresent[k]}/${all.length}`]);
  const keyLines = [
    `그 밖의 항목 ${kr.otherCount}개(이름·값 표시 안 함)`,
    `주소처럼 보이는 그 밖의 항목: ${kr.addrLike.length ? kr.addrLike.join(', ') : '없음'} (지번 주소 후보)`,
    `PRD 10.2.2 저장 금지 항목: ${kr.forbiddenPresent ? '응답에 있음(값은 읽지 않음)' : '응답에 없음'}`,
  ];
  push(`3. 항목 (받은 행 ${all.length}개 기준)`, [table(['PRD 10.2.2 필드', '있는 행'], keyRows), ...keyLines.map((l) => el('p', {}, l))],
    [mdTable(['PRD 10.2.2 필드', '있는 행'], keyRows), '', ...keyLines.map((l) => `- ${l}`)]);

  // 4. 행 (①~④ + 변형 — 8개 필드 값 + r 시험값)
  const rowHead = ['호출', ...SHOWN.map((k) => (k === 'fctryManageNo' ? 'fctryManageNo(번호 대신 표시)' : k)), 'r=√(면적/π) km(m² 가정)'];
  const rowSrc = [...mainList.slice(0, 4), ...variants];
  const rowRows = rowSrc.flatMap((r) => r.items.map((it) => [r.name, ...SHOWN.map((k) => (!(k in it) ? '(없음)' : k === 'fctryManageNo' ? facLabel(it[k]) : String(it[k] ?? ''))), rKm(it.fctryLndpclAr)]));
  push('4. 행 (①~④ + 이름 변형)', [table(rowHead, rowRows)], [mdTable(rowHead, rowRows)]);

  // 5. 같은 공장 여러 행
  const grpHead = ['호출', 'fctryManageNo(번호 대신 표시)', '행 수', '면적 값 모두 같음', '면적 값'];
  const grpRows = rowSrc.flatMap((r) => groupReport(r.items).map((g) => [r.name, g.no, g.rows, g.sameArea ? '예' : '아니오', g.areas.join(' / ')]));
  push('5. 같은 공장(fctryManageNo) 여러 행', [table(grpHead, grpRows, [2])], [mdTable(grpHead, grpRows)]);

  // 6. 페이지 — ⑤·⑥이 다른 행인지
  const id = (r) => (r.items[0] ? `${facLabel(r.items[0].fctryManageNo)} · ${r.items[0].rnAdres ?? ''}` : '(행 없음)');
  const pageLines = [`⑤ 1쪽 1행: ${id(R.p1)}`, `⑥ 2쪽 1행: ${id(R.p2)}`, `다른 행인가: ${R.p1.items[0] && R.p2.items[0] ? (id(R.p1) !== id(R.p2) ? '예' : '아니오(같은 행)') : '판단 불가'}`];
  push('6. 페이지', pageLines.map((l) => el('p', {}, l)), pageLines.map((l) => `- ${l}`));

  // 7. 회사명 부분 일치·이름 변형
  const nameLines = [
    `① "대한유화" ${R.dh.items.length}행 · ② "대한유화(주)" ${R.dhFull.items.length}행`,
    ...variants.map((r) => `변형 "${r.name}" ${r.items.length}행`),
    variants.length ? '' : '이름 변형: ①·④가 0건이 아니어서 부르지 않음',
  ].filter(Boolean);
  push('7. 회사명 부분 일치·이름 변형', nameLines.map((l) => el('p', {}, l)), nameLines.map((l) => `- ${l}`));

  // 복사 (키는 가림)
  const text = mask(md.join('\n'));
  const ta = el('textarea', { readonly: 'readonly' });
  ta.value = text;
  const msg = el('span', { class: 'muted' }, '');
  out.append(el('h2', {}, '8. 결과 복사 (키 가림)'),
    el('p', {}, el('button', { onclick: async () => {
      try { await navigator.clipboard.writeText(text); msg.textContent = '복사했습니다.'; } catch { ta.select(); msg.textContent = '자동 복사 실패 — 아래 칸에서 직접 복사하세요.'; }
    } }, '결과 복사'), msg), ta);
}

$('run').addEventListener('click', run);
prepare();
