// tools/air-probe.js — F-12·F-13 1단계: 대기정체지수·미세먼지 경보·오존 응답 모양 확인 (1회성, 사람 실행, 런타임 아님)
// 서비스 주소·오퍼레이션: 활용신청 화면 값(사람 12/6) — 생활기상지수 V5, 경보, 오존황사
// 파라미터 이름·값은 ❓(기술문서 확인 전) → 화면 입력칸에서 사람이 고칠 수 있게 후보만 채운다
// 확인할 것: 대기정체 숫자 방향(25 낮음~100 매우높음인지, 옛 대기확산지수처럼 반대인지), 3시간 간격 필드(h3…)인지,
//   오늘 값을 어느 필드로 볼지, areaNo 형식 / 경보: 지역·항목·단계·발령·해제 필드, 0건 모양 / CORS
// 이 도구는 응답 모양을 보려고 fetch를 직접 부른다(앱 런타임은 js/util/http.js만 쓴다). 키는 maskKey로 가린다
import { encodeServiceKey, maskKey } from '../js/util/http.js';

const TIMEOUT_MS = 8000; // PRD 13장 8초
const B = 'https://apis.data.go.kr';
const EP = {
  stag: `${B}/1360000/LivingWthrIdxServiceV5/getAirDiffusionIdxV5`,
  alarm: `${B}/B552584/UlfptcaAlarmInqireSvc/getUlfptcaAlarmInfo`,
  ozone: `${B}/B552584/OzYlwsndOccrrncInforInqireSvc/getOzAdvsryOccrrncInfo`,
  ylw: `${B}/B552584/OzYlwsndOccrrncInforInqireSvc/getYlwsndAdvsryOccrrncInfo`,
};

