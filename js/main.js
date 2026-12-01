// js/main.js — 화면 전환과 조립 (PRD 9.1 S1 → S3, 9.3 흐름, 6장 예외 흐름)
// F-REAL: 예시 위치 → 저장된 실제 응답(data/fallback/snapshot/) + data/facilities.json
//         → parseTms·parseNcst·parseSidoRealtime → circleRing → judge() → decideWindowAdvice() → 뷰 모델 → ui/*
// F-UI 시나리오(가상 사업장, data/fallback/demo-*.json)는 "시나리오 보기"로 그대로 남긴다.
// 판정·점수·φ는 js/core가 계산하고, 여기서는 표시용 반올림과 모양 맞추기만 한다.
import { getJSON } from './util/http.js';
import { judge, decideWindowAdvice } from './core/grade.js';
import { circleRing } from './core/zone.js';
import { halfAngle } from './core/rules.js';
import { pgClass } from './core/stability.js';
import { solarElevation } from './core/solar.js';
import { parseTms } from './core/tmsParse.js';
import { parseNcst } from './api/kmaNcst.js';
import { parseFcstSky } from './api/kmaFcst.js';
import { parseSidoRealtime } from './api/airkorea.js';
import { fillTemplate, dayHourLabel, renderAdviceCard, renderStationCard, renderEvidence, renderSourceBadge } from './ui/cards.js';
import { renderMap } from './ui/map.js';

// F-UI 가상 시나리오 (판정 결과가 파일에 들어 있음)
const DEMOS = {
  w4: 'data/fallback/demo-w4.json',
  w0: 'data/fallback/demo-w0.json',
  high: 'data/fallback/demo-high.json',
};

// F-REAL 예시 위치 3곳 — 동 단위 대표 좌표와 짝 측정소(저장 응답 24곳 중 이름). 사람이 정함(2026-11-29)
// 덕신리·언양읍 = 행정복지센터 좌표(사람 확인). 야음장생포동은 행정복지센터가 사업장 원 안이라(Q-14)
// 동 안의 대안 좌표를 쓴다. 근접 측정소 자동 선택은 다음 카드
const EXAMPLES = {
  yaeum:   { label: '울산 남구 야음장생포동', lat: 35.5285, lng: 129.3345, station: '여천동(울산)' },
  deoksin: { label: '울산 울주군 온산읍 덕신리', lat: 35.435116, lng: 129.313395, station: '덕신리' },
  eonyang: { label: '울산 울주군 언양읍', lat: 35.565378, lng: 129.126114, station: '삼남읍' },
};

const RADIUS_KM = 10; // PRD Q-9 결정 반경 10km (F-03 반경 선택 전까지 고정, index.html 표시와 같음)
const SNAPSHOT_DIR = 'data/fallback/snapshot/';
const GRADE_KEYS = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

const $ = (id) => document.getElementById(id);
let rulesPromise = null;
let snapshotPromise = null;
let requestSeq = 0; // 마지막으로 누른 버튼만 그린다(늦게 온 이전 응답이 덮어쓰지 않게, PRD 13장 한 번만 확정)

