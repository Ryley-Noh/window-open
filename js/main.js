// js/main.js — 화면 전환과 조립 (PRD 9.1 S1 → S3, 9.3 흐름, 6장 예외 흐름)
// F-REAL: 예시 위치 → 저장된 실제 응답(data/fallback/snapshot/) + data/facilities.json
//         → parseTms·parseNcst·parseSidoRealtime → circleRing·구역 링 → judge() → decideWindowAdvice() → 뷰 모델 → ui/*
// F-LIVE: 키(js/config.js)가 있으면 예시 위치는 지금 자료(API 4종)로 판정. 자료별로 실패하면 decideLiveSources 규칙대로
//         굴뚝·하늘상태는 저장 자료로 대체, 측정소는 W-0, 바람은 판정하지 않음. 키가 없으면 F-REAL처럼 저장 자료로.
// UI-8(사람 12/13): 일반 화면은 키가 없거나 굴뚝(TMS) 지금 자료가 없으면 판정하지 않고 오류 안내(renderLiveError).
//         저장 자료로 대신하는 것(키 없음·굴뚝 실패)은 발표 화면(?demo)에서만 — liveFailMode
// F-01: 도로명 주소 검색(카카오) → 울산이면 그 위치의 기상청 격자(latLonToGrid)·가까운 측정소(nearestStation)로 같은 흐름.
//       예시 3곳도 같은 규칙(고정 격자·직접 지정 측정소 없음). 검색어·좌표는 저장하지 않는다(F-14 전까지).
// F-UI 시나리오(가상 사업장, data/fallback/demo-*.json)는 "시나리오 보기"로 그대로 남긴다.
// F-12·F-13: 키가 있으면 대기정체지수(구·군 코드, data/stagnation_areas.json)와 울산 미세먼지 경보·오존 주의보도 함께 부른다.
//       대기정체 → judge 지역 가산·calmStagnant, 경보 → decideWindowAdvice W-1 + 배너. 실패하면 가산 0·"확인 불가"(PRD 10.4, 8.4.1)
// F-27(PRD v0.8.4 10.2.8): 페이지가 열리면 대형 단지 4곳(data/complexes.json)의 연속지적도를 브이월드에서 받아(JSONP, js/api/vworld.js)
//       메모리에서만 구역을 만든다(약관 제19조 ⑥ — 저장하지 않음). 오기 전·실패한 단지는 원으로 판정하고, 오면 다시 판정한다.
// UI-7: 같은 때 울산 시도 경계도 1회 받아(메모리만) 지도의 울산 밖을 덮는다. 받기 전·실패면 울산 범위 상자 덮개. 그림만 — 판정과 무관.
// 판정·점수·φ는 js/core가 계산하고, 여기서는 표시용 반올림과 모양 맞추기만 한다.
import { getJSON, getText, loadDataGoKrConfig } from './util/http.js';
import { judge, decideWindowAdvice } from './core/grade.js';
import { attachSites, facilityRings } from './core/siteShapes.js';
import { halfAngle } from './core/rules.js';
import { pgClass } from './core/stability.js';
import { solarElevation } from './core/solar.js';
import { parseTms } from './core/tmsParse.js';
import { decideLiveSources } from './core/liveSources.js';
import { latLonToGrid, gridCacheKey } from './core/kmaGrid.js';
import { nearestStation } from './core/station.js';
import { searchAddress, isUlsan, addressSearchAvailable } from './api/kakaoLocal.js';
import { parseNcst, fetchNcst } from './api/kmaNcst.js';
import { parseFcstSky, fetchFcstSky } from './api/kmaFcst.js';
import { parseSidoRealtime, fetchSidoRealtime, fetchAlarms, fetchOzoneAlerts } from './api/airkorea.js';
import { fetchStagnationItem } from './api/kmaLifeIndex.js';
import { stagIssueTimes, pickStagnation } from './core/stagnation.js';
import { alertState, kstYear } from './core/alert.js';
import { fetchTms } from './api/tms.js';
import { fillTemplate, hourLabel, dayHourLabel, renderAlertBanner, renderAdviceCard, renderAdviceEmpty, renderSummary, renderStationCard, renderStationEmpty, renderEvidence, renderSourceBadge, precisionLabel, renderExplainCard, createFacilityLink, markFacilityRows, displayPct, isFolded, createFontScale, fontStorage, applyLevelColors, siteFailedText, isDemoMode, nextFold, openFold, currentFold, liveFailMode, shouldAutoExplain, EXPLAIN_FOLD } from './ui/cards.js';
import { buildExplainInput, resolveExplain } from './core/explain.js';
import { requestExplain, loadGeminiKey, explainErrorCode } from './api/gemini.js';
import { renderMap, renderPlainMap, focusFacility, focusLabel, setMapDetail, mapDetail, setMapMask } from './ui/map.js';
import { createPanelState, renderPanel, renderWhy, renderTopCard, summaryTiles, emptyView } from './ui/panel.js';
import { buildSite, toZone, sidoBoundary, maskRings, withSea } from './core/sites.js';
import { fetchComplexParcels, loadVworldKey, fetchSidoFeatures } from './api/vworld.js';

// F-UI 가상 시나리오 (판정 결과가 파일에 들어 있음)
const DEMOS = {
  w4: 'data/fallback/demo-w4.json',
  w0: 'data/fallback/demo-w0.json',
  high: 'data/fallback/demo-high.json',
  // F-19b 시연 보강(PRD 18.1 D2-1) — 측정소 '나쁨'·경보·대기정체는 가상·모의 값. 실제 예시·실시간 결과에는 넣지 않는다
  w1: 'data/fallback/demo-w1.json',
  alert: 'data/fallback/demo-alert.json',
  calm: 'data/fallback/demo-calm.json',
};

// F-REAL 예시 위치 3곳 — 동 단위 대표 좌표. 사람이 정함(2026-11-29)
// 덕신리·언양읍 = 행정복지센터 좌표(사람 확인). 야음장생포동은 행정복지센터가 사업장 원 안이라(Q-14)
// 동 안의 대안 좌표를 쓴다. F-01: 측정소·격자는 주소 검색과 같은 규칙으로 계산한다(직접 지정하지 않음)
const EXAMPLES = {
  // area = AI 해설 입력의 동 단위 주소(F-15, PRD 11.2) — 예시는 이름이 곧 동 단위
  // sgg = 구·군(F-13 대기정체 지역 코드 찾기, 카카오 region_2depth_name과 같은 표기)
  yaeum:   { label: '울산 남구 야음장생포동', area: '울산 남구 야음장생포동', sgg: '남구', lat: 35.5285, lng: 129.3345 },
  deoksin: { label: '울산 울주군 온산읍 덕신리', area: '울산 울주군 온산읍 덕신리', sgg: '울주군', lat: 35.435116, lng: 129.313395 },
  eonyang: { label: '울산 울주군 언양읍', area: '울산 울주군 언양읍', sgg: '울주군', lat: 35.565378, lng: 129.126114 },
};

const RADIUS_KM = 10; // PRD Q-9 결정 반경 10km (F-03 반경 선택 전까지 고정, index.html 표시와 같음)
const SNAPSHOT_DIR = 'data/fallback/snapshot/';
const GRADE_KEYS = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

// F-LIVE 실시간 요청 — TMS·측정소는 울산 전체 1회. 기상 격자는 위치마다 계산(F-01, PRD 10.3 v0.8.3)
const LIVE_REQ = { areaNm: '울산', sidoName: '울산', alertRegion: '울산' }; // 경보 districtName "울산"(api-facts 6.4·6.5)
// 저장 자료(키 없을 때)의 바람·하늘상태는 이 격자 값 하나뿐이다(data/fallback/snapshot, F-REAL)
const SNAPSHOT_GRID = { nx: 102, ny: 84 };
const LIVE_CACHE_MS = 10 * 60 * 1000; // F-LIVE 카드: 같은 페이지에서 10분 안에 다시 누르면 메모리 캐시(localStorage 안 씀)
const STAG_CACHE_MS = 3 * 60 * 60 * 1000;  // PRD 10.4 생활기상지수 3시간
const ALERT_CACHE_MS = 60 * 60 * 1000;      // PRD 10.6 경보 발령 현황 60분 (일일 한도 500 — api-facts 6절)
const liveCache = new Map(); // id → { at, ttl, promise }

const $ = (id) => document.getElementById(id);
let rulesPromise = null;
let snapshotPromise = null;
let stationsPromise = null;
let areasPromise = null;
let requestSeq = 0; // 마지막으로 누른 버튼만 그린다(늦게 온 이전 응답이 덮어쓰지 않게, PRD 13장 한 번만 확정)

// PRD 8.4 문구는 config/rules.json 한 곳에서 받는다. 한 번만 읽고, 실패하면 다음 클릭에 다시 읽는다(리뷰 참고 3)
function loadRules() {
  if (!rulesPromise) {
    rulesPromise = getJSON('config/rules.json');
    rulesPromise.catch(() => { rulesPromise = null; });
  }
  return rulesPromise;
}

// PRD 10.6 (v0.8.3) 측정소 목록(울산 24곳, WGS84) — data/stations.json. 실패하면 다음 클릭에 다시 읽는다
// 목록이 없으면 측정소를 고르지 못한다 → 측정소 확인 불가(W-0)
function loadStations() {
  if (!stationsPromise) {
    stationsPromise = getJSON('data/stations.json').then((j) => j.stations ?? []);
    stationsPromise.catch(() => { stationsPromise = null; });
  }
  return stationsPromise;
}

// F-13 구·군 → 대기정체지수 areaNo(data/stagnation_areas.json, 사람 승인). 실패하면 다음 클릭에 다시 읽는다
function loadAreas() {
  if (!areasPromise) {
    areasPromise = getJSON('data/stagnation_areas.json').then((j) => j.areas ?? {});
    areasPromise.catch(() => { areasPromise = null; });
  }
  return areasPromise;
}

// F-01 위치 → 판정에 쓸 장소: 집 좌표 + 기상청 격자 + 가까운 측정소(이름·측정망·거리·도로변 여부)
// F-13 areaNo: 구·군이 표에 없으면 null → 대기정체지수 확인 불가(가산 0)
function resolvePlace({ label, area = null, sgg = null, lat, lng }, stations, areas) {
  const near = stations ? nearestStation({ lat, lng }, stations) : null;
  const areaNo = sgg && areas && Object.hasOwn(areas, sgg) ? areas[sgg] : null;
  return { label, area, sgg, areaNo, lat, lng, grid: latLonToGrid(lat, lng), station: near?.name ?? null, near };
}

// ---------- 저장된 실제 응답 읽기 (PRD 12.2 폴백, 13장 독립 실패) ----------

// 파일 하나를 읽고 파싱한다. 실패하면 null — 나머지는 계속한다
async function settle(promise, label) {
  try {
    return await promise;
  } catch (e) {
    console.warn(`${label} 저장 데이터를 읽지 못함:`, e.message);
    return null;
  }
}

