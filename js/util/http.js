// js/util/http.js — 모든 네트워크 요청의 단일 통로 (PRD 12.3, 13장 오류 처리)
// - getJSON: 같은 출처의 JSON 파일(설정·저장 데이터)
// - getText: 같은 출처의 글 파일(시스템 프롬프트 등)
// - postJSON: JSON 본문 POST(Gemini, F-15). 키는 헤더로만 받고 오류 문구에 넣지 않는다
// - data.go.kr: 키 형식 처리·요청·응답 해석(XML 오류 본문, resultCode, 받은 행 0)을 이곳에 모은다(F-LIVE)
// 시간 초과 8초, 재시도는 하지 않는다(사람이 다시 누르면 된다 — F-LIVE 카드). 키는 URL 밖 어디에도(오류 문구·콘솔) 남기지 않는다.

const DEFAULT_TIMEOUT_MS = 8000; // PRD 13장 응답 속도 "캐시 없음 8초 이내"

// 같은 출처 파일 읽기 — 시간 초과·HTTP 오류·JSON 오류는 모두 Error로 던진다(호출부가 대체 동작을 정한다)
async function getLocal(url, timeoutMs, read) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
    return await read(res);
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`시간 초과(${timeoutMs}ms): ${url}`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// JSON 읽기
export function getJSON(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return getLocal(url, timeoutMs, (res) => res.json());
}

// 글 읽기 (data/prompt_explain.v1.txt 등)
export function getText(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return getLocal(url, timeoutMs, (res) => res.text());
}

// ---------- data.go.kr ----------