// PRD 8.4 문구는 config/rules.json 한 곳에서 받는다. 한 번만 읽고, 실패하면 다음 클릭에 다시 읽는다(리뷰 참고 3)
function loadRules() {
  if (!rulesPromise) {
    rulesPromise = getJSON('config/rules.json');
    rulesPromise.catch(() => { rulesPromise = null; });
  }
  return rulesPromise;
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

// ---------- 표시용 반올림 (F-04 D-7) ----------

// 거리·Δ는 소수 1자리
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
// P%는 정수로 내림, 0 미만은 0. 반올림하면 69.6%가 "70%·▲"로 보이는데 점수는 1점(70% 미만)이 되어 어긋나므로 내림
const displayPct = (v) => (v == null ? null : Math.max(0, Math.floor(v)));

// ---------- 실제 데이터 → 판정 → 뷰 모델 ----------

// PRD 8.3 (10) facilities.json 도형 → 판정 입력 링. 원(circle)만 링으로 바꾼다(site 도형은 아직 없음)
// 링이 없으면 judge()가 위치 미확인으로 센다(PRD 8.3 (11))
function toJudgeFacility(f, levelByName) {
  const circles = (f.shapes ?? []).filter((s) => s.type === 'circle');
  return {
    id: f.tms_name,
    name: f.tms_name,
    rings: circles.map((s) => circleRing({ lat: s.lat, lng: s.lng }, s.r_km)),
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
function facilityView(s, isTop, src, levelByName) {
  return {
    label: s.name,
    level_pct: displayPct(levelByName.get(s.id) ?? null),
    precision: src?.grade ?? 'unknown',
    shapes: (src?.shapes ?? []).filter((sh) => sh.type === 'circle'),
    score: {
      align: s.align, dist: s.dist, level: s.level, total: s.total,
      excluded: s.excluded, inside: s.inside,
      distance_km: round1(s.distanceKm), delta_deg: round1(s.deltaDeg),
    },
    point: s.point,
    top: isTop,
  };
}

// PRD 6장 단계 2~4 — 저장 데이터로 판정. 바람이 없으면 judge()가 던지고 windError로 돌려준다(F-07 결정 B)
// phiCfg = config/rules.json의 { sigmaYRatio, windUncertDeg, phiMin } (halfAngle의 cfg, PRD 8.3 (6))
function buildRealView(ex, snap, phiCfg) {
  const levelByName = new Map((snap.tms ?? []).map((t) => [t.name, t.levelPct]));
  const facilities = snap.facilities.map((f) => toJudgeFacility(f, levelByName));
  const home = { lat: ex.lat, lng: ex.lng };
  const station = stationView(ex.station, snap.stations);
  const files = snap.manifest.files;

  const vec = snap.ncst?.vec ?? null;
  const wsd = snap.ncst?.wsd ?? null;
  // PRD 10.3.1 하늘상태 = 초단기예보 SKY 첫 예보 시각 값. 파일이 없거나 실패하면 null → pgClass null → v0.4 폴백 φ (T32)
  const sky = snap.fcst?.sky ?? null;
  const alert = { active: false, unknown: true }; // 경보 API는 아직 연결 전 → "경보 정보 확인 불가"(PRD 8.4.1)

  const base = {
    source: 'snapshot',
    base_time: kmaIso(snap.ncst?.baseDate, snap.ncst?.baseTime) ?? files.ncst.measured_at,
    times: {
      tms: files.tms.measured_at,
      ncst: kmaIso(snap.ncst?.baseDate, snap.ncst?.baseTime) ?? files.ncst.measured_at,
      airkorea: spaceIso(station.time) ?? files.airkorea.measured_at,
      fcst: kmaIso(snap.fcst?.fcstDate, snap.fcst?.fcstTime) ?? files.fcst?.measured_at ?? null,
    },
    loaded: { tms: snap.tms != null, ncst: snap.ncst != null, airkorea: snap.stations != null, fcst: snap.fcst?.sky != null },
    home: { ...home, label: ex.label },
    radius_km: RADIUS_KM,
    station: { ...station, time: spaceIso(station.time) },
    alert,
  };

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
    r = judge({ facilities, home, wind: { vec, wsd }, phi, stagnation: null, station, radiusKm: RADIUS_KM });
  } catch (e) {
    console.warn(e.message);
    return { ...base, windError: true };
  }

  const srcByName = new Map(snap.facilities.map((f) => [f.tms_name, f]));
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
    reasonKey: r.reasonKey,
    // 지도에는 반경 안 전체(scored), 근거 표는 그중 앞 3곳(top) — judge() 정렬 그대로
    facilities: r.scored.map((s, i) => facilityView(s, i < r.top.length, srcByName.get(s.id), levelByName)),
    unlocated: r.unlocated,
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

function badge(textContent, cls = 'badge badge-muted') {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = textContent;
  return s;
}

// 상단 배지 — 저장된 실제 응답은 측정 시각이 파일마다 달라서 모두 적는다(F-REAL, PRD 13장 데이터 신선도)
function renderSnapshotBadge(root, vm) {
  root.replaceChildren(badge('저장된 데이터(측정 시각별)'));
  const t = vm.times;
  root.append(badge(vm.loaded.tms ? `굴뚝 ${dayHourLabel(t.tms)}` : '굴뚝 자료 없음'));
  root.append(badge(vm.loaded.ncst ? `바람 ${dayHourLabel(t.ncst)} · 울산 남구 격자 값(모든 예시 공통)` : '바람 자료 없음'));
  root.append(badge(vm.loaded.airkorea ? `측정소 ${dayHourLabel(t.airkorea)}` : '측정소 자료 없음'));
  // 하늘상태는 예보 값이라 "예보"를 붙인다(측정값과 구분). 없으면 안정도 미반영(근거 표 머리글이 알려 줌)
  root.append(badge(vm.loaded.fcst ? `하늘상태 ${dayHourLabel(t.fcst)} 예보 · 울산 남구 격자 값(모든 예시 공통)` : '하늘상태 자료 없음'));
}

// 결과 영역 공통 — 지도·근거를 보이거나 숨긴다(바람이 없으면 판정 결과를 그리지 않음)
// .col-map·.card는 CSS display가 있어 hidden 속성이 덮이므로 style.display로 숨긴다
function showJudgeParts(show) {
  for (const node of [$('evidence'), document.querySelector('.col-map')]) node.style.display = show ? '' : 'none';
}

// F-07 결정 B — 바람이 없으면 "바람 정보를 불러오지 못했어요"만. 창문 문구는 내지 않는다. 측정소 카드는 그대로
function renderWindError(vm, text) {
  const card = $('advice-card');
  card.className = 'card advice-card';
  const h = document.createElement('h2');
  h.className = 'advice-headline';
  h.textContent = '바람 정보를 불러오지 못했어요';
  card.replaceChildren(h);
  renderStationCard($('station-card'), vm, text);
  showJudgeParts(false);
}

function renderAll(vm, text, isCurrent) {
  showJudgeParts(true);
  renderAdviceCard($('advice-card'), vm, text);
  renderStationCard($('station-card'), vm, text);
  renderEvidence($('evidence'), vm, text);
  renderMap($('map'), $('map-legend'), vm, text, isCurrent);
}

function pressed(button) {
  document.querySelectorAll('[data-example], [data-demo]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
}

// 예시 위치 (실제 저장 데이터) — PRD 9.3 S1 → S3
async function showExample(key, button) {
  const seq = ++requestSeq;
  const isCurrent = () => seq === requestSeq;
  setStatus('저장된 데이터를 불러오는 중이에요…');
  pressed(button);
  const [rulesRes, snapRes] = await Promise.allSettled([loadRules(), loadSnapshot()]);
  if (!isCurrent()) return;
  if (rulesRes.status !== 'fulfilled' || snapRes.status !== 'fulfilled') {
    setStatus('데이터를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    console.error(rulesRes.reason ?? snapRes.reason);
    return;
  }
  const text = rulesRes.value.text;
  const ex = EXAMPLES[key];
  const { sigmaYRatio, windUncertDeg, phiMin } = rulesRes.value;
  const vm = buildRealView(ex, snapRes.value, { sigmaYRatio, windUncertDeg, phiMin });

  $('result').hidden = false;
  renderSnapshotBadge($('source-badge'), vm);
  if (vm.windError) {
    renderWindError(vm, text);
  } else {
    renderAll({ ...vm, advice: buildAdvice(vm, text) }, text, isCurrent);
  }
  setStatus(`${ex.label} 결과를 표시했어요.`);
  $('result').scrollIntoView({ block: 'start' });
}

// 시나리오 보기 (가상 사업장, F-UI 데모) — 실제 데이터 배지와 섞이지 않게 "가상 시나리오" 배지를 붙인다
async function showDemo(key, button) {
  const seq = ++requestSeq;
  const isCurrent = () => seq === requestSeq;
  setStatus('시나리오 데이터를 불러오는 중이에요…');
  pressed(button);
  const [rulesRes, demoRes] = await Promise.allSettled([loadRules(), getJSON(DEMOS[key])]);
  if (!isCurrent()) return;
  if (rulesRes.status !== 'fulfilled' || demoRes.status !== 'fulfilled') {
    setStatus('데이터를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    console.error(rulesRes.reason ?? demoRes.reason);
    return;
  }
  const text = rulesRes.value.text;
  const { $comment, ...demo } = demoRes.value;
  const vm = { ...demo, advice: buildAdvice(demo, text) };

  $('result').hidden = false;
  renderSourceBadge($('source-badge'), vm);
  $('source-badge').prepend(badge('가상 시나리오 — 실제 사업장 아님', 'badge badge-warn'));
  renderAll(vm, text, isCurrent);
  setStatus(`시나리오(${vm.home.label}) 결과를 표시했어요.`);
  $('result').scrollIntoView({ block: 'start' });
}

document.querySelectorAll('[data-example]').forEach((btn) => {
  btn.addEventListener('click', () => showExample(btn.dataset.example, btn));
});
document.querySelectorAll('[data-demo]').forEach((btn) => {
  btn.addEventListener('click', () => showDemo(btn.dataset.demo, btn));
});
