// @fixture none (약관 제19조 ⑥ — 브이월드 응답은 저장할 수 없어 fixture를 두지 않는다. 응답 검사는 js/core/sites.js readPage를 가짜 응답으로 테스트, SITE-6)
// js/api/vworld.js — 브이월드 2D 데이터 API 연속지적도(LP_PA_CBND_BUBUN) JSONP 조회 (PRD v0.8.4 10.2.8, F-27 방식 D)
//   + UI-7 광역시도 경계(LT_C_ADSIDO_INFO, docs/api-facts.md 11.1절) 1회 — 울산 밖 지도 덮개용(그림만, 메모리만)
// 브라우저 fetch는 CORS로 막히고 JSONP(callback)만 된다(V-15 ✅). JSONP는 앱 안에서 이 파일 한 곳에만 둔다(.claude/rules/api.md 예외).
//   - 요청마다 고유 콜백 이름, 시간 초과, 끝나면 <script>와 전역 콜백을 지운다
//   - 응답은 readPage(js/core/sites.js)로 검사한 뒤 쓴다. 오류는 코드만 돌려준다(error.text·URL·키를 싣지 않음)
// 받은 필지는 메모리 배열로만 돌려준다 — 파일·localStorage·sessionStorage·IndexedDB·http.js 캐시 어디에도 저장하지 않는다(약관 제19조 ⑥).
// 구역 계산은 하지 않는다(api 규칙: 응답 → 내부 형식까지). 구역은 main.js가 js/core/sites.js buildSite로 만든다.
// 요청 형식은 docs/api-facts.md 11절(✅): GetFeature, crs=EPSG:4326, BOX(minLng,minLat,maxLng,maxLat), size ≤ 1000, page, domain
import { readPage, tileBoxes } from '../core/sites.js';
import { createLimiter } from '../util/limit.js';

const ENDPOINT = 'https://api.vworld.kr/req/data';
const LAYER = 'LP_PA_CBND_BUBUN';
const SIDO_LAYER = 'LT_C_ADSIDO_INFO'; // UI-7 api-facts 11.1절 ✅
const PAGE_SIZE = 1000; // 문서 최대(api-facts 11절)
// 시간 초과·오류 뒤 남겨 둔 빈 전역 콜백을 지우기까지 기다리는 시간(검토 B2, 사람 결정 12/4 — 60초)
const LATE_CALLBACK_MS = 60000;
// 키·도메인·한도 오류(api-facts 11절 📄 오류 코드) — 다른 단지도 같은 결과이므로 전체 조회를 멈춘다(검토 B1, 사람 결정 12/4)
const STOP_ALL_CODES = new Set(['INVALID_KEY', 'INCORRECT_KEY', 'UNAVAILABLE_KEY', 'OVER_REQUEST_LIMIT']);