// 구분된 오류. kind: noKey | config | timeout | network | http | xml | resultCode | empty | parse
// (F-15) reason = 오류 본문의 세부 사유(Gemini error.details[].reason, 예: API_KEY_INVALID) — 없으면 null
export class ApiError extends Error {
  constructor(kind, message, { code = null, status = null, reason = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.code = code;
    this.status = status;
    this.reason = reason;
  }
}

// data.go.kr 공통 오류 코드 → 사용자 문구 (.claude/rules/api.md: 22 한도, 30 미등록 키)
const CODE_TEXT = {
  '22': '오늘 호출 한도에 도달했어요',
  '30': '등록되지 않은 인증키예요',
};
const codeText = (code) => CODE_TEXT[code] ?? `오류 코드 ${code ?? '없음'}`;

const HAS_PCT = /%[0-9A-Fa-f]{2}/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 키 → 디코딩형. %XX가 없으면 Decoding 키 그대로, 있으면 decodeURIComponent. 잘못된 % 표기면 null
function decodedKey(k) {
  if (!HAS_PCT.test(k)) return k;
  try { return decodeURIComponent(k); } catch { return null; }
}

// 키 형식(사람 결정 2026-12-03, codex C1): %XX가 있으면 Encoding 키 → 디코딩 뒤 다시 인코딩해 정규형(대문자·완전 인코딩)으로,
// 없으면 Decoding 키 → encodeURIComponent. 완전 인코딩된 Encoding 키는 입력과 같은 값이 된다. 잘못된 % 표기면 그대로 인코딩
export function encodeServiceKey(raw) {
  const k = String(raw ?? '').trim();
  const d = decodedKey(k);
  return encodeURIComponent(d ?? k);
}

// 디코딩형 키의 글자마다 "그대로 | %XX(대소문자 무관)"를 허용하는 정규식 → 부분·소문자 인코딩 형태까지 한 번에 찾는다
function keyPattern(decoded) {
  const parts = [...decoded].map((c) => {
    const e = encodeURIComponent(c);
    return e === c ? escapeRe(c) : `(?:${escapeRe(c)}|${escapeRe(e)})`;
  });
  return new RegExp(parts.join(''), 'gi');
}

// 문자열에서 키(원문·정규 인코딩형·디코딩형·부분/소문자 인코딩형)와 serviceKey= 값을 *** 로 가린다 (codex C1)
export function maskKey(text, key) {
  let s = String(text ?? '');
  const k = String(key ?? '').trim();
  if (k) {
    const d = decodedKey(k);
    if (d) s = s.replace(keyPattern(d), '***');
    for (const f of [k, encodeURIComponent(k)]) s = s.split(f).join('***');
  }
  return s.replace(/(serviceKey=)[^&\s"'<]*/gi, '$1***');
}

// BASE_URL 검사(codex C2): 앞뒤 공백·끝 슬래시를 뗀 뒤 https 절대 주소만. 상대 주소·빈 값·http면 null(같은 출처·평문으로 키를 보내지 않음)
export function normalizeBaseUrl(v) {
  const s = String(v ?? '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+(\/\S*)?$/.test(s) ? s : null;
}

// XML 본문에서 태그 하나의 글자 (DOMParser 없이 — Node 테스트와 같은 코드)
function xmlTag(text, tag) {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text);
  return m ? m[1].trim() : null;
}

// PRD 12.3 data.go.kr 응답 해석(순수). text = 응답 본문
// - '<'로 시작하면 XML 오류 본문(인증 오류 등은 JSON을 요청해도 XML로 온다 — F-LIVE 카드)
// - resultCode가 okCodes에 없으면 resultCode 오류 (TMS "0", 기상청·에어코리아 "00" — api-facts 1·2·3·6.1절)
// - 받은 행이 0이면 empty (TMS는 totalCount가 없을 수 있어 행 수로 판단 — api-facts 1절, 2026-12-03)
// TODO(V-5): XML 오류 본문은 실제 응답을 아직 못 받았다 — 확인 방법: 잘못된 키로 tools/cors-test.html 1회.
// 그 전에는 카드에 적힌 returnReasonCode만 읽는다(다른 태그는 근거 없음 — reviewer R3)
export function interpretDataGoKr(text, { label = 'API', okCodes = ['00'], itemsOf } = {}) {
  const body = String(text ?? '').trimStart();
  if (body.startsWith('<')) {
    const code = xmlTag(body, 'returnReasonCode');
    throw new ApiError('xml', `${label}: ${codeText(code)}(XML 응답)`, { code });
  }
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new ApiError('parse', `${label}: 응답을 읽지 못했어요(JSON 아님)`);
  }
  const header = json?.response?.header ?? {};
  const code = header.resultCode == null ? null : String(header.resultCode);
  if (!okCodes.includes(code)) {
    throw new ApiError('resultCode', `${label}: ${codeText(code)}${header.resultMsg ? ` (${header.resultMsg})` : ''}`, { code });
  }
  const items = itemsOf ? itemsOf(json) : null;
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError('empty', `${label}: 받은 자료가 0건이에요`, { code });
  }
  return { json, items };
}

// data.go.kr 요청 1건. params 값은 encodeURIComponent, 키는 encodeServiceKey. 던지는 메시지는 모두 maskKey를 거친다
export async function requestDataGoKr({ baseUrl, path, params = {}, key, label = 'API', okCodes, itemsOf, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!String(key ?? '').trim()) throw new ApiError('noKey', `${label}: 인증키가 없어요`);
  const base = normalizeBaseUrl(baseUrl);
  if (!base) throw new ApiError('config', `${label}: API 주소 설정(BASE_URL)이 올바르지 않아요`);
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const url = `${base}${path}?serviceKey=${encodeServiceKey(key)}${query ? `&${query}` : ''}`;
  const masked = (e) => new ApiError(e.kind, maskKey(e.message, key), { code: e.code, status: e.status });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  let text;
  try {
    res = await fetch(url, { signal: ctrl.signal, referrerPolicy: 'no-referrer' });
    text = await res.text();
  } catch (e) {
    // 원래 오류를 cause로 붙이지 않는다 — 브라우저에 따라 메시지에 URL(키)이 들어 있다
    if (e?.name === 'AbortError') throw new ApiError('timeout', `${label}: 시간 초과(${timeoutMs / 1000}초)`);
    throw masked(new ApiError('network', `${label}: 연결하지 못했어요(${e?.name ?? 'Error'}: ${e?.message ?? ''})`));
  } finally {
    clearTimeout(timer);
  }
  // XML 본문이면 HTTP 상태와 관계없이 XML 오류로 해석(22·30 코드 보존, codex C3). 그 밖의 오류 상태만 http
  const isXml = String(text ?? '').trimStart().startsWith('<');
  if (!res.ok && !isXml) throw new ApiError('http', `${label}: HTTP ${res.status}`, { status: res.status });
  try {
    return interpretDataGoKr(text, { label, okCodes, itemsOf });
  } catch (e) {
    throw e instanceof ApiError ? masked(e) : masked(new ApiError('parse', `${label}: ${e?.message ?? ''}`));
  }
}

// js/config.js의 키·주소. 파일이 없거나 키가 비었거나 config.example.js 자리표시자 그대로거나
// BASE_URL이 https 절대 주소가 아니면 null(호출하지 않음, codex C2)
let configPromise = null;
export function loadDataGoKrConfig() {
  configPromise ??= (async () => {
    let cfg;
    try {
      cfg = (await import('../config.js')).CONFIG;
    } catch {
      return null;
    }
    const key = String(cfg?.DATA_GO_KR_KEY ?? '').trim();
    let placeholder = null;
    try {
      placeholder = (await import('../config.example.js')).CONFIG?.DATA_GO_KR_KEY ?? null;
    } catch { /* 예시 파일이 없으면 빈 값만 거른다 */ }
    const baseUrl = normalizeBaseUrl(cfg?.BASE_URL);
    if (!key || key === placeholder || !baseUrl) return null;
    return { key, baseUrl };
  })();
  return configPromise;
}

// api 모듈이 쓰는 입구 — 설정을 읽어 requestDataGoKr로 넘긴다
export async function getDataGoKr(path, params, opts = {}) {
  const cfg = await loadDataGoKrConfig();
  if (!cfg) throw new ApiError('noKey', `${opts.label ?? 'API'}: 실시간 키 없음`);
  return requestDataGoKr({ ...opts, path, params, key: cfg.key, baseUrl: cfg.baseUrl });
}

// ---------- JSON POST (F-15 Gemini, PRD 11.5) ----------

// JSON 본문 POST 1회. 재시도는 하지 않는다(호출부가 정한다 — PRD 11.5의 1회 재시도는 api/gemini.js).
// 오류: 시간 초과 → timeout, 연결 실패(CORS 포함) → network, HTTP 오류 → http(status, code = error.status, reason = error.details[].reason),
// 성공인데 JSON이 아니면 parse. 오류 문구에는 상태 코드·label만 넣는다(헤더·키·본문은 넣지 않음)
export async function postJSON(url, body, { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, label = 'API' } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  let text;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    text = await res.text();
  } catch (e) {
    if (e?.name === 'AbortError') throw new ApiError('timeout', `${label}: 시간 초과(${timeoutMs / 1000}초)`);
    throw new ApiError('network', `${label}: 연결하지 못했어요(${e?.name ?? 'Error'})`);
  } finally {
    clearTimeout(timer);
  }
  let json = null;
  try { json = JSON.parse(text); } catch { /* 아래에서 상태에 따라 처리 */ }
  if (!res.ok) {
    const err = json?.error ?? {};
    const reason = (Array.isArray(err.details) ? err.details : []).map((d) => d?.reason).find((r) => typeof r === 'string') ?? null;
    throw new ApiError('http', `${label}: HTTP ${res.status}${typeof err.status === 'string' ? ` ${err.status}` : ''}`,
      { status: res.status, code: typeof err.status === 'string' ? err.status : null, reason });
  }
  if (json == null) throw new ApiError('parse', `${label}: 응답을 읽지 못했어요(JSON 아님)`, { status: res.status });
  return json;
}