// manifest + 사업장 위치 + 응답 3개. 한 번만 읽는다. 어느 하나가 실패해도 나머지는 쓴다
function loadSnapshot() {
  snapshotPromise ??= (async () => {
    const [manifest, facilities] = await Promise.all([
      getJSON(`${SNAPSHOT_DIR}manifest.json`),
      getJSON('data/facilities.json'),
    ]);
    const f = manifest.files;
    const [tms, ncst, stations, fcst] = await Promise.all([
      settle(getJSON(SNAPSHOT_DIR + f.tms.file).then((j) => parseTms(j.response.body.items)), '굴뚝'),
      settle(getJSON(SNAPSHOT_DIR + f.ncst.file).then(parseNcst), '바람'),
      settle(getJSON(SNAPSHOT_DIR + f.airkorea.file).then(parseSidoRealtime), '측정소'),
      // 하늘상태(PRD 10.3.1)는 없어도 된다 — manifest에 없거나 실패하면 null → v0.4 φ 폴백
      f.fcst ? settle(getJSON(SNAPSHOT_DIR + f.fcst.file).then(parseFcstSky), '하늘상태') : null,
    ]);
    return { manifest, facilities: facilities.facilities ?? [], tms, ncst, stations, fcst };
  })();
  snapshotPromise.catch(() => { snapshotPromise = null; }); // 실패하면 다음 클릭에 다시 읽는다
  return snapshotPromise;
}

// ---------- 실시간 자료 (F-LIVE) ----------

// 10분 메모리 캐시. 실패한 호출은 캐시에서 지워 다음 클릭에 다시 부른다
// ttl은 PRD 10장 표가 따로 정한 자료(F-12·F-13)만 넘긴다. 나머지는 F-LIVE 10분 그대로
function cached(id, call, ttl = LIVE_CACHE_MS) {
  const hit = liveCache.get(id);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.promise;
  const promise = call();
  liveCache.set(id, { at: Date.now(), ttl, promise });
  promise.catch(() => { if (liveCache.get(id)?.promise === promise) liveCache.delete(id); });
  return promise;
}

// API 4종을 병렬로(PRD 13장 Promise.allSettled). 오류 문구는 http.js가 키를 가린 것만 나온다
// 기상 2종은 격자별 캐시 키(F-01 ADDR-4) — 격자가 다르면 따로 부른다. TMS·측정소는 울산 전체라 그대로
// F-12·F-13: 대기정체(구·군별 캐시 키)·경보 3종(울산 전체, 올해 KST)을 함께 — 하나가 실패해도 나머지는 계속
async function fetchLive(now, grid, areaNo) {
  const { nx, ny } = grid;
  const issueTimes = stagIssueTimes(now);
  const year = kstYear(now); // 경보 조회 연도 = 지금 KST 연도(검토 R3). 연말 발령·해제 전 건은 한계(보고서)
  const [tms, ncst, air, fcst, stag, pm10, pm25, ozone] = await Promise.allSettled([
    cached('tms', () => fetchTms({ areaNm: LIVE_REQ.areaNm })),
    cached(gridCacheKey('ncst', grid), () => fetchNcst({ nx, ny, now })),
    cached('air', () => fetchSidoRealtime({ sidoName: LIVE_REQ.sidoName })),
    cached(gridCacheKey('fcst', grid), () => fetchFcstSky({ nx, ny, now })),
    areaNo ? cached(`stag:${areaNo}:${issueTimes[0]}`, () => fetchStagnationItem({ areaNo, issueTimes }), STAG_CACHE_MS)
      : Promise.reject(new Error('대기정체지수: 이 구·군의 지역 코드가 없어요')),
    cached(`alarm:PM10:${year}`, () => fetchAlarms({ year, itemCode: 'PM10' }), ALERT_CACHE_MS),
    cached(`alarm:PM25:${year}`, () => fetchAlarms({ year, itemCode: 'PM25' }), ALERT_CACHE_MS),
    cached(`ozone:${year}`, () => fetchOzoneAlerts({ year }), ALERT_CACHE_MS),
  ]);
  const results = { tms, ncst, air, fcst, stag, pm10, pm25, ozone };
  for (const [name, r] of Object.entries(results)) {
    if (r.status === 'rejected') console.warn(`실시간 ${name} 실패:`, r.reason?.message ?? String(r.reason));
  }
  return results;
}

// ---------- 시각 표기 (기기 시간대와 무관하게 문자열 그대로 읽는다) ----------

// 기상청 "20261129" + "0800" → "2026-11-29T08:00+09:00"
function kmaIso(baseDate, baseTime) {
  if (!/^\d{8}$/.test(baseDate ?? '') || !/^\d{4}$/.test(baseTime ?? '')) return null;
  return `${baseDate.slice(0, 4)}-${baseDate.slice(4, 6)}-${baseDate.slice(6)}T${baseTime.slice(0, 2)}:${baseTime.slice(2)}+09:00`;
}

// 에어코리아 "2026-11-29 09:00" → "2026-11-29T09:00+09:00"
function spaceIso(s) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(s ?? '');
  return m ? `${m[1]}T${m[2]}+09:00` : null;
}

// "2026-11-23T23:30+09:00" → "11월 23일 23시 30분" (F-LIVE 저장 자료 배지). 시각이 없으면 text.ui.main.timeUnknown
function monthDayHourLabel(iso, text) {
  const m = /^\d{4}-(\d{2})-(\d{2})T/.exec(iso ?? '');
  return m ? `${Number(m[1])}월 ${Number(m[2])}일 ${hourLabel(iso)}` : text.ui.main.timeUnknown;
}

// ---------- 표시용 반올림 (F-04 D-7) ----------

// 거리·Δ는 소수 1자리
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
// P% 표시(정수 내림, 0 미만은 0)는 cards.js displayPct — 공장 상세 패널(UI-2)과 같은 규칙을 쓰려고 옮김

// ---------- 실제 데이터 → 판정 → 뷰 모델 ----------

// PRD 8.3 (10) 사업장 도형 → 판정 입력 링. 원은 16각형 링, 대형 단지는 앱 실행 때 메모리에서 만든 지적도 구역(F-27, attachSites로 붙임)
// 링이 없으면 judge()가 위치 미확인으로 센다(PRD 8.3 (11))
function toJudgeFacility(f, levelByName) {
  return {
    id: f.tms_name,
    name: f.tms_name,
    rings: facilityRings(f),
    levelPct: levelByName.get(f.tms_name) ?? null,
  };
}

// 측정소 결과 → 카드 모양. 응답에 없거나 측정소 응답 자체가 실패하면 ok:false (W-0)
function stationView(name, stations) {
  const st = stations?.[name];
  if (st) return { name, ...st };
  return { name, ok: false, grades: Object.fromEntries(GRADE_KEYS.map((k) => [k, null])), time: null };
}

// judge() 결과의 사업장 1곳 → 화면용(F-UI 뷰 모델 모양)
// tmsByName(UI-2): 사업장 이름 → parseTms 결과. 패널 표에 쓸 배출구 값(stackCode·측정 시각·항목별 값·기준·기준 대비)만 넘긴다.
// TMS 응답에는 사업자번호·전화·대표자 항목이 없고(api-facts 1절), 여기서도 위 값 말고는 옮기지 않는다
function tmsView(t) {
  if (!t) return null;
  return {
    stacks: t.stacks.map((st) => ({
      stackCode: st.stackCode, time: st.time,
      items: Object.fromEntries(Object.entries(st.items).map(([k, v]) => [k, { value: v.value, std: v.std, pct: v.pct }])),
    })),
  };
}

function facilityView(s, isTop, src, levelByName, tmsByName) {
  return {
    id: s.id, // F-UI2 표 ↔ 지도 연결 식별값(judge 입력 id = tms_name). 화면 연결에만 쓴다
    label: s.name,
    level_pct: displayPct(levelByName.get(s.id) ?? null),
    precision: src?.grade ?? 'unknown',
    // 원, 또는 링이 붙은 구역(F-27 — 지도는 단순화 외곽 그대로, 표시는 "구역(지적도 기준)")
    shapes: (src?.shapes ?? []).filter((sh) => sh.type === 'circle' || (sh.type === 'site' && sh.rings?.length)),
    score: {
      align: s.align, dist: s.dist, level: s.level, total: s.total,
      excluded: s.excluded, inside: s.inside,
      distance_km: round1(s.distanceKm), delta_deg: round1(s.deltaDeg),
    },
    point: s.point,
    top: isTop,
    tms: tmsView(tmsByName?.get(s.id)), // UI-2 공장 상세 패널(없으면 null → "측정 자료가 없어요")
  };
}

// 저장 자료만으로 판정할 때의 입력(F-REAL 그대로, 키 없을 때). 시각은 응답 값 → 없으면 manifest 저장 시각
function snapshotData(snap) {
  const f = snap.manifest.files;
  return {
    source: 'snapshot',
    facilities: snap.facilities, tms: snap.tms, ncst: snap.ncst, stations: snap.stations, fcst: snap.fcst,
    // F-12·F-13 저장 자료에는 대기정체·경보가 없다 → 확인 불가(가산 0, "경보 정보 확인 불가")
    stagItem: null, alertResults: null, now: null,
    times: {
      tms: f.tms.measured_at,
      ncst: kmaIso(snap.ncst?.baseDate, snap.ncst?.baseTime) ?? f.ncst.measured_at,
      airkorea: f.airkorea.measured_at,
      fcst: kmaIso(snap.fcst?.fcstDate, snap.fcst?.fcstTime) ?? f.fcst?.measured_at ?? null,
    },
  };
}

// F-LIVE — 실시간 결과 + decideLiveSources 결정 → 판정 입력. 자료별 출처(use)대로 실시간·저장 자료·없음을 고른다
// 바람·측정소는 저장 자료로 대체하지 않는다(바람 없음 → 판정 안 함, 측정소 없음 → W-0)
function liveData(snap, live, plan, now) {
  const val = (k) => (live[k].status === 'fulfilled' ? live[k].value : null);
  const pick = (use, liveValue, snapValue) => (use === 'live' ? liveValue : use === 'snapshot' ? snapValue : null);
  const timeOf = (source) => plan.badges.find((b) => b.source === source)?.time ?? null;
  return {
    source: 'live',
    facilities: snap.facilities,
    tms: pick(plan.use.tms, val('tms')?.facilities ?? null, snap.tms),
    // 판정 여부·측정소 상태는 decideLiveSources 결과(judge·station)를 그대로 따른다(reviewer R7)
    ncst: plan.judge ? val('ncst') : null,
    stations: plan.station === 'live' ? val('air') : null,
    // 하늘상태는 저장 자료로 대체하지 않는다 → 없으면 sky null → v0.4 폴백 φ(PRD 13장, reviewer R1)
    fcst: plan.use.fcst === 'live' ? val('fcst') : null,
    times: { tms: timeOf('tms'), ncst: timeOf('ncst'), airkorea: timeOf('air'), fcst: timeOf('fcst') },
    // 근거 표 위 안내(reviewer R5): 굴뚝이 저장 자료면 그 시각
    tmsStoredAt: plan.use.tms === 'snapshot' ? timeOf('tms') : null,
    // F-13 대기정체 item(실패 null), F-12 경보 3종 결과([{ ok, rows }]) — 판정 시각 now로 고른다(buildRealView)
    stagItem: val('stag'),
    alertResults: ['pm10', 'pm25', 'ozone'].map((k) => (live[k].status === 'fulfilled' ? { ok: true, rows: live[k].value } : { ok: false, rows: [] })),
    now,
  };
}

