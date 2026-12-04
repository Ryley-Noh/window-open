// @fixture tests/fixtures/kakao_address.sample.json
// js/api/kakaoLocal.js — 카카오맵 JS SDK 주소 검색 → 후보 목록 (F-01, PRD 10.8)
// 필드 이름은 docs/api-facts.md 9절(2026-12-03 확인)만 쓴다: address_type, road_address.{address_name, region_1~3depth_name}, x(경도)·y(위도) 문자열.
// 12/3 사람 결정: 도로명 주소(address_type "ROAD_ADDR")만 후보로 받는다. keywordSearch는 쓰지 않는다.
// SDK 콜백 API라 http.js(fetch 래퍼)를 거치지 않는다. 콜백을 Promise로 감싸고 시간 초과 8초(카드).
// 검색어·좌표는 저장하지 않는다(F-14 전까지).

const MAX_CANDIDATES = 5;  // F-01 카드: 후보 최대 5개
const TIMEOUT_MS = 8000;   // F-01 카드: 시간 초과 8초
const SDK_WAIT_MS = 8000;  // SDK 준비 대기(js/ui/map.js와 같은 값)

// 카카오 응답(result 배열, 상태 문자열) → { status: 'ok'|'notRoad'|'zero'|'error', candidates }
// status 인자는 searchAddress가 SDK 상수를 문자열 'OK'·'ZERO_RESULT'·'ERROR'로 바꿔 넘긴다.
// 0건 모양은 아직 받지 못함(api-facts 9절 ❓) — { status: 'ZERO_RESULT' }로 가정(12/3 사람 결정)
// TODO(V-23): 카카오 addressSearch 0건 응답 모양 확인 필요 — 확인 방법: tools/kakao-probe.html에서 '울산 없는로 99999' 실행 → status·result 원문을 api-facts 9절에 기록
export function toCandidates(result, status) {
  if (status === 'ZERO_RESULT') return { status: 'zero', candidates: [] };
  if (status !== 'OK' || !Array.isArray(result)) return { status: 'error', candidates: [] };
  const candidates = [];
  for (const r of result) {
    if (r?.address_type !== 'ROAD_ADDR' || !r.road_address) continue;
    const ra = r.road_address;
    const lat = Number(r.y); // y = 위도(문자열)
    const lng = Number(r.x); // x = 경도(문자열)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    candidates.push({
      label: ra.address_name,
      lat, lng,
      region1: ra.region_1depth_name, // 짧은 이름 "울산"
      region2: ra.region_2depth_name,
      region3: ra.region_3depth_name, // 법정동
      kind: 'road',
    });
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  if (candidates.length) return { status: 'ok', candidates };
  // 결과는 있는데 도로명 주소가 아님(동·읍·리만, 지번 등) → "도로명 주소를 끝까지 입력해 주세요"
  return { status: result.length ? 'notRoad' : 'zero', candidates: [] };
}

// 울산만 판정한다(사업장 자료가 울산뿐, 카드 사람 결정). region_1depth_name은 짧은 이름 "울산"(api-facts 9절)
export function isUlsan(candidate) {
  return candidate?.region1 === '울산';
}

// SDK(autoload=false) + services 준비. 없거나 막히면 거절 → 화면은 "주소 검색을 쓸 수 없어요" 안내
function servicesReady() {
  return new Promise((resolve, reject) => {
    const k = globalThis.kakao;
    if (!k?.maps?.load) { reject(new Error('카카오맵 SDK 없음')); return; }
    const t = setTimeout(() => reject(new Error('카카오맵 SDK 시간 초과')), SDK_WAIT_MS);
    k.maps.load(() => {
      clearTimeout(t);
      if (k.maps.services?.Geocoder) resolve(k.maps.services);
      else reject(new Error('카카오맵 services 라이브러리 없음'));
    });
  });
}

// 주소 검색이 가능한지(SDK·services). 화면 첫 준비에 쓴다
export async function addressSearchAvailable() {
  try { await servicesReady(); return true; } catch { return false; }
}

// PRD 10.8 주소 → 후보. 1회 = addressSearch 1건. 시간 초과면 { status: 'error' }
export async function searchAddress(query) {
  const services = await servicesReady(); // 실패하면 던진다 — 호출한 쪽이 "주소 검색을 쓸 수 없어요"
  const S = services.Status;
  const geocoder = new services.Geocoder();
  const { result, status } = await new Promise((resolve) => {
    const t = setTimeout(() => resolve({ result: null, status: 'ERROR' }), TIMEOUT_MS);
    geocoder.addressSearch(query, (res, st) => {
      clearTimeout(t);
      const name = st === S.OK ? 'OK' : st === S.ZERO_RESULT ? 'ZERO_RESULT' : 'ERROR';
      resolve({ result: res, status: name });
    });
  });
  return toCandidates(result, status);
}