function codeError(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// 브이월드 키 — 다른 키와 같이 js/config.js(gitignore)의 CONFIG.VWORLD_KEY. 없거나 비었으면 null(→ 원으로 판정)
export async function loadVworldKey() {
  try {
    const k = (await import('../config.js')).CONFIG?.VWORLD_KEY;
    return typeof k === 'string' && k.trim() ? k.trim() : null;
  } catch {
    return null;
  }
}

let cbSeq = 0;

// JSONP 1회. 시간 초과·스크립트 오류·콜백 없는 응답(HTML 오류 등)은 코드 오류로
// 콜백은 스크립트 실행 중에 불리므로, onload 때 아직 안 끝났으면 JSONP 응답이 아니다(검토 B2)
// 끝나면 <script>를 지우고, 늦게 실행될 수 있는 전역 콜백은 빈 함수로 바꿨다가 LATE_CALLBACK_MS 뒤 지운다
function jsonp(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    cbSeq += 1;
    const name = `__vworldCb${cbSeq}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    let settled = false;
    const finish = (fn, v, ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.remove();
      if (ok) delete window[name];
      else {
        window[name] = () => { delete window[name]; };
        setTimeout(() => { delete window[name]; }, LATE_CALLBACK_MS);
      }
      fn(v);
    };
    const timer = setTimeout(() => finish(reject, codeError('TIMEOUT', '브이월드 응답 시간 초과')), timeoutMs);
    window[name] = (data) => finish(resolve, data, true);
    script.onerror = () => finish(reject, codeError('NETWORK', '브이월드에 연결하지 못함'));
    script.onload = () => finish(reject, codeError('BAD_RESPONSE', '브이월드 응답이 JSONP가 아님'));
    script.async = true;
    script.src = `${url}&callback=${name}`;
    document.head.append(script);
  });
}

function requestUrl({ key, domain, box, page, layer = LAYER }) {
  const q = new URLSearchParams({
    service: 'data', version: '2.0', request: 'GetFeature', data: layer,
    format: 'json', errorFormat: 'json', crs: 'EPSG:4326',
    geomFilter: box, size: String(PAGE_SIZE), page: String(page),
  });
  if (domain) q.set('domain', domain);
  q.set('key', key);
  return `${ENDPOINT}?${q.toString()}`;
}

// 단지 하나: 타일마다 page.total까지 받는다. 한 타일이 실패하거나 max_pages를 넘으면 그 단지 전체 실패
// (덜 받은 필지로 구역을 만들지 않음). 실패 뒤에는 그 단지의 남은 타일·쪽을 보내지 않는다(검토 B1).
// stop.code가 서면(키·도메인 오류) 모든 단지가 남은 요청을 보내지 않는다
async function fetchComplex(complex, { key, domain, params, run, count, stop, request }) {
  const boxes = tileBoxes(complex.center, complex.grid, params.tile_km);
  const mine = { code: null };
  const halted = () => stop.code ?? mine.code;
  const tile = (b) => run(async () => {
    const out = [];
    for (let page = 1; ; page++) {
      if (halted()) throw codeError(halted(), '조회 중단');
      if (page > params.max_pages) throw codeError('TOO_MANY_PAGES', `타일 하나가 ${params.max_pages}쪽을 넘음`);
      count.calls += 1;
      const pg = readPage(await request(requestUrl({ key, domain, box: b.text, page }), params.timeout_ms));
      out.push(...pg.features);
      if (!pg.hasNext) return out;
    }
  }).catch((e) => {
    const code = typeof e?.code === 'string' ? e.code : 'UNKNOWN';
    if (STOP_ALL_CODES.has(code) && !stop.code) stop.code = code;
    if (!mine.code) mine.code = code;
    throw e;
  });
  const tiles = await Promise.allSettled(boxes.map(tile));
  // 이 단지의 타일을 모두 받았으면 다른 단지 때문에 전체 중단이 서도 성공으로 둔다(재확인 참고 1, 사람 결정 12/4)
  // — 중단으로 못 보낸 타일은 위 catch에서 mine.code가 서므로 여기서 실패로 걸린다
  if (mine.code) throw codeError(mine.code, '단지 조회 실패');
  return tiles.flatMap((t) => t.value);
}

// PRD 10.2.8 3곳 필지 조회(메모리). 반환 { results: [{ complex, ok: true, features } | { complex, ok: false, code }], calls, stopped }
// 단지마다 따로 성공·실패한다(Promise.allSettled, PRD 13장). 단, 키·도메인·한도 오류면 전체를 멈추고 stopped에 그 코드.
// 오류 code: 브이월드 코드 | BAD_STATUS | NO_PAGE | NO_FEATURES | TIMEOUT | NETWORK | BAD_RESPONSE | TOO_MANY_PAGES | UNKNOWN
// request(url, timeoutMs)는 시험용 주입점(node 테스트) — 앱은 넘기지 않아 JSONP를 쓴다
export async function fetchComplexParcels(complexes, { key, domain, params, request = jsonp }) {
  const run = createLimiter(params.concurrency);
  const count = { calls: 0 };
  const stop = { code: null };
  const settled = await Promise.allSettled(complexes.map((c) => fetchComplex(c, { key, domain, params, run, count, stop, request })));
  const results = settled.map((s, i) => (s.status === 'fulfilled'
    ? { complex: complexes[i], ok: true, features: s.value }
    : { complex: complexes[i], ok: false, code: typeof s.reason?.code === 'string' ? s.reason.code : 'UNKNOWN' }));
  return { results, calls: count.calls, stopped: stop.code };
}

// UI-7 2절 광역시도 경계 1회 — geomFilter=POINT(경도 위도)(api-facts 11.1절 ✅: 점을 품은 시도 1건, JSONP 1회로 모두 받음)
// 반환: 응답 features 배열(메모리만 — 검사·단순화는 main.js가 js/core/sites.js sidoBoundary로). NOT_FOUND면 빈 배열
// 오류는 코드만(readPage와 같은 코드 | TIMEOUT | NETWORK | BAD_RESPONSE) — 실패하면 화면은 울산 범위 상자 덮개(2.1)
// request(url, timeoutMs)는 시험용 주입점(node 테스트) — 앱은 넘기지 않아 JSONP를 쓴다
export async function fetchSidoFeatures({ key, domain, point, timeoutMs, request = jsonp }) {
  const url = requestUrl({ key, domain, box: `POINT(${point.lng} ${point.lat})`, page: 1, layer: SIDO_LAYER });
  return readPage(await request(url, timeoutMs)).features;
}