// F-LIVE — 실시간 결과 → decideLiveSources 입력. 시각은 실제 기준 시각(TMS mesure_dt, 실황 base, 측정소 dataTime, 예보 첫 시각)
// 하늘상태는 SKY 값이 없으면(null 포함) 받지 못한 것으로 본다 → v0.4 폴백(12/03 사람 결정)
// 측정소는 응답에 이 예시의 짝 측정소가 있어야 성공(reviewer R6 — 배지와 W-0이 서로 맞게)
function liveStatus(live, stationName) {
  const val = (k) => (live[k].status === 'fulfilled' ? live[k].value : null);
  const tms = val('tms');
  const ncst = val('ncst');
  const air = val('air');
  const fcst = val('fcst');
  return {
    // UI-8 1-2: 응답 객체만 있고 사업장 행이 비어 있으면 지금 굴뚝 자료를 받은 것으로 보지 않는다.
    tms: { ok: Array.isArray(tms?.facilities) && tms.facilities.length > 0, time: spaceIso(tms?.measuredAt) },
    ncst: { ok: ncst != null, time: kmaIso(ncst?.baseDate, ncst?.baseTime) },
    air: { ok: air?.[stationName] != null, time: spaceIso(air?.[stationName]?.time) },
    fcst: { ok: fcst?.sky != null, time: kmaIso(fcst?.fcstDate, fcst?.fcstTime) },
  };
}

// 저장 자료의 기준 시각(굴뚝만 대체에 쓴다). 응답이 없으면 null → 배지 "자료 받지 못함"
function snapshotTimes(snap) {
  return { tms: snap.tms != null ? snapshotData(snap).times.tms : null };
}

// PRD 8.3 (11) v0.8.6 — TMS 응답에 있는데 facilities.json에 이름이 없는 사업장을 도형 없이 덧붙인다 → judge()가 위치 미확인으로 센다
// 없으면 받은 목록을 그대로 돌려준다. 점수·등급은 바뀌지 않는다(위치 미확인은 판정에서 빠짐)
export function addUnlisted(facilities, tms) {
  const listed = new Set(facilities.map((f) => f.tms_name));
  const unlisted = [...new Set((tms ?? []).map((t) => t.name))].filter((n) => !listed.has(n));
  if (!unlisted.length) return { facilities, unlisted };
  return { facilities: [...facilities, ...unlisted.map((n) => ({ tms_name: n, shapes: [] }))], unlisted };
}

// PRD 11.4 안전망 — AI 해설에 나오면 안 되는 실명 = facilities.json 이름 + TMS 응답 이름(목록 밖 사업장 포함)
export function mergeRealNames(facilities, tmsNames) {
  return [...new Set([...(facilities ?? []).map((f) => f.tms_name), ...(tmsNames ?? [])])];
}

// PRD 10.2.7 v0.8.6 — 목록 밖 사업장이 있으면 다시 빌드해야 한다. 같은 목록은 콘솔에 한 번만 알린다(구역이 늦게 와 다시 판정해도)
let unlistedWarned = '';
function warnUnlisted(names) {
  const key = names.join(', ');
  if (!names.length || key === unlistedWarned) return;
  unlistedWarned = key;
  console.warn(`facilities.json에 없는 TMS 사업장 ${names.length}곳 — 위치 미확인으로 셈:`, key);
}

// PRD 6장 단계 2~4 — 판정. 바람이 없으면 windError로 돌려준다(F-07 결정 B, F-LIVE 바람 실패)
// data = snapshotData() 또는 liveData() 결과
// phiCfg = config/rules.json의 { sigmaYRatio, windUncertDeg, phiMin } (halfAngle의 cfg, PRD 8.3 (6))
function buildRealView(ex, data, phiCfg) {
  const snap = data; // 아래 판정 코드는 F-REAL 그대로(snap.* 이름)
  const levelByName = new Map((snap.tms ?? []).map((t) => [t.name, t.levelPct]));
  const tmsByName = new Map((snap.tms ?? []).map((t) => [t.name, t])); // UI-2 패널 표(같은 응답, 새 호출 없음)
  const listed = addUnlisted(snap.facilities, snap.tms); // 목록 밖 TMS 사업장 → 위치 미확인(PRD 8.3 (11))
  warnUnlisted(listed.unlisted);
  // F-27 지금 메모리에 있는 구역만 붙인다(없거나 조회 중·실패한 단지는 원 그대로, PRD 10.2.8)
  const located = attachSites(listed.facilities, siteState.zones);
  const facilities = located.map((f) => toJudgeFacility(f, levelByName));
  const home = { lat: ex.lat, lng: ex.lng };
  const station = stationView(ex.station, snap.stations);

  const vec = snap.ncst?.vec ?? null;
  const wsd = snap.ncst?.wsd ?? null;
  // PRD 10.3.1 하늘상태 = 초단기예보 SKY 첫 예보 시각 값. 파일이 없거나 실패하면 null → pgClass null → v0.4 폴백 φ (T32)
  const sky = snap.fcst?.sky ?? null;
  // F-13 대기정체 — 지금 칸 값(PRD 10.4). 없으면 null → 가산 0 + "확인 불가"
  const stag = data.stagItem && data.now ? pickStagnation(data.stagItem, data.now) : null;
  // F-12 경보 — 울산 발령 중이면 active(W-1 + 배너), 받지 못했으면 unknown(PRD 8.4.1)
  const alert = data.alertResults && data.now
    ? alertState(data.alertResults, data.now, LIVE_REQ.alertRegion)
    : { active: false, unknown: true };

  const base = {
    source: data.source,
    base_time: kmaIso(snap.ncst?.baseDate, snap.ncst?.baseTime) ?? data.times.ncst,
    times: { ...data.times, airkorea: spaceIso(station.time) ?? data.times.airkorea },
    tms_stored_at: data.tmsStoredAt ?? null, // F-LIVE: 굴뚝을 저장 자료로 대체했으면 그 시각(근거 표 위 안내, reviewer R5)
    loaded: { tms: snap.tms != null, ncst: snap.ncst != null, airkorea: snap.stations != null, fcst: snap.fcst?.sky != null },
    home: { ...home, label: ex.label, area: ex.area ?? null },
    radius_km: RADIUS_KM,
    tms_names: (snap.tms ?? []).map((t) => t.name), // AI 해설 실명 검사용(runExplain). LLM 입력·화면에는 쓰지 않는다
    station: { ...station, time: spaceIso(station.time), km: ex.near?.km ?? null, mang: ex.near?.mang ?? null, roadside: ex.near?.roadside ?? false },
    grid: data.source === 'snapshot' ? SNAPSHOT_GRID : ex.grid,
    alert,
    // F-13 화면 한 줄·해설 입력 stagnation_index(PRD 11.2)
    stagnation: stag ? { level: stag.level, value: stag.value, slot: stag.slot, issuedAt: stag.issuedAt } : null,
    stagnation_text: stag?.level ?? null,
    sites: siteView(), // F-27 지도 범례 안내(조회 중·실패한 단지)
  };

  // 바람 자료가 없으면 판정하지 않는다(F-07 결정 B, F-LIVE decideLiveSources judge=false)
  if (!snap.ncst) return { ...base, windError: true };

  // PRD 8.3 (6)(6-1) φ는 halfAngle() 한 번으로 정한다: 태양고도 → 안정도 → 허용각.
  // 기준 시각 = 초단기실황 발표 시각(KST). 정온이면 halfAngle이 φ 없이(phi null, calm) 돌려준다.
  // φ 계산도 judge와 같은 try 안에 둔다 — 어느 쪽이 던져도 windError 화면으로(PRD 6장 예외 흐름, 4단계 리뷰 지적 1)
  let h = null;
  let phi = null;
  let r;
  try {
    if (Number.isFinite(wsd)) {
      const refIso = kmaIso(snap.ncst?.baseDate, snap.ncst?.baseTime);
      const solarElevDeg = refIso ? solarElevation(home.lat, home.lng, new Date(refIso)) : null;
      h = halfAngle(wsd, pgClass({ wsd, solarElevDeg, sky }), phiCfg);
      phi = h.phi;
    }
    r = judge({ facilities, home, wind: { vec, wsd }, phi, stagnation: stag?.value ?? null, station, radiusKm: RADIUS_KM });
  } catch (e) {
    console.warn(e.message);
    return { ...base, windError: true };
  }

  const srcByName = new Map(located.map((f) => [f.tms_name, f]));
  return {
    ...base,
    windError: false,
    // halfAngle 결과를 그대로 옮긴다(source 이름만 화면용으로: v0.6 → stability, v0.4 → legacy)
    wind: {
      vec, wsd, calm: r.calm, phi,
      phi_source: h?.source === 'v0.6' ? 'stability' : 'legacy',
      phi_plume: h?.plume ?? null, phi_wind: h?.wind ?? null, cls: h?.cls ?? null,
    },
    grade: r.grade,
    total: r.total,
    // F-UI2 계산식 줄 — judge()의 maxS·bonus 그대로(화면이 다시 더하지 않음, Q-22 출력 추가)
    max_s: r.maxS,
    bonus: r.bonus,
    reasonKey: r.reasonKey,
    // 지도에는 반경 안 전체(scored), 근거 표는 그중 앞 3곳(top) — judge() 정렬 그대로
    facilities: r.scored.map((s, i) => facilityView(s, i < r.top.length, srcByName.get(s.id), levelByName, tmsByName)),
    unlocated: r.unlocated,
    aligned_count: r.alignedCount, // AI 해설 입력 aligned_facility_count(PRD 11.2) — judge() 값 그대로
  };
}

// ---------- 창문 안내 (F-08) ----------

// F-08 결정 C — W-1 이유 문구 템플릿(w1ReasonMeasured·w1ReasonAlert)을 채우는 함수를 text에 넣어 넘긴다
function makeW1Reason(text, station) {
  return (badItem, alert) => {
    if (badItem) {
      const [key, level] = badItem;
      return fillTemplate(text.w1ReasonMeasured, {
        station: station?.name ?? '', item: text.itemNames[key] ?? key, level,
      });
    }
    return fillTemplate(text.w1ReasonAlert, { alertName: alert?.name ?? '' });
  };
}