const p2 = (n) => String(n).padStart(2, '0');
// KST 지금(UTC 필드로 읽는다)
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const ymd = (d) => `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
// 발표 시각 후보: 지금 이전의 가장 최근 06시 또는 18시(❓ 기술문서로 확인 — 틀리면 입력칸에서 고침)
function lastIssueTime() {
  const d = kstNow();
  const h = d.getUTCHours();
  if (h >= 18) return `${ymd(d)}18`;
  if (h >= 6) return `${ymd(d)}06`;
  return `${ymd(new Date(d.getTime() - 86400e3))}18`;
}
const YEAR = kstNow().getUTCFullYear();

// 호출 목록(후보). 울산 구·군 행정구역 코드 10자리는 ❓(법정동 코드표 기준 후보)
function defaultCalls() {
  const t = lastIssueTime();
  const stag = (area) => `pageNo=1&numOfRows=10&dataType=JSON&areaNo=${area}&time=${t}`;
  const alarm = (year, item) => `returnType=json&numOfRows=100&pageNo=1&year=${year}${item ? `&itemCode=${item}` : ''}`;
  return [
    { on: true, name: '대기정체 — 울산 남구', ep: EP.stag, q: stag('3114000000'), file: 'kma_life_stag_namgu.sample.json' },
    { on: true, name: '대기정체 — 울주군', ep: EP.stag, q: stag('3171000000'), file: 'kma_life_stag_ulju.sample.json' },
    // F-12-13 2단계 시작: 나머지 구 코드 3곳 1회씩 확인(사람 12/6 후보)
    { on: true, name: '대기정체 — 울산 중구(확인)', ep: EP.stag, q: stag('3111000000'), file: 'kma_life_stag_junggu.sample.json' },
    { on: true, name: '대기정체 — 울산 동구(확인)', ep: EP.stag, q: stag('3117000000'), file: 'kma_life_stag_donggu.sample.json' },
    { on: true, name: '대기정체 — 울산 북구(확인)', ep: EP.stag, q: stag('3120000000'), file: 'kma_life_stag_bukgu.sample.json' },
    { on: true, name: '대기정체 — 없는 코드(결측·0건 모양)', ep: EP.stag, q: stag('9999999999'), file: 'kma_life_stag_empty.sample.json' },
    { on: true, name: `경보 — ${YEAR} PM10`, ep: EP.alarm, q: alarm(YEAR, 'PM10'), file: `airkorea_alarm_${YEAR}_pm10.sample.json` },
    { on: true, name: `경보 — ${YEAR} PM2.5`, ep: EP.alarm, q: alarm(YEAR, 'PM25'), file: `airkorea_alarm_${YEAR}_pm25.sample.json` },
    { on: true, name: `경보 — ${YEAR - 1} 항목 없이(itemCode 필수인지·해제 행 확보)`, ep: EP.alarm, q: alarm(YEAR - 1, ''), file: `airkorea_alarm_${YEAR - 1}.sample.json` },
    { on: true, name: `경보 — ${YEAR + 1} PM10(0건 모양)`, ep: EP.alarm, q: alarm(YEAR + 1, 'PM10'), file: 'airkorea_alarm_empty.sample.json' },
    { on: true, name: `오존 주의보 — ${YEAR}`, ep: EP.ozone, q: `returnType=json&numOfRows=100&pageNo=1&year=${YEAR}`, file: `airkorea_ozone_${YEAR}.sample.json` },
    { on: false, name: `황사(연결 안 함, 모양만) — ${YEAR}`, ep: EP.ylw, q: `returnType=json&numOfRows=10&pageNo=1&year=${YEAR}`, file: `airkorea_ylwsnd_${YEAR}.sample.json` },
  ];
}

const $ = (id) => document.getElementById(id);
let RAW_KEY = '';
const mask = (s) => maskKey(String(s ?? ''), RAW_KEY);

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'onclick') e.addEventListener('click', v);
    else if (k === 'checked' || k === 'disabled') e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) e.append(c instanceof Node ? c : mask(c));
  return e;
}
const tableOf = (headers, rows) => el('table', {},
  el('thead', {}, el('tr', {}, headers.map((h) => el('th', {}, h)))),
  el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { class: 'mono' }, c))))));
const mdTable = (h, rows) => [`| ${h.join(' | ')} |`, `|${h.map(() => '---').join('|')}|`,
  ...rows.map((r) => `| ${r.map((c) => String(c ?? '').replace(/\|/g, '\\|')).join(' | ')} |`)].join('\n');

// ---------- 준비 ----------
const CALLS = defaultCalls();
function renderCalls() {
  $('calls').replaceChildren(...CALLS.map((c, i) => el('tr', {},
    el('td', {}, el('input', { type: 'checkbox', checked: c.on, 'data-i': i, 'data-f': 'on' })),
    el('td', {}, c.name),
    el('td', {}, el('input', { type: 'text', value: c.ep, 'data-i': i, 'data-f': 'ep' })),
    el('td', {}, el('input', { type: 'text', value: c.q, 'data-i': i, 'data-f': 'q' })),
    el('td', {}, el('input', { type: 'text', value: c.file, 'data-i': i, 'data-f': 'file' })))));
}
function readCalls() {
  for (const inp of $('calls').querySelectorAll('input')) {
    const c = CALLS[Number(inp.dataset.i)];
    c[inp.dataset.f] = inp.dataset.f === 'on' ? inp.checked : inp.value.trim();
  }
}
async function prepare() {
  renderCalls();
  try {
    const { CONFIG } = await import('../js/config.js');
    RAW_KEY = String(CONFIG?.DATA_GO_KR_KEY ?? '').trim();
  } catch { RAW_KEY = ''; }
  if (!RAW_KEY || RAW_KEY.startsWith('여기에')) { $('prep').textContent = 'js/config.js에 DATA_GO_KR_KEY가 없어 호출할 수 없음'; return; }
  $('prep').textContent = `키 준비됨(화면에 내지 않음) · 발표 시각 후보 time=${lastIssueTime()} (KST, 06·18시 가정 ❓)`;
  $('run').disabled = false;
}

// ---------- 응답 해석 (모양을 모르므로 후보 경로를 모두 본다) ----------
const pathGet = (o, p) => p.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
function readJson(json) {
  const header = pathGet(json, 'response.header') ?? json?.header ?? {};
  const body = pathGet(json, 'response.body') ?? json?.body ?? {};
  let items = [];
  let itemsPath = '(못 찾음)';
  const ii = body?.items?.item;
  if (Array.isArray(ii)) { items = ii; itemsPath = 'response.body.items.item[]'; }
  else if (ii && typeof ii === 'object') { items = [ii]; itemsPath = 'response.body.items.item(객체 1개)'; }
  else if (Array.isArray(body?.items)) { items = body.items; itemsPath = 'response.body.items[]'; }
  else if ('items' in (body || {})) itemsPath = `response.body.items = ${JSON.stringify(body.items)}`;
  return { format: 'JSON', code: header.resultCode ?? '(없음)', msg: header.resultMsg ?? '', total: body?.totalCount ?? '(없음)', items, itemsPath };
}
function readXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const first = (t) => doc.getElementsByTagName(t)[0]?.textContent?.trim() ?? null;
  const items = [...doc.getElementsByTagName('item')].map((ie) => Object.fromEntries([...ie.children].map((c) => [c.tagName, c.textContent])));
  return {
    format: `XML(${doc.documentElement?.tagName ?? '?'})`,
    code: first('resultCode') ?? first('returnReasonCode') ?? '(없음)',
    msg: first('resultMsg') ?? first('returnAuthMsg') ?? first('errMsg') ?? '',
    total: first('totalCount') ?? '(없음)', items, itemsPath: items.length ? '… items > item' : '(item 없음)',
  };
}

async function timedFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try { return await fetch(url, { ...opts, signal: ctrl.signal, cache: 'no-store', referrerPolicy: 'no-referrer' }); }
  finally { clearTimeout(timer); }
}

async function runOne(c) {
  const t0 = performance.now();
  const url = `${c.ep}?serviceKey=${encodeServiceKey(RAW_KEY)}${c.q ? `&${c.q.replace(/^[?&]/, '')}` : ''}`;
  const r = { verdict: '', cls: 'mid', http: '', text: '', parsed: null, url: mask(url) };
  try {
    const res = await timedFetch(url);
    r.http = String(res.status);
    r.text = await res.text();
    const head = r.text.trimStart();
    if (head.startsWith('<')) r.parsed = readXml(head);
    else { try { r.parsed = readJson(JSON.parse(head)); } catch { r.parsed = null; } }
    if (!r.parsed) { r.verdict = 'JSON·XML로 못 읽음 (CORS 허용)'; }
    else if (!res.ok) { r.verdict = 'HTTP 오류 (CORS 허용)'; }
    else if (/^0+$/.test(String(r.parsed.code))) { r.verdict = '성공 (CORS 허용)'; r.cls = 'ok'; }
    else { r.verdict = '결과 코드 확인 (CORS 허용)'; }
  } catch (e) {
    if (e.name === 'AbortError') { r.verdict = `시간 초과 ${TIMEOUT_MS / 1000}초`; r.cls = 'bad'; }
    else if (e instanceof TypeError) {
      try { await timedFetch(url, { mode: 'no-cors' }); r.verdict = 'CORS 차단 추정 (no-cors는 도달)'; }
      catch (e2) { r.verdict = `네트워크 오류 (no-cors도 실패: ${e2.name})`; }
      r.cls = 'bad'; r.text = `${e.name}: ${e.message}`;
    } else { r.verdict = `기타 오류: ${e.name}`; r.cls = 'bad'; r.text = String(e.message); }
  }
  r.ms = Math.round(performance.now() - t0);
  return r;
}

// ---------- 행 분석 ----------
const keysOf = (items) => [...new Set(items.flatMap((it) => Object.keys(it || {})))];
// 항목별 서로 다른 값(최대 12개) — 대기정체 숫자 방향·결측 표기, 경보 단계·항목 이름을 보려고
function distinct(items, k) {
  const vs = [...new Set(items.map((it) => (it?.[k] === null ? 'null' : JSON.stringify(it?.[k] ?? '(없음)'))))];
  return vs.length > 12 ? `${vs.slice(0, 12).join(', ')} … (${vs.length}가지)` : vs.join(', ');
}
const isUlsan = (it) => Object.values(it || {}).some((v) => typeof v === 'string' && v.includes('울산'));

function download(c, r) {
  const safe = mask(r.text);
  if (RAW_KEY && (safe.includes(RAW_KEY) || safe.includes(encodeServiceKey(RAW_KEY)))) { alert('키가 본문에 남아 있어 내려받지 않습니다'); return; }
  const a = el('a', { href: URL.createObjectURL(new Blob([safe], { type: 'application/json' })), download: c.file || 'probe.sample.json' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function detailBlock(c, r) {
  const box = el('div', {}, el('h3', {}, c.name), el('div', { class: 'mono' }, `요청: ${r.url}`));
  const p = r.parsed;
  if (!p) { box.append(el('pre', {}, r.text.slice(0, 600) || '(본문 없음)')); return { box, md: [] }; }
  const keys = keysOf(p.items);
  const md = [`### ${c.name}`, `- ${r.verdict} · HTTP ${r.http} · ${p.format} · ${p.code} / ${p.msg} · totalCount ${p.total} · 받은 행 ${p.items.length} · 경로 ${p.itemsPath}`];
  if (!p.items.length) {
    box.append(el('p', {}, `행 없음 — 경로 ${p.itemsPath}. 본문 앞부분:`), el('pre', {}, r.text.slice(0, 600)));
    md.push('- 본문 앞부분: `' + mask(r.text.slice(0, 300)).replace(/`/g, "'") + '`');
    return { box, md };
  }
  const distRows = keys.map((k) => [k, distinct(p.items, k)]);
  box.append(el('p', {}, `항목 이름 ${keys.length}개 · 항목별 값(서로 다른 값)`), tableOf(['항목', '값'], distRows));
  md.push('', mdTable(['항목', '값'], distRows));
  const head = p.items.slice(0, 5).map((it) => keys.map((k) => it?.[k] ?? ''));
  box.append(el('p', {}, '앞 5행'), el('div', { class: 'wrap' }, tableOf(keys, head)));
  const ul = p.items.filter(isUlsan);
  box.append(el('p', {}, `'울산'이 든 행 ${ul.length}개 (받은 ${p.items.length}행 중)`));
  if (ul.length) {
    const rows = ul.slice(0, 20).map((it) => keys.map((k) => it?.[k] ?? ''));
    box.append(el('div', { class: 'wrap' }, tableOf(keys, rows)));
    md.push('', `울산 행 ${ul.length}개(앞 20개):`, '', mdTable(keys, rows));
  } else md.push('', `울산 행 0개 (받은 ${p.items.length}행 중)`);
  return { box, md };
}

$('run').addEventListener('click', async () => {
  readCalls();
  const todo = CALLS.filter((c) => c.on && c.ep);
  if (!todo.length) { $('status').textContent = '체크한 줄이 없습니다.'; return; }
  $('run').disabled = true;
  $('summary').replaceChildren();
  $('detail').replaceChildren();
  $('detail').classList.remove('muted');
  const started = kstNow().toISOString().slice(0, 16).replace('T', ' ');
  const sumMd = [];
  const detMd = [];
  // 순서대로 부른다(콘솔 메시지가 섞이지 않게)
  for (const [i, c] of todo.entries()) {
    $('status').textContent = `호출 중 ${i + 1}/${todo.length} — ${c.name}`;
    const r = await runOne(c);
    const p = r.parsed;
    const btn = el('button', { type: 'button', onclick: () => download(c, r), disabled: !r.text }, '내려받기');
    $('summary').append(el('tr', {},
      el('td', {}, c.name), el('td', { class: r.cls }, r.verdict), el('td', {}, r.http), el('td', {}, p?.format ?? ''),
      el('td', {}, p ? `${p.code} / ${p.msg}` : ''), el('td', {}, p ? `${p.total} · ${p.items.length}` : ''),
      el('td', { class: 'mono' }, p?.itemsPath ?? ''), el('td', {}, `${r.ms} ms`), el('td', {}, btn, ` ${c.file}`)));
    sumMd.push([c.name, r.verdict, r.http, p?.format ?? '', p ? `${p.code} / ${p.msg}` : '', p ? `${p.total} · ${p.items.length}` : '', `${r.ms} ms`]);
    const d = detailBlock(c, r);
    $('detail').append(d.box);
    detMd.push('', ...d.md, '', `요청: ${r.url}`);
  }
  const report = [
    `실행: ${started} KST · 출처 ${location.origin} · ${navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? '브라우저 미상'}`,
    '', mdTable(['이름', '판정', 'HTTP', '형식', 'resultCode / Msg', 'totalCount · 받은 행', '시간'], sumMd),
    ...detMd, '', '콘솔 메시지(키 부분 지우고 문구만): ',
  ].join('\n');
  $('report').textContent = mask(report); // 마지막 안전장치
  $('report').classList.remove('muted');
  $('copy').disabled = false;
  $('status').textContent = '끝. 결과 표 · F12 콘솔을 확인하고, 필요한 줄은 fixture로 내려받으세요.';
  $('run').disabled = false;
});

$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('report').textContent); $('status').textContent = '복사했습니다.'; }
  catch { $('status').textContent = '복사 실패 — 직접 선택해 복사하세요.'; }
});

prepare();