// F-12 발령 중 경보의 이름("미세먼지(PM10) 경보") — 배너·W-1 이유(w1ReasonAlert)·AI 해설 입력이 같은 이름을 쓴다
// 문구는 config/rules.json text.alert. 단계를 확인하지 못한 오존 행은 levelUnknown
function withAlertName(vm, text) {
  const a = vm.alert;
  if (!a?.active || !text.alert) return vm;
  const t = text.alert;
  const name = fillTemplate(t.name, { item: t.itemNames?.[a.item] ?? a.item, level: a.level ?? t.levelUnknown });
  return { ...vm, alert: { ...a, name } };
}

// PRD 8.4.1 — decideWindowAdvice 결과를 받아 자리 표시자({radius})만 채운다. 문구·조건은 바꾸지 않는다
function buildAdvice(vm, text) {
  const raw = decideWindowAdvice({
    grade: vm.grade,
    reasonKey: vm.reasonKey,
    station: vm.station,
    alert: vm.alert,
    text: { ...text, w1Reason: makeW1Reason(text, vm.station) },
  });
  const vars = { radius: vm.radius_km };
  return { ...raw, headline: fillTemplate(raw.headline, vars), sub: raw.sub.map((s) => fillTemplate(s, vars)) };
}

// ---------- 그리기 ----------

function setStatus(msg) {
  $('status').textContent = msg;
}
// rules.json을 읽기 전·읽지 못했을 때의 상태 문구 — 문구 파일이 없을 때 쓰는 것이라 코드에 둔다(UI-3, 보고서)
const STATUS_LOADING = '데이터를 불러오는 중이에요…';
const STATUS_DEMO_LOADING = '시나리오 데이터를 불러오는 중이에요…';
const STATUS_LOAD_FAILED = '데이터를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';

function badge(textContent, cls = 'badge badge-muted') {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = textContent;
  return s;
}

// 상단 배지 — 저장된 실제 응답은 측정 시각이 파일마다 달라서 모두 적는다(F-REAL, PRD 13장 데이터 신선도)
// UI-5: 자료 종류 배지와 받지 못한 자료(경고)는 첫 화면 root, 자료별 기준 시각 칩은 "판정 계산 자세히" 안 times
function renderSnapshotBadge(root, times, vm, text) {
  const u = text.ui.main;
  const n = u.sourceNames;
  const none = (name) => fillTemplate(u.noData, { name });
  root.replaceChildren(badge(u.snapshotBadge));
  times.replaceChildren();
  const t = vm.times;
  const put = (ok, label, name) => (ok ? times.append(badge(label)) : root.append(badge(none(name), 'badge badge-warn')));
  put(vm.loaded.tms, fillTemplate(u.snapTime, { name: n.tms, time: dayHourLabel(t.tms) }), n.tms);
  put(vm.loaded.ncst, fillTemplate(u.snapWind, { time: dayHourLabel(t.ncst) }), n.ncst);
  put(vm.loaded.airkorea, fillTemplate(u.snapTime, { name: n.air, time: dayHourLabel(t.airkorea) }), n.air);
  // 하늘상태는 예보 값이라 "예보"를 붙인다(측정값과 구분). 없으면 안정도 미반영(근거 표 머리글이 알려 줌)
  put(vm.loaded.fcst, fillTemplate(u.snapSky, { time: dayHourLabel(t.fcst) }), n.fcst);
}

// F-LIVE 상단 배지 — decideLiveSources 배지 목록 그대로. 실시간은 실제 기준 시각, 대체는 "저장 자료(○월 ○일 ○시)"
// F-01: 바람·하늘상태는 그 위치의 격자 번호를 적는다
// 자료 이름·꼬리 문구는 text.ui.main(UI-3). 받지 못한 자료도 칸 이름은 "자료 없음"(바꿀 말 표)
// UI-5: 실시간 칩은 "판정 계산 자세히" 안 times, 저장 자료로 대체·자료 없음(경고)은 첫 화면 root
const LIVE_TAIL = { ncst: 'liveNcstTail', fcst: 'liveFcstTail' };
function renderLiveBadge(root, times, plan, grid, text) {
  const u = text.ui.main;
  root.replaceChildren(badge(u.liveBadge));
  times.replaceChildren();
  for (const b of plan.badges) {
    const name = u.sourceNames[b.source];
    const tail = LIVE_TAIL[b.source] ? fillTemplate(u[LIVE_TAIL[b.source]], { nx: grid.nx, ny: grid.ny }) : '';
    if (b.kind === 'live') times.append(badge(fillTemplate(u.liveTime, { name, time: b.time ? dayHourLabel(b.time) : u.timeUnknown, tail })));
    else if (b.kind === 'snapshot') root.append(badge(fillTemplate(u.liveSnapshot, { name, time: monthDayHourLabel(b.time, text) }), 'badge badge-warn'));
    else root.append(badge(fillTemplate(u.noData, { name }), 'badge badge-warn'));
  }
}

// UI-6 펼치기 버튼 3개(왜 그런가요? · AI 해설 보기 · 계산 과정 보기) — 판정 결과가 있을 때만 보인다.
// 숨길 때(처음 상태·불러오는 중·바람 오류 — UI-5 R2)는 열린 내용도 닫는다. 지도 칸은 늘 남는다(UI-6 1.2, UI-5 R3)
function showJudgeParts(show) {
  for (const b of document.querySelectorAll('button.fold-btn[data-fold]')) b.hidden = !show;
  if (!show) openFold(null);
  const detailBtn = $('map-detail'); // "지도 더 보기"는 판정 결과 지도에서만(처음 지도·바람 오류 지도에는 켤 층이 없음)
  if (detailBtn) detailBtn.hidden = !show;
  // UI-6 R10 숨길 때 눌림 상태도 푼다(지도 쪽 자세히 상태는 renderPlainMap이 끔) — 다음 결과가 기본 보기로 시작
  if (!show && detailBtn) detailBtn.setAttribute('aria-pressed', 'false');
}

// UI-6 내용이 바뀔 때 짧은 페이드(CSS .is-fresh, 움직임 줄이기 설정이면 없음)
function fresh(...nodes) {
  for (const n of nodes) {
    if (!n) continue;
    n.classList.remove('is-fresh');
    void n.offsetWidth; // 같은 class를 다시 붙여도 애니메이션이 다시 돌게
    n.classList.add('is-fresh');
  }
}

// UI-6 1.2 판정 중 — 칸 크기는 그대로, aria-busy
function setBusy(on) {
  const r = $('result');
  if (on) r.setAttribute('aria-busy', 'true');
  else r.removeAttribute('aria-busy');
}

// UI-6 1.1 처음 상태(주소 고르기 전)·1.2 불러오는 중 — 같은 칸에 기다림 문구(emptyView). 앞 결과의 선택·패널·해설은 버린다
function renderWaiting(text, loading) {
  const view = emptyView(text, loading);
  facilityLink.reset();
  panelState.sync(null);
  panelView = null;
  $('source-badge').replaceChildren();
  $('source-times')?.replaceChildren();
  renderAlertBanner($('alert-banner'), {}, text);
  renderAdviceEmpty($('advice-body'), view);
  renderSummary($('summary'), view.summary);
  renderStationEmpty($('station-card'), view, text);
  renderTopCard($('top-card'), null, text, view.top);
  showJudgeParts(false);
  fresh($('advice-card'), $('station-card'), $('top-card'));
}

// UI-6 1.1 처음 지도 — 울산 전체(initialView) + 사업장 대략 위치(중립색 테두리, 메모리에 있는 구역 포함) + 지도 위 안내(startHint)
async function renderStartMap(text, isCurrent) {
  let facilities = [];
  try {
    const snap = await loadSnapshot();
    facilities = attachSites(snap.facilities, siteState.zones)
      .map((f) => ({ shapes: (f.shapes ?? []).filter((sh) => sh.type === 'circle' || (sh.type === 'site' && sh.rings?.length)) }));
  } catch (e) {
    console.warn('처음 지도 — 사업장 위치를 읽지 못함(지도만 보임):', e?.message ?? e);
  }
  if (!isCurrent()) return;
  renderPlainMap($('map'), $('map-legend'), { facilities, hint: text.ui.map.startHint }, text, isCurrent);
}

// UI-6 처음 상태로(페이지를 열 때·울산 밖 주소·읽기 실패 R3) — 결과 칸은 숨기지 않고 내용만 기다림으로(F-01 검토 A: 앞 결과는 지운다)
// startSeq: 처음 상태를 그린 요청 번호 — 구역이 늦게 와도 그사이 다른 요청이 시작됐으면 처음 지도를 다시 그리지 않는다(R5)
let startSeq = -1;
function showStart(text) {
  const seq = requestSeq;
  startSeq = seq;
  lastPlace = null;
  renderWaiting(text, false);
  renderStartMap(text, () => seq === requestSeq && lastPlace == null);
}

// F-07 결정 B — 바람이 없으면 "바람 정보를 불러오지 못했어요"만. 창문 문구는 내지 않는다. 측정소 카드는 그대로
// UI-6: 지도 칸은 남기고(우리 집 표시만) 요약 "바람" 칸에 오류 문구(UI-5 R3)
function renderWindError(vm, text, isCurrent = () => true) {
  const body = $('advice-body');
  // UI-1 미룬 R12 — 앞 결과의 창문 그림 상태가 남지 않게
  delete body.dataset.advice;
  delete body.dataset.rule;
  const h = document.createElement('h2');
  h.className = 'advice-headline';
  h.tabIndex = -1;
  h.textContent = text.ui.main.windError;
  body.replaceChildren(h);
  renderSummary($('summary'), summaryTiles(vm, text));
  renderAlertBanner($('alert-banner'), vm, text); // F-12 경보는 바람과 무관하게 띄운다
  // UI-2 앞 결과의 선택·패널·정보 상자를 버린다(숨긴 지도 영역의 패널이 Esc·포커스 복원에 남지 않게, Codex 2차 고칠 것 1)
  facilityLink.reset();
  panelState.sync(null);
  panelView = null;
  const info = $('map-info');
  if (info) { info.hidden = true; info.replaceChildren(); }
  explainGen++; // 진행 중인 해설 요청이 이 화면에 그려지지 않게(검토 S1). 해설 카드는 아래 showJudgeParts로 숨김
  explainShown = null;
  explainStart = null;
  // UI-5: 측정소 6타일은 첫 화면(측정소 이름·거리·측정망 안내 포함) — 펼치지 않아도 보인다(F-07 결정 B)
  renderStationCard($('station-card'), vm, text);
  renderTopCard($('top-card'), vm, text); // 판정이 없으므로 오류 문구
  showJudgeParts(false);
  renderPlainMap($('map'), $('map-legend'), { home: vm.home }, text, isCurrent);
  fresh($('advice-card'), $('station-card'), $('top-card'));
}

// UI-8 1-2(사람 12/13) 지금 자료(키·굴뚝)를 받지 못함 — 일반 화면에서는 저장 자료로 대신하지 않고 판정도 하지 않는다.
// 큰 글씨·작은 글씨 = text.ui.error, "다시 시도"(retry = 같은 위치로 다시 showPlace). 창문 그림은 "확인"(물음표),
// 요약 3칸·측정소·사업장 카드는 처음 상태(기다림), 지도는 우리 집만, 펼치기 버튼은 숨김
function renderLiveError(home, text, isCurrent, retry) {
  const view = emptyView(text, false);
  facilityLink.reset();
  panelState.sync(null);
  panelView = null;
  const info = $('map-info');
  if (info) { info.hidden = true; info.replaceChildren(); }
  explainGen++; // 진행 중인 해설 요청이 이 화면에 그려지지 않게
  explainShown = null;
  explainStart = null;
  $('source-badge').replaceChildren();
  $('source-times')?.replaceChildren();
  renderAlertBanner($('alert-banner'), {}, text);
  const body = $('advice-body');
  renderAdviceEmpty(body, { headline: text.ui.error.headline, reason: text.ui.error.reason });
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'explain-btn retry-btn';
  btn.textContent = text.ui.error.retry;
  btn.addEventListener('click', retry);
  body.querySelector('.advice-main')?.append(btn);
  renderSummary($('summary'), view.summary);
  renderStationEmpty($('station-card'), view, text);
  renderTopCard($('top-card'), null, text, view.top);
  showJudgeParts(false);
  renderPlainMap($('map'), $('map-legend'), { home }, text, isCurrent);
  fresh($('advice-card'), $('station-card'), $('top-card'));
}

// F-01 근거 표 위 한 줄 — 판정에 쓴 위치·바람 격자·측정소(이름·거리)
function placeLine(vm, text) {
  const u = text.ui.main;
  const parts = [fillTemplate(u.placeHome, { label: vm.home.label })];
  if (vm.grid) parts.push(fillTemplate(u.placeGrid, { nx: vm.grid.nx, ny: vm.grid.ny }));
  const st = vm.station;
  parts.push(!st?.name ? u.placeNoStation
    : st.km != null ? fillTemplate(u.placeStationKm, { name: st.name, km: round1(st.km) }) : fillTemplate(u.placeStation, { name: st.name }));
  return parts.join(' · ');
}

// F-UI2 근거 표 ↔ 지도 연결 — 누른 사업장 id 하나. 지도를 못 불러왔으면 focusFacility가 false로 지나간다
const facilityLink = createFacilityLink({ focusMap: focusFacility, markRows: markFacilityRows, refocusLabel: focusLabel });

// ---------- UI-2 공장 상세 패널 ----------
// 패널은 표 ↔ 지도 선택(facilityLink.current)을 따라 열리고 닫힌다. ×·Esc로 닫으면 선택도 풀고 연 요소로 포커스를 돌려준다
// PANEL_FOCUS_ON_OPEN: 지도 이름표·도형으로 열 때 패널 제목으로 포커스(UI-2 S4 A, 사람 결정 12/7). 표 버튼으로 열 때는 포커스를 옮기지 않는다(누른 버튼 유지)
const PANEL_FOCUS_ON_OPEN = true;
let panelView = null; // { vm, text } — 지금 화면 결과

function openPanel(id) {
  const aside = $('fac-panel');
  const f = panelView?.vm.facilities.find((x) => x.id === id);
  if (!aside || !f) return false; // 지도에 없는 사업장 — 패널 상태를 열린 채로 두지 않는다
  renderPanel(aside, f, panelView.vm, panelView.text, { onClose: closePanelByUser });
  aside.hidden = false;
  return true;
}

// 지도에서 연 패널 — 제목으로 포커스(좁은 화면에서는 지도 아래 패널이 보이도록 스크롤 허용)
function focusPanelTitle(id) {
  if (!PANEL_FOCUS_ON_OPEN || id == null || panelState.current !== id) return;
  $('fac-panel')?.querySelector('.panel-title')?.focus();
}

function hidePanel() {
  const aside = $('fac-panel');
  if (!aside) return;
  aside.hidden = true;
  aside.replaceChildren();
}

// 닫은 뒤 포커스 — 연 요소가 아직 있으면 거기로, 지도 이름표처럼 다시 그려져 사라졌으면 그 사업장 이름표·표 버튼으로.
// 표 버튼은 접힌 곳(닫힌 <details>) 밖에 있는 것만 — 모두 접힌 곳 안이면 "지도 자세히" 버튼으로(UI-2 재확인 참고, UI-3)
function tableButtonOf(id) {
  return [...document.querySelectorAll('button.fac-link[data-fac-id]')].find((b) => b.dataset.facId === id && !isFolded(b)) ?? null;
}
function restorePanelFocus(opener, id) {
  if (opener?.isConnected && !isFolded(opener)) { opener.focus({ preventScroll: true }); return; }
  if (id != null && focusLabel(id)) return;
  (tableButtonOf(id) ?? $('map-detail'))?.focus({ preventScroll: true });
}

const panelState = createPanelState({ open: openPanel, close: hidePanel, restoreFocus: restorePanelFocus });

// ×·Esc — 표·지도 강조를 먼저 풀고(이름표가 다시 그려짐) 패널을 닫아 포커스를 돌려준다
function releaseLink() {
  const id = panelState.current;
  if (id != null && facilityLink.current === id) facilityLink.toggle(id);
}
function closePanelByUser() {
  releaseLink();
  panelState.dismiss();
}
// Esc — 입력칸·AI 해설 등에서 누른 Esc는 가로채지 않는다(검토 참고 5). 패널·지도·사업장 이름 버튼·문서 본문에서만
function escTarget(t) {
  if (!t || t === document.body) return true;
  return !!t.closest?.('#fac-panel, .col-map, button.fac-link, button.map-fac, button.map-fac-item');
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || panelState.current == null || !escTarget(document.activeElement)) return;
  releaseLink();
  if (panelState.onKey(e)) e.preventDefault();
});

// UI-3 글자 크기 — html 글자 크기 배율(--font-scale)만 바꾼다. 값은 브라우저 저장소(되면)·메모리. 문구는 text.ui.fontScale
const fontScale = createFontScale(fontStorage());
function applyFontScale(announce) {
  // 끝 단계에서도 버튼을 끄지 않는다(누른 버튼의 포커스가 사라지지 않게) — 값은 끝에서 멈추고 지금 크기를 다시 알린다
  document.documentElement.style.setProperty('--font-scale', String(fontScale.value));
  if (!announce) return;
  loadRules().then((r) => {
    const live = $('font-now');
    if (live) live.textContent = fillTemplate(r.text.ui.fontScale.now, { pct: Math.round(fontScale.value * 100) });
  }).catch(() => {});
}
$('font-down')?.addEventListener('click', () => { fontScale.step(-1); applyFontScale(true); });
$('font-up')?.addEventListener('click', () => { fontScale.step(+1); applyFontScale(true); });
applyFontScale(false);
applyLevelColors(document.documentElement); // UI-3 S14 배출 수준 색 — cards.js 값 하나를 CSS 변수로

// UI-2 "지도 자세히" 토글 — 지도 층만 켜고 끈다(다시 판정하지 않음)
$('map-detail')?.addEventListener('click', (e) => {
  const on = setMapDetail(!mapDetail());
  e.currentTarget.setAttribute('aria-pressed', String(on));
});
// 표 두 곳(근거 표·지도에 표시한 사업장 표)의 이름 버튼 — 다시 그려져도 받도록 document에서 한 번만
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('button.fac-link[data-fac-id]');
  if (btn) panelState.sync(facilityLink.toggle(btn.dataset.facId), btn);
});

function renderAll(vm, text, isCurrent) {
  showJudgeParts(true);
  facilityLink.reset();
  // 새 결과(같은 위치 F-27 구역 재판정 포함) — 앞 결과의 패널은 닫는다. 포커스가 패널 안에 있었으면
  // 아래 근거 표를 다시 그린 뒤 그 사업장 표 버튼으로 옮긴다(포커스가 body로 떨어지지 않게, 검토 고칠 것 2)
  const prevPanelId = panelState.current;
  const focusInPanel = !!$('fac-panel')?.contains(document.activeElement);
  panelState.sync(null);
  panelView = { vm, text };
  const detailBtn = $('map-detail');
  if (detailBtn && text.mapDetailToggle) detailBtn.textContent = text.mapDetailToggle;
  renderAlertBanner($('alert-banner'), vm, text); // F-12 안내 카드 위 경보 배너(PRD 8.4.1)
  renderAdviceCard($('advice-body'), vm, text); // UI-6 답 카드 왼쪽
  renderSummary($('summary'), summaryTiles(vm, text)); // UI-6 답 카드 오른쪽 요약 3칸(바람·동네 공기·공기 머무름)
  renderStationCard($('station-card'), vm, text); // UI-5 측정소 6타일(이름·거리·측정망 안내 포함)
  renderTopCard($('top-card'), vm, text); // UI-6 오른쪽 열 "지금 살펴볼 사업장"
  fresh($('advice-card'), $('station-card'), $('top-card'));
  renderWhy($('why-body'), vm, text); // UI-3 "왜 그런가요?" 쉬운 말 이유(+ UI-5 구역 안내)
  renderEvidence($('evidence'), vm, text);
  // F-LIVE reviewer R5 — 실시간 바람과 저장 굴뚝 자료를 섞었으면 근거 표 위에 한 줄(12/03 사람 결정)
  if (vm.tms_stored_at) {
    const p = document.createElement('p');
    p.className = 'advice-note';
    p.textContent = fillTemplate(text.ui.main.tmsStored, { time: monthDayHourLabel(vm.tms_stored_at, text) });
    $('evidence').prepend(p);
  }
  if (vm.source === 'snapshot' || vm.source === 'live') {
    const p = document.createElement('p');
    p.className = 'advice-note';
    p.textContent = placeLine(vm, text);
    $('evidence').prepend(p);
  }
  // F-27 대형 단지 구역을 받지 못했으면 근거 표 아래 한 줄(PRD 10.2.8 "상세 패널에 안내", 사람 결정 12/4).
  // UI-5: 이 문장은 여기와 "왜 그런가요?" 두 곳에만(지도 범례에서는 뺌)
  const failedNote = siteFailedText(vm.sites, text);
  if (failedNote) {
    const p = document.createElement('p');
    p.className = 'advice-note';
    p.textContent = failedNote;
    $('evidence').append(p);
  }
  renderMap($('map'), $('map-legend'), vm, text, isCurrent, { onLabel: (id, el) => {
    const cur = facilityLink.fromMap(id);
    panelState.sync(cur, el);
    // UI-5 B3: 지도에는 있는데 패널을 열 수 없는 사업장(재판정이 겹친 순간)이면 그 이름표로 포커스(body로 떨어지지 않게)
    if (cur != null && panelState.current !== cur) focusLabel(cur);
    else focusPanelTitle(cur);
  } });
  // 패널 안에 있던 포커스 — 지도 이름표는 renderMap이 await 뒤에 다시 그려 지금 것은 곧 사라지므로 건너뛰고,
  // renderMap의 동기 구간(renderList)까지 끝나 근거 표·지도 표가 모두 새 결과인 지금 그 사업장 표 버튼으로(재확인 고칠 것 1·2).
  // 새 결과에 없으면 지도 아래 "지도 자세히" 버튼으로
  if (focusInPanel && prevPanelId != null) (tableButtonOf(prevPanelId) ?? $('map-detail'))?.focus({ preventScroll: true });
  // F-15 AI 해설 — 결과가 새로 그려지면 대기 상태로 되돌린다(UI-8: "AI 해설 보기"를 열 때만 호출, 무료 한도)
  resetExplainCard(vm, text);
}

// ---------- AI 해설 (F-15·F-16, PRD 11장) ----------
// 같은 입력의 AI 해설은 이 Map(메모리)에서 다시 쓴다 — localStorage·파일에 저장하지 않는다. 새로고침하면 사라진다
const explainCache = new Map();
let explainAssetsPromise = null;
// 해설 카드 세대 번호 — 결과를 새로 그릴 때마다(다른 위치·같은 위치 다시 판정·바람 오류 화면) 올린다.
// 요청은 누른 때의 번호를 갖고, 번호가 바뀌었으면 카드에 아무것도 그리지 않는다(검토 S1: 늦게 온 해설이 다른 판정 화면을 덮지 않게)
let explainGen = 0;

let explainShown = null; // 지금 화면 결과의 { vm, text } — 전환을 시작할 때 대기 상태를 다시 그리는 데 쓴다
// UI-8 4: 지금 해설 카드 상태(idle | loading | retry | done)와 지금 결과로 해설을 시작하는 함수 — "AI 해설 보기"를 열 때 쓴다
let explainStatus = 'idle';
let explainStart = null;

function paintExplain(state, text) {
  explainStatus = state.status;
  renderExplainCard($('explain-card'), state, text);
}

// 새 결과 → 대기(빈 칸). "AI 해설 보기"가 열려 있었으면 닫는다 — 다음에 열 때 새 결과로 부른다(UI-8 4-4, 열려 있다고 저절로 부르지 않음)
function resetExplainCard(vm, text) {
  const gen = ++explainGen;
  explainShown = { vm, text };
  explainStart = () => runExplain(vm, text, gen);
  paintExplain({ status: 'idle' }, text);
  if (currentFold() === EXPLAIN_FOLD) openFold(null);
}

// 다른 위치·시나리오를 고르기 시작하면 진행 중인 해설 요청을 무효로 한다(Codex 재검토 S1).
// 화면에는 아직 앞 결과가 있으므로 그 결과의 대기 상태로 되돌린다(새 결과가 실패해도 다시 열면 부를 수 있게)
function cancelExplain() {
  if (explainShown) resetExplainCard(explainShown.vm, explainShown.text);
  else { explainGen++; explainStart = null; }
}

// 시스템 프롬프트(정본 data/prompt_explain.v1.txt)·템플릿 — 파일 이름은 config/rules.json explain
function loadExplainAssets(cfg) {
  explainAssetsPromise ??= Promise.all([getText(cfg.promptFile), getJSON(cfg.templatesFile)])
    .then(([prompt, templates]) => ({ prompt, templates }));
  explainAssetsPromise.catch(() => { explainAssetsPromise = null; });
  return explainAssetsPromise;
}

// "AI 해설 보기" 열기(UI-8 4) → 입력 만들기 → (메모리에 있으면 그대로) → Gemini → 검사 → AI 해설(실명) / 기본 해설
// 판정·창문 안내는 vm 그대로다. LLM 출력은 검사를 통과해야만 쓰고, 실명은 그 뒤에 코드가 되돌린다
// 실패·예외면 "다시 시도" 버튼으로(검토 S1, UI-8 4-2)
async function runExplain(vm, text, gen) {
  const live = () => gen === explainGen;
  const backToButton = () => {
    if (live()) paintExplain({ status: 'retry', onRequest: () => runExplain(vm, text, gen) }, text);
  };
  if (!live()) return;
  paintExplain({ status: 'loading' }, text);
  try {
    const [rulesRes, keyRes, snapRes] = await Promise.allSettled([
      loadRules(), loadGeminiKey(), vm.source === 'fallback' ? Promise.resolve(null) : loadSnapshot(),
    ]);
    if (!live()) return;
    if (rulesRes.status !== 'fulfilled') throw rulesRes.reason;
    const cfg = rulesRes.value.explain;
    const assets = await loadExplainAssets(cfg);
    if (!live()) return;
    // 가상 시나리오(fallback)는 실명이 없다. 실제 자료면 facilities.json과 TMS 응답의 모든 이름이 출력에 나오면 안 된다(PRD 11.4 안전망)
    // 저장 자료를 못 읽어도 nameMap의 실명은 resolveExplain이 함께 검사한다(검토 S6)
    const realNames = mergeRealNames(snapRes.status === 'fulfilled' ? snapRes.value?.facilities : null, vm.tms_names);
    const area = vm.home?.area ?? (vm.source === 'fallback' ? vm.home?.label : null) ?? null;
    const { input, nameMap } = buildExplainInput(vm, {
      area, dirNames: text.validation?.dirNames, limits: cfg.limits, limitW1: cfg.limitW1, precisionLabel,
    });
    console.info('[AI 해설] 입력(익명 — tools/explain-eval.html에 붙여 넣을 수 있음):', JSON.stringify(input));
    const vcfg = {
      forbidden: cfg.forbidden, openWords: cfg.openWords, ignoreTokens: cfg.ignoreTokens, realNames,
      adviceTexts: [text['높음'].headline, text['보통'].headline, text['낮음'].headline, text.w1, text.w0Low, text.w0LowCalm],
      templates: assets.templates, itemNames: text.itemNames,
    };
    const cacheKey = JSON.stringify([input, nameMap]);
    let result = explainCache.get(cacheKey);
    if (!result) {
      const key = keyRes.status === 'fulfilled' ? keyRes.value : null;
      let raw = null;
      let error = null;
      let meta = {};
      if (!key) error = 'noKey';
      else {
        try {
          const r = await requestExplain({ key, model: cfg.model, prompt: assets.prompt, input, timeoutMs: cfg.timeoutMs, retries: cfg.retries });
          raw = r.text;
          meta = { modelVersion: r.modelVersion, ms: r.ms, attempts: r.attempts };
        } catch (e) {
          error = explainErrorCode(e);
        }
      }
      result = { ...resolveExplain({ raw, error, input, nameMap, cfg: vcfg }), ...meta };
      if (result.source === 'ai') explainCache.set(cacheKey, result); // 실패는 다시 누르면 다시 시도
      // 사유 코드·모델은 콘솔에만(화면 문구 아님, 저장 안 함)
      console.info('[AI 해설]', { source: result.source, reason: result.reason, model: cfg.model, modelVersion: result.modelVersion ?? null, ms: result.ms ?? null });
    }
    if (!live()) return;
    paintExplain({ status: 'done', result }, text);
  } catch (e) {
    console.error('AI 해설을 만들지 못함:', e?.message ?? e);
    backToButton();
  }
}

// UI-6 답 카드 큰 글씨로 포커스(주소 후보로 골랐을 때 — 후보 목록이 닫혀 포커스가 사라지지 않게, UI-5 R1 대신)
function focusHeadline() {
  $('advice-body')?.querySelector('.advice-headline')?.focus({ preventScroll: true });
}

function pressed(button) {
  document.querySelectorAll('[data-example], [data-demo]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
}

// 위치(예시 또는 검색한 울산 주소) — PRD 9.3. 키가 있으면 지금 자료(F-LIVE). 키가 없거나 굴뚝 지금 자료가 없으면
// 일반 화면은 오류 안내(UI-8), 발표 화면(?demo)은 저장 자료(F-REAL·F-19)
// place = { label, lat, lng }. 격자·측정소는 resolvePlace로 계산(F-01)
// UI-6 1.2: 페이지 이동·스크롤 없이 같은 칸이 "불러오는 중" → 결과로 바뀐다. focus면 결과를 그린 뒤 답 카드 큰 글씨로
async function showPlace(place, button, { focus = false } = {}) {
  const seq = ++requestSeq;
  const isCurrent = () => seq === requestSeq;
  cancelExplain();
  setStatus(STATUS_LOADING);
  setBusy(true);
  pressed(button);
  loadRules().then((r) => { if (isCurrent()) { renderWaiting(r.text, true); if (focus) focusHeadline(); } }).catch(() => {});
  const [rulesRes, snapRes, cfgRes, stationsRes, areasRes] = await Promise.allSettled([loadRules(), loadSnapshot(), loadDataGoKrConfig(), loadStations(), loadAreas()]);
  if (!isCurrent()) return;
  if (rulesRes.status !== 'fulfilled' || snapRes.status !== 'fulfilled') {
    setStatus(STATUS_LOAD_FAILED);
    setBusy(false);
    console.error(rulesRes.reason ?? snapRes.reason);
    // UI-6 R3 "불러오는 중"이 남지 않게 처음 상태로(규칙 문구가 있을 때만 — 없으면 그릴 문구가 없어 상태 줄 안내만)
    if (rulesRes.status === 'fulfilled') {
      showStart(rulesRes.value.text);
      pressed(null); // P2 처음 상태에는 고른 예시가 없다
      if (focus) focusHeadline(); // P2 큰 글씨가 새로 그려져 포커스가 body로 빠지지 않게
    }
    return;
  }
  const text = rulesRes.value.text;
  if (stationsRes.status !== 'fulfilled') console.warn('측정소 목록을 읽지 못함 — 측정소 확인 불가(W-0):', stationsRes.reason?.message);
  if (areasRes.status !== 'fulfilled') console.warn('대기정체 지역 코드표를 읽지 못함 — 대기정체지수 확인 불가:', areasRes.reason?.message);
  const ex = resolvePlace(place, stationsRes.status === 'fulfilled' ? stationsRes.value : null, areasRes.status === 'fulfilled' ? areasRes.value : null);
  const { sigmaYRatio, windUncertDeg, phiMin } = rulesRes.value;
  const phiCfg = { sigmaYRatio, windUncertDeg, phiMin };
  const snap = snapRes.value;
  const hasKey = cfgRes.status === 'fulfilled' && cfgRes.value != null;
  const demo = isDemoMode(location.search);
  // UI-8 1-2 일반 화면에서 지금 자료가 없으면 — 판정하지 않고 오류 안내. 콘솔에는 사유 코드만(키·URL 없음)
  const showLiveError = (code) => {
    console.warn('지금 자료를 받지 못함 — 오류 안내(판정 안 함):', code);
    lastPlace = null; // 구역이 늦게 와도 이 위치를 다시 판정하지 않는다
    setBusy(false);
    renderLiveError({ label: ex.label, area: ex.area ?? null, lat: ex.lat, lng: ex.lng }, text, isCurrent,
      () => showPlace(place, button, { focus: true }));
    setStatus(text.ui.error.headline);
    if (focus) focusHeadline();
  };

  let vm;
  let placeData;
  let renderBadges;
  let note = '';
  // 여기서는 키만 본다 — 굴뚝 실패는 지금 자료를 받은 뒤 아래에서 따로 판단(tmsOk: true로 넘겨 굴뚝 조건을 빼 둔다)
  const keyMode = liveFailMode({ hasKey, tmsOk: true, demo });
  if (keyMode === 'error') { showLiveError('NO_KEY'); return; }
  if (keyMode === 'snapshot') {
    // 발표 화면(?demo)에서 키 파일이 없거나 자리표시자 그대로 → 호출하지 않고 저장 자료로 판정(F-LIVE 카드, F-19 폴백)
    placeData = snapshotData(snap);
    vm = buildRealView(ex, placeData, phiCfg);
    renderBadges = (root, times) => {
      renderSnapshotBadge(root, times, vm, text);
      root.prepend(badge(text.ui.main.noKey, 'badge badge-warn'));
    };
  } else {
    setStatus(text.ui.main.liveLoading);
    const now = new Date();
    const live = await fetchLive(now, ex.grid, ex.areaNo);
    if (!isCurrent()) return;
    const status = liveStatus(live, ex.station);
    // UI-8 1-2 굴뚝(TMS) 지금 자료가 없으면 일반 화면은 오류 안내. ?demo만 decideLiveSources대로 저장 굴뚝 자료로 대신
    if (liveFailMode({ hasKey, tmsOk: status.tms.ok, demo }) === 'error') { showLiveError('TMS_FAILED'); return; }
    const plan = decideLiveSources({ live: status, snapshot: snapshotTimes(snap) });
    placeData = liveData(snap, live, plan, now);
    vm = buildRealView(ex, placeData, phiCfg);
    renderBadges = (root, times) => renderLiveBadge(root, times, plan, ex.grid, text);
    if (plan.badges.some((b) => b.kind !== 'live')) note = text.ui.main.partial;
  }

  // F-27 구역이 나중에 오면 API를 다시 부르지 않고 이 입력으로 다시 판정한다(refreshForSites)
  lastPlace = { seq, ex, data: placeData, phiCfg, text };
  setBusy(false);
  paintPlace(vm, text, isCurrent);
  renderBadges($('source-badge'), $('source-times'));
  setStatus(fillTemplate(text.ui.main.shown, { label: ex.label, note }));
  if (focus) focusHeadline();
}

function paintPlace(vm0, text, isCurrent) {
  const vm = withAlertName(vm0, text);
  if (vm.windError) renderWindError(vm, text, isCurrent);
  else renderAll({ ...vm, advice: buildAdvice(vm, text) }, text, isCurrent);
}

// 시나리오 보기 (가상 사업장, F-UI 데모) — 실제 데이터 배지와 섞이지 않게 "가상 시나리오" 배지를 붙인다
async function showDemo(key, button) {
  const seq = ++requestSeq; // 시나리오가 뜨면 lastPlace의 seq가 달라져 구역 다시 판정이 건너뛴다
  const isCurrent = () => seq === requestSeq;
  cancelExplain();
  setStatus(STATUS_DEMO_LOADING);
  setBusy(true);
  pressed(button);
  const [rulesRes, demoRes] = await Promise.allSettled([loadRules(), getJSON(DEMOS[key])]);
  if (!isCurrent()) return;
  setBusy(false);
  if (rulesRes.status !== 'fulfilled' || demoRes.status !== 'fulfilled') {
    setStatus(STATUS_LOAD_FAILED);
    console.error(rulesRes.reason ?? demoRes.reason);
    return;
  }
  const text = rulesRes.value.text;
  const { $comment, ...demo0 } = demoRes.value;
  // F-19b 모의 경보도 실제 경로와 같이 이름을 붙인다(배너·W-1 이유·AI 해설 입력이 같은 이름). 대기정체는 파일의 stagnation·stagnation_text 그대로
  // F-UI2 시나리오 사업장은 id가 없어 label을 식별값으로(DEMO-J가 judge에 넣는 id와 같음)
  const demo = withAlertName({ ...demo0, facilities: (demo0.facilities ?? []).map((f) => ({ id: f.label, ...f })) }, text);
  const vm = { ...demo, advice: buildAdvice(demo, text) };

  lastPlace = null; // 시나리오에는 구역 다시 판정이 없다
  renderAll(vm, text, isCurrent);
  renderSourceBadge($('source-badge'), vm, text);
  $('source-times')?.replaceChildren(); // 시나리오는 기준 시각이 배지 하나("저장 자료(○시 기준)")뿐
  $('source-badge').prepend(badge(text.ui.main.demoBadge, 'badge badge-warn'));
  setStatus(fillTemplate(text.ui.main.demoShown, { label: vm.home.label }));
}

// ---------- 대형 단지 구역 (F-27, PRD v0.8.4 10.2.8) ----------
// 상태는 이 변수 하나(메모리)뿐이다 — 파일·localStorage·sessionStorage·IndexedDB에 두지 않는다(약관 제19조 ⑥). 새로고침하면 다시 받는다
// status: loading(조회 중) | done(끝 — 일부 실패 가능) | off(키 없음·정의 파일 못 읽음 → 모두 원, D-a)
// failed = 원으로 판정한 단지 이름(화면 안내), reasons = [{ site_id, code }] 실패 사유 코드(콘솔·점검용, 화면 문구 아님)
const siteState = { status: 'loading', zones: [], failed: [], reasons: [] };
let lastPlace = null; // 마지막으로 그린 위치 판정 입력 { seq, ex, data, phiCfg, text }

// 화면용 요약 — 지도 범례·근거 표 안내가 쓴다(문구는 config/rules.json text.siteLoading·siteFailed·siteAttribution)
function siteView() {
  return { status: siteState.status, failed: [...siteState.failed] };
}

// 구역 조회가 끝나면 지금 화면의 위치 결과만 다시 판정·그리기(같은 입력, API 다시 부르지 않음)
function refreshForSites() {
  const lp = lastPlace;
  // UI-6 처음 상태(결과 없음)면 처음 지도에 받은 구역을 옅게 다시 그린다
  if (!lp && startSeq === requestSeq) {
    const seq = requestSeq; // R5 — 그리기 전에 다른 요청이 시작되면 그리지 않는다
    const isCurrent = () => seq === requestSeq && startSeq === seq;
    loadRules().then((r) => { if (isCurrent()) renderStartMap(r.text, isCurrent); }).catch(() => {});
    return;
  }
  if (!lp || lp.seq !== requestSeq) return;
  const isCurrent = () => lp.seq === requestSeq;
  const vm = buildRealView(lp.ex, lp.data, lp.phiCfg);
  paintPlace(vm, lp.text, isCurrent);
  // 결과가 몇 초 뒤 바뀌므로 상태 줄로 알린다(PRD 13장 접근성 — 스크린리더). 구역이 하나도 없으면 실패 안내
  // 바람 자료 없음 화면은 판정을 하지 않으므로 알리지 않는다(재확인 참고 3, 사람 결정 12/4)
  if (vm.windError) return;
  const msg = siteState.zones.length ? lp.text.siteUpdated : siteFailedText(siteView(), lp.text);
  if (msg) setStatus(msg);
}

async function startSites() {
  const t0 = performance.now();
  const [defRes, keyRes] = await Promise.allSettled([getJSON('data/complexes.json'), loadVworldKey()]);
  const def = defRes.status === 'fulfilled' ? defRes.value : null;
  const complexes = Array.isArray(def?.complexes) ? def.complexes : [];
  const key = keyRes.status === 'fulfilled' ? keyRes.value : null;
  if (!complexes.length || !def?.params || !key) {
    // D-a: 키가 없거나 정의를 못 읽으면 원으로 판정하고 "불러오지 못함" 안내
    siteState.status = 'off';
    // 정의 파일을 못 읽으면 단지 이름을 모른다 → null(그릴 때 text.ui.main.complexFallback "대형 단지")
    siteState.failed = complexes.length ? complexes.map((c) => c.label) : [null];
    siteState.reasons = complexes.map((c) => ({ site_id: c.site_id, code: key ? 'NO_DEFINITION' : 'NO_KEY' }));
    console.info(`대형 단지 구역: 조회 안 함(${key ? '정의 파일 없음' : '브이월드 키 없음'}) — 원으로 판정`);
    refreshForSites();
    return;
  }
  let calls = 0;
  try {
    const out = await fetchComplexParcels(complexes, { key, domain: location.origin, params: def.params });
    calls = out.calls;
    const zones = [];
    const failed = [];
    const why = [];
    const reasons = []; // 실패 사유 코드(SITE-7): edge | area | seed-not-found | too-few-vertices | BUILD_ERROR | 조회 오류 코드
    // 단지마다 따로 만든다 — 한 단지 계산이 예외를 던져도 다른 단지 구역은 그대로(PRD 13장, 검토 F3)
    for (const r of out.results) {
      let code = r.ok ? null : r.code;
      if (!code) {
        try {
          const built = buildSite(r.features, { home: r.complex.center, cfg: def.params, grid: r.complex.grid, maxAreaKm2: r.complex.max_area_km2 ?? null });
          if (built.error) code = built.error;
          else zones.push(toZone(r.complex, built));
        } catch {
          code = 'BUILD_ERROR';
        }
      }
      if (code) { failed.push(r.complex.label); why.push(`${r.complex.site_id}:${code}`); reasons.push({ site_id: r.complex.site_id, code }); }
    }
    siteState.zones = zones;
    siteState.failed = failed;
    siteState.reasons = reasons;
    if (out.stopped) why.unshift(`전체 중단 ${out.stopped}`);
    if (why.length) console.warn(`대형 단지 구역 일부 실패 — 원으로 판정: ${why.join(', ')}`);
  } catch (e) {
    siteState.zones = [];
    siteState.failed = complexes.map((c) => c.label);
    siteState.reasons = complexes.map((c) => ({ site_id: c.site_id, code: typeof e?.code === 'string' ? e.code : 'UNKNOWN' }));
    console.warn('대형 단지 구역 조회 실패 — 원으로 판정:', typeof e?.code === 'string' ? e.code : 'UNKNOWN');
  }
  siteState.status = 'done';
  // 호출 수·걸린 시간만 남긴다(키·좌표 없음)
  console.info(`대형 단지 구역: 호출 ${calls}회 · ${Math.round(performance.now() - t0)}ms · 구역 ${siteState.zones.length}/${complexes.length}곳`);
  refreshForSites();
}

startSites();

// ---------- 울산 밖 지도 덮개 (UI-7, PRD 9.4.1·10.2.8·13장) ----------
// 처음엔 울산 범위 상자 덮개, 시도 경계가 오면 경계 덮개 + 경계선으로 바꿔 그린다(판정·결과는 다시 그리지 않음 — 그림만).
// 경계 좌표는 이 함수 안 변수와 지도 객체(map.js)에만 있다 — 파일·브라우저 저장소·http.js 캐시에 두지 않는다(약관 제19조 ⑥).
async function startMask() {
  let u;
  try {
    u = (await loadRules()).text.ui.map;
  } catch {
    return; // 규칙을 못 읽으면 화면 전체가 오류 안내 — 덮개 없이 둔다
  }
  const m = u.mask;
  const spec = (boundary) => {
    let holes = boundary;
    if (boundary?.length && Array.isArray(m.sea)) {
      const merged = withSea(boundary, m.sea);
      if (merged.failure) console.warn(`[울산 경계] 앞바다 합치기 실패: ${merged.failure}`);
      holes = merged.rings;
    }
    return { rings: maskRings(holes, u.ulsanBox, m.outerBox), outline: boundary, box: u.ulsanBox, maxLevel: u.maxLevel, opacity: m.opacity };
  };
  setMapMask(spec(null)); // 2.1 상자 덮개(경계를 받기 전·못 받으면 그대로)
  const key = await loadVworldKey();
  if (!key) { console.info('울산 경계: 조회 안 함(브이월드 키 없음) — 상자 덮개'); return; }
  const t0 = performance.now();
  try {
    const features = await fetchSidoFeatures({ key, domain: location.origin, point: m.sidoPoint, timeoutMs: m.timeoutMs });
    const b = sidoBoundary(features, { nameIncludes: m.sidoName, simplifyM: m.simplifyM, minAreaKm2: m.minAreaKm2 });
    // 개수·걸린 시간만 남긴다(키·좌표 없음)
    const st = b.stats ?? {};
    if (b.error) { console.warn(`울산 경계를 쓰지 않음(${b.error}) — 상자 덮개`); return; }
    console.info(`울산 경계: 조각 ${st.kept}/${st.pieces} · 꼭짓점 ${st.keptVertices}(원래 ${st.vertices}) · ${Math.round(performance.now() - t0)}ms`);
    setMapMask(spec(b.rings));
  } catch (e) {
    console.warn('울산 경계 조회 실패 — 상자 덮개:', typeof e?.code === 'string' ? e.code : 'UNKNOWN');
  }
}

startMask();

document.querySelectorAll('[data-example]').forEach((btn) => {
  btn.addEventListener('click', () => showPlace(EXAMPLES[btn.dataset.example], btn));
});
document.querySelectorAll('[data-demo]').forEach((btn) => {
  btn.addEventListener('click', () => showDemo(btn.dataset.demo, btn));
});

// UI-6 1.3 발표용 줄(예시 3곳 + 가상 시나리오 6개) — 주소에 ?demo가 있을 때만(일반 화면에는 두지 않음, 사람 결정 12/8 D6)
// UI-8 1-1 면책 전문의 가상 예시 설명(#demo-note)도 ?demo일 때만
if (isDemoMode(location.search)) {
  $('demo-row').hidden = false;
  const demoNote = $('demo-note');
  if (demoNote) demoNote.hidden = false;
}

// UI-6 펼치기 버튼 3개 — 한 번에 하나, 같은 버튼을 다시 누르면 닫힘. 내용·동작은 그대로(지도에서 고르면 markFacilityRows가 "계산 과정 보기"를 연다)
// UI-8 4: "AI 해설 보기"를 열 때 해설 카드가 대기면 바로 부른다(한 번 누르면 해설). 다른 펼치기를 열 때는 부르지 않는다
for (const b of document.querySelectorAll('button.fold-btn[data-fold]')) {
  b.addEventListener('click', () => {
    const opened = openFold(nextFold(currentFold(), b.dataset.fold));
    if (shouldAutoExplain(opened, explainStatus)) explainStart?.();
  });
}

// ---------- 주소 검색 (F-01, PRD 10.8) ----------
// 12/3 사람 결정: 도로명 주소(ROAD_ADDR)만 후보. 울산 밖이면 안내만. 검색어·좌표는 저장하지 않는다.
// UI-8 2: 카카오에는 "울산"을 붙여 보내고 울산 후보만 받는다(kakaoLocal.js). 울산 후보 0건이면 notUlsan → addressUlsanOnly
// 안내 문구는 config/rules.json text.addressRoadOnly·addressUlsanOnly·addressUnavailable·addressSearchFailed·addressNotFound(사람 승인).
// 설정을 읽지 못하면 문구 없이 둔다(입력칸 placeholder가 도로명 예시를 보여 준다)

const addrInput = $('addr');
const addrForm = addrInput.form;
const addrButton = addrForm.querySelector('button[type="submit"]');
// 안내 문구(눈에 보이는 줄)와 후보 목록 — UI-6: 입력칸 아래 떠 있는 상자 #addr-out 안(화면을 밀지 않음)
const addrMsg = document.createElement('p');
addrMsg.className = 'note';
addrMsg.setAttribute('role', 'status');
const addrList = document.createElement('ul');
addrList.className = 'addr-list';
const addrOut = $('addr-out');
addrOut.append(addrMsg, addrList);
// 후보 목록 이름은 rules.json을 읽은 뒤(UI-3 text.ui.main.addrCandidates)
loadRules().then((r) => addrList.setAttribute('aria-label', r.text.ui.main.addrCandidates)).catch(() => {});

// 떠 있는 상자 — 안내나 후보가 있을 때만 열림. Esc·바깥 누르기로 닫힘(UI-6 2절)
function syncAddrOut() {
  addrOut.hidden = !addrMsg.textContent && !addrList.childElementCount;
}
function closeAddrOut() {
  addrMsg.textContent = '';
  addrList.replaceChildren();
  syncAddrOut();
}
addrOut.closest('.search-wrap')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || addrOut.hidden) return;
  const inList = addrOut.contains(document.activeElement);
  closeAddrOut();
  if (inList) addrInput.focus();
  e.stopPropagation();
});
document.addEventListener('pointerdown', (e) => {
  if (!addrOut.hidden && !e.target.closest?.('.search-wrap')) closeAddrOut();
});

// key: text의 주소 문구 키, 또는 text.ui.main의 키(addrSearching·addrCount — UI-3에서 옮김)
async function addrText(key) {
  try {
    const t = (await loadRules()).text;
    return t[key] ?? t.ui?.main?.[key] ?? '';
  } catch {
    return '';
  }
}

function showAddrMsg(msg) {
  addrMsg.textContent = msg;
  syncAddrOut();
}

// 후보를 고르면: 후보 상자를 닫고, 울산이 아니면 안내 후 처음 상태로, 울산이면 그 위치로 판정(포커스는 답 카드 큰 글씨로)
// UI-8 2-4: 후보가 이제 울산만이라 울산 밖 분기는 거의 타지 않는다 — 안전장치로 남김
// 울산 밖: 진행 중인 판정을 무효로 하고(requestSeq) 앞 결과를 지운다 — 앞 결과가 이 주소 결과처럼 보이지 않게(F-01 검토 A).
// UI-6: 칸은 숨기지 않고 처음 상태(1.1)로 되돌린다
async function pickCandidate(c) {
  addrList.replaceChildren();
  if (!isUlsan(c)) {
    ++requestSeq;
    const seq = requestSeq;
    const sSeq = searchSeq;
    pressed(null);
    cancelExplain();
    setBusy(false);
    setStatus('');
    addrInput.focus();
    const [msg, rules] = await Promise.all([addrText('addressUlsanOnly'), loadRules().catch(() => null)]);
    if (seq !== requestSeq || sSeq !== searchSeq) return; // 문구를 받은 뒤에 다시 확인(검토 C)
    if (rules) showStart(rules.text);
    showAddrMsg(msg);
    return;
  }
  showAddrMsg('');
  // AI 해설 입력에는 동 단위만(PRD 11.2) — 도로명·건물번호가 든 label은 화면에만
  const area = [c.region1, c.region2, c.region3].filter(Boolean).join(' ') || null;
  showPlace({ label: c.label, area, sgg: c.region2 ?? null, lat: c.lat, lng: c.lng }, null, { focus: true });
}

function renderCandidates(candidates) {
  addrList.replaceChildren(...candidates.map((c) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c.label;
    b.addEventListener('click', () => pickCandidate(c));
    li.append(b);
    return li;
  }));
  syncAddrOut();
}

let searchSeq = 0; // 마지막 검색 결과만 그린다
async function onSearch() {
  const query = addrInput.value.trim();
  if (!query) return;
  const seq = ++searchSeq;
  renderCandidates([]);
  const searching = await addrText('addrSearching');
  if (seq !== searchSeq) return;
  showAddrMsg(searching);
  let r;
  try {
    r = await searchAddress(query);
  } catch (e) {
    console.warn('주소 검색 불가:', e.message);
    const msg = await addrText('addressUnavailable');
    if (seq === searchSeq) showAddrMsg(msg); // 문구를 받은 뒤에 확인 — 이전 검색 문구가 새 검색을 덮지 않게(검토 C)
    return;
  }
  if (seq !== searchSeq) return;
  if (r.status === 'ok') {
    const count = await addrText('addrCount');
    if (seq !== searchSeq) return;
    showAddrMsg(fillTemplate(count, { n: r.candidates.length }));
    renderCandidates(r.candidates);
    return;
  }
  // 오류·시간 초과 / 0건 / 울산 밖만(UI-8) / 결과는 있으나 도로명 아님(12/4 사람 결정: 0건은 addressNotFound)
  const key = r.status === 'error' ? 'addressSearchFailed' : r.status === 'zero' ? 'addressNotFound'
    : r.status === 'notUlsan' ? 'addressUlsanOnly' : 'addressRoadOnly';
  const msg = await addrText(key);
  if (seq === searchSeq) showAddrMsg(msg);
}

addrForm.addEventListener('submit', (e) => {
  e.preventDefault();
  onSearch(); // 버튼과 Enter 모두
});

// SDK·services가 준비되면 입력칸을 켠다. 없으면 머리 띠 아래 줄에 안내 + "예시 위치로 보기" 실제 예시 3곳(UI-6 1.3)
addressSearchAvailable().then(async (ok) => {
  if (!ok) {
    $('addr-fallback-msg').textContent = await addrText('addressUnavailable');
    loadRules().then((r) => $('addr-fallback').setAttribute('aria-label', r.text.ui.demo.fallbackLabel)).catch(() => {});
    $('addr-fallback').hidden = false;
    return;
  }
  addrInput.disabled = false;
  addrButton.disabled = false;
});

// UI-6 1.1 처음 연 상태 — 결과 칸은 늘 보이고, 내용은 기다림 문구 + 처음 지도(주소 없이). rules.json을 못 읽으면 상태 줄로 알림
loadRules().then((r) => {
  if (requestSeq === 0) showStart(r.text);
}).catch((e) => {
  setStatus(STATUS_LOAD_FAILED);
  console.error(e);
});
