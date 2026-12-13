// js/ui/map.js — 지도: 집·거리 링·사업장 대략 위치·집 기준 바람 부채꼴 (PRD 9.4·9.4.1·10.8, F-03·F-06)
// 판정 결과(wind.phi, 사업장 점수)를 받아 그리기만 한다. φ는 halfAngle() 결과(wind.phi)를 그대로 쓴다.
// 사업장은 핀이 아니라 원·구역으로 그린다. 지도와 같은 정보를 아래 목록 표로도 제공한다.
import { destination, haversineKm } from '../core/geo.js';
import { ADJACENT_EXTRA_DEG } from '../core/rules.js';
import { levelStyle, precisionLabel, LEVEL_ORDER, fillTemplate, facilityButton, FAC_NEUTRAL, windDirName } from './cards.js'; // FAC_NEUTRAL: UI-2 기본 지도 사업장 색(값은 cards.js 한 곳, UI-3 S14)
import { renderMapInfo } from './panel.js';
import { clampToBox } from '../core/sites.js';

const RING_KM = [5, 10];         // PRD 10.8 거리 링 5/10km (v0.8.2, 판정 거리 구간 8.3 (7) ②와 같은 값)
const ARC_SEGMENTS = 16;         // PRD 10.8 호를 16등분해 꼭짓점 계산
const SECTOR_OPACITY = 0.15;     // UI-6 2-1 바람 부채꼴 보라 #7c3aed 투명도 0.15(PRD 9.4 반투명 — 색 토큰은 B안, 보고서 PRD 반영 목록)
const ADJ_OPACITY = 0.07;        // PRD 9.4 인접 구간은 더 옅게
const SECTOR_COLOR = '#7c3aed';
const START_FILL_OPACITY = 0.04;  // UI-6 D1 B 처음 지도 — 울산 사업장 대략 위치를 중립색 원 테두리로 옅게(이름표·부채꼴 없음)
const START_STROKE_OPACITY = 0.55;
const KAKAO_WAIT_MS = 5000;      // SDK 준비를 기다리는 최대 시간 — 넘으면 표만 보여 준다

// UI-7 울산 밖 덮개·울산 경계선(카드 1장 색·굵기, 불투명도는 rules.json ui.map.mask.opacity) — 그림만, 판정과 무관
const MASK_COLOR = '#f3f6fb';
const OUTLINE_COLOR = '#6d28d9';
const OUTLINE_WEIGHT = 2;
const OUTLINE_OPACITY = 0.8;
// 그리는 순서(zIndex): 지도 바탕·거리 링(기본) < 덮개 < 경계선 < 부채꼴·사업장(사람 결정 12/11 — 거리 링은 덮개 아래)
const Z_MASK = 1;
const Z_OUTLINE = 2;
const Z_ABOVE = 3;

const FAC_STROKE = 2;             // 사업장 도형 테두리 굵기(화면 표시용)
const FAC_STROKE_FOCUS = 5;       // F-UI2 표에서 고른 사업장 테두리 — 색만으로 강조하지 않도록 굵기를 함께 바꾼다

// UI-2 "지도 자세히" 상태 → 그릴 층·범례(순수 함수). 기본은 집·바람 부채꼴·사업장(중립색)만, 범례 3개
// 켜면 거리 링·km 글자·인접 부채꼴·배출 수준 색과 그 범례. 이름표·대표점·표 ↔ 지도 연결(F-UI2)은 상태와 무관
export function mapLayers(detail) {
  const on = !!detail;
  return {
    rings: on, ringLabels: on, adjacentSector: on, levelColors: on,
    legend: on ? ['wind', 'adjacent', 'home', 'rings', 'facility', 'levels'] : ['wind', 'home', 'facility'],
  };
}

let detail = false;               // UI-2 "지도 자세히" — 다시 그려도 유지(메모리만)
let detailObjs = { rings: [], ringLabels: [], adjacent: [] }; // 토글로 켜고 끄는 지도 객체
let facShapes = [];               // [{ obj, color }] — 토글로 색만 바꾼다
let lastLegend = null;            // { legendEl, vm, text } — 토글 때 범례 다시 그리기

// F-UI2 D-1 이름표 묶는 거리(km) — 화면 배치용 상수, 판정과 무관. 사람 결정 12/6: 같은 좌표(0m)만 묶는다
// (측정: 예시 위치 이름표 73~80개 중 같은 좌표 2쌍. 거리를 늘려도 겹침이 풀리기 전에 묶음이 수십 곳이 됨 — F-UI2 보고서)
export const LABEL_MERGE_KM = 0;

let map = null;
let mapsRef = null;   // 준비된 kakao.maps — 덮개가 늦게 와도(setMapMask) 다시 그릴 때 쓴다
let resizeObs = null; // UI-1 지도 컨테이너 크기 감시(relayout) — 지도 하나에 하나
// UI-7 덮개 상태(메모리만 — 경계 좌표를 저장하지 않음, 약관 제19조 ⑥). clearDrawn과 따로 두어 결과를 다시 그려도 남는다
// maskSpec: { rings: [바깥, ...구멍](sites.js maskRings), outline: [[{lat,lng}]] | null(상자 덮개), box, maxLevel, opacity }
let maskSpec = null;
let maskObjs = [];
const attribState = { sites: false, text: null }; // 늘 보이는 출처 줄(#map-attrib) — 구역·행정 경계
let drawn = [];                  // 다시 그릴 때 지울 지도 객체들
let labelDrawn = [];             // F-UI2 이름표·대표점 — 고른 사업장이 바뀌면 이것만 다시 그린다
// F-UI2 사업장 id → { objects: 도형들, label: 이름표 요소, pos: 이름표 위치 }. 표 버튼이 id로 찾는다(이름표 문자열 아님)
// relabel(id): 고른 사업장에 맞춰 이름표를 다시 그림(지도가 있을 때만 renderMap이 넣음)
const focusState = { map: null, entries: new Map(), focused: null, relabel: null };

// 카카오 SDK(autoload=false) 준비 — 키가 없거나 막히면 거절한다
function kakaoReady() {
  return new Promise((resolve, reject) => {
    const k = window.kakao;
    if (!k?.maps?.load) { reject(new Error('카카오맵 SDK 없음')); return; }
    const t = setTimeout(() => reject(new Error('카카오맵 SDK 시간 초과')), KAKAO_WAIT_MS);
    k.maps.load(() => { clearTimeout(t); resolve(k.maps); });
  });
}

// PRD 9.4 바람 부채꼴 — 꼭짓점 = 우리 집, 중심 = VEC(불어오는 쪽), 반각 = halfDeg, 반경 = 선택 반경
function sectorPath(home, centerDeg, halfDeg, radiusKm) {
  const pts = [home];
  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const b = centerDeg - halfDeg + (2 * halfDeg * i) / ARC_SEGMENTS;
    pts.push(destination(home, b, radiusKm));
  }
  return pts;
}

// 도형 표시 위치(아이콘·이름표) — 원은 중심, 구역은 꼭짓점 평균 (화면 배치용, 판정과 무관)
function labelPoint(shape) {
  if (shape.type === 'circle') return { lat: shape.lat, lng: shape.lng };
  const ring = shape.rings[0];
  const n = ring.length;
  return { lat: ring.reduce((a, p) => a + p.lat, 0) / n, lng: ring.reduce((a, p) => a + p.lng, 0) / n };
}

// F-UI2 3단계 이름표 배치 (사람 결정 12/6 D-1 A·D-2 A) — 순수 함수, 화면 배치만 정하고 판정과 무관
// facilities: 뷰 모델 사업장(judge 정렬 그대로), focusedId: 지금 고른 사업장 id(없으면 null)
// - 이름표 위치(labelPoint)가 LABEL_MERGE_KM 안이면 이름표 하나로 묶는다. 도형은 따로 모두 그린다(여기서 다루지 않음)
// - 이름 글자는 근거 표 상위 3곳(top)·고른 사업장이 든 이름표만. 나머지는 모양 아이콘만(색 + 모양, 이름은 names로 title·aria-label)
// - 대표점 ◦(PRD 8.5)는 상위 3곳 + 고른 사업장만, 대표점이 있고 구역 안이 아닐 때
// 반환: { labels: [{ lat, lng, ids, names, members, leadId, levelKey, levelName, showName, focused, text }], dots: [{ id, label, lat, lng }] }
//   members: [{ id, name, levelName, precision, focused }] — 화면이 aria-pressed·aria-label·title에 쓴다(C2·reviewer 1·2)
// text(UI-5 B2): "{name} 외 {n}곳"은 text.ui.map.labelMore. 없으면 기호만("{name} +{n}")
export function planLabels(facilities, focusedId = null, text = null) {
  const more1 = text?.ui?.map?.labelMore ?? '{name} +{n}';
  const list = (facilities ?? []).filter((f) => f?.shapes?.length);
  const isFocused = (f) => focusedId != null && f.id === focusedId;
  const named = (f) => !!f.top || isFocused(f);
  const groups = [];
  for (const f of list) {
    const p = labelPoint(f.shapes[0]);
    const g = groups.find((x) => haversineKm(x, p) <= LABEL_MERGE_KM);
    if (g) g.members.push(f);
    else groups.push({ lat: p.lat, lng: p.lng, members: [f] });
  }
  const labels = groups.map(({ lat, lng, members }) => {
    const lead = members.find(isFocused) ?? members.find((f) => f.top) ?? members[0];
    const lv = levelStyle(lead.level_pct);
    const showName = members.some(named);
    const more = members.length - 1;
    const text = showName
      ? (more ? `${lv.glyph} ${fillTemplate(more1, { name: lead.label, n: more })}` : `${lv.glyph} ${lead.label} · ${precisionLabel(lead)}`)
      : (more ? `${lv.glyph}+${more}` : lv.glyph);
    return {
      lat, lng, ids: members.map((f) => f.id), names: members.map((f) => f.label),
      members: members.map((f) => ({
        id: f.id, name: f.label, levelName: levelStyle(f.level_pct).name, precision: precisionLabel(f), focused: isFocused(f),
      })),
      leadId: lead.id,
      levelKey: lv.key, levelName: lv.name, showName, focused: members.some(isFocused), text,
    };
  });
  const dots = list.filter((f) => named(f) && f.point && !f.score?.inside)
    .map((f) => ({ id: f.id, label: f.label, lat: f.point.lat, lng: f.point.lng }));
  return { labels, dots };
}

// F-UI2 사업장 강조 — 지도를 그 이름표 위치로 옮기고 도형 테두리를 굵게, 이름표에 is-focused.
// 앞서 강조한 사업장은 되돌린다. id가 null이면 강조만 해제. 지도가 없거나 id를 모르면 false(오류 없음)
export function focusFacilityOn(state, id) {
  if (!state?.map) return false;
  const prev = state.focused != null ? state.entries.get(state.focused) : null;
  if (prev) {
    prev.objects.forEach((o) => o.setOptions({ strokeWeight: FAC_STROKE }));
    prev.label?.classList.remove('is-focused');
  }
  state.focused = null;
  const e = id == null ? null : state.entries.get(id);
  // 지도에 없는 사업장(도형 없음)이면 이름 글자·◦도 기본으로 되돌린다(reviewer 3, 사람 결정 12/6)
  if (id != null && !e) { state.relabel?.(null); return false; }
  // 이름 글자·◦ 대상이 고른 사업장에 따라 바뀌므로 이름표를 다시 그린다(entries[*].label이 새 요소로 바뀜)
  state.relabel?.(id);
  if (id == null) return true;
  e.objects.forEach((o) => o.setOptions({ strokeWeight: FAC_STROKE_FOCUS }));
  e.label?.classList.add('is-focused');
  state.map.panTo(e.pos);
  state.focused = id;
  return true;
}

// 표 버튼이 부르는 입구 — 지금 그린 지도에 대해
export function focusFacility(id) {
  return focusFacilityOn(focusState, id);
}

// R-3 A(사람 결정 12/6): 그 사업장의 지금 이름표 버튼(relabel 뒤 새 요소, 묶음이면 묶음 버튼)에 키보드 포커스.
// 지도가 없거나 그 사업장 이름표가 없으면 false
export function focusLabelOn(state, id) {
  const label = state?.map ? state.entries.get(id)?.label : null;
  if (!label?.focus) return false;
  label.focus({ preventScroll: true }); // 표 버튼과 같이 스크롤이 튀지 않게(F-UI2 R-3 참고 1)
  return true;
}

export function focusLabel(id) {
  return focusLabelOn(focusState, id);
}

// UI-5 범례 항목(순수 함수) — 기본은 한 줄 3개: 지금 바람이 불어오는 쪽 (퍼지는 범위 예측 아님) / 우리 집 / 사업장(대략 위치).
// "지도 자세히"를 켜면 예전 범례(허용각·바람 방향·인접 구간·거리 링·구역 조회 중 안내·배출 수준 5종).
// 구역 실패 문장(siteFailed)은 범례에 두지 않는다 — "왜 그런가요?"와 근거 표 아래(UI-5 3.1)
// 반환 [{ kind: sector|calm|wind|adjacent|home|facility|note|level, text, levelKey? }]
export function legendItems(vm, text, detailOn) {
  const u = text.ui.map;
  const show = new Set(mapLayers(detailOn).legend);
  const items = [];
  const calm = !!vm.wind?.calm;
  if (!detailOn) {
    items.push(calm ? { kind: 'calm', text: text.calmNote } : { kind: 'sector', text: u.legendSectorShort });
    items.push({ kind: 'home', text: u.legendHomeShort });
    items.push({ kind: 'facility', text: u.legendFacilityShort });
    return items;
  }
  if (calm) items.push({ kind: 'calm', text: text.calmNote });
  else {
    items.push({ kind: 'sector', text: fillTemplate(u.legendSector, { phi: Math.round(vm.wind.phi * 10) / 10 }) }); // 받은 φ를 표시용으로만 반올림
    items.push({ kind: 'wind', text: fillTemplate(u.legendWind, { vec: vm.wind.vec, wsd: vm.wind.wsd }) });
    if (show.has('adjacent')) items.push({ kind: 'adjacent', text: u.legendAdjacent });
  }
  items.push({ kind: 'home', text: `${fillTemplate(u.legendHome, { label: vm.home?.label ?? '' })}${show.has('rings') ? fillTemplate(u.legendRings, { rings: RING_KM.join('/') }) : ''}` });
  items.push({ kind: 'facility', text: u.legendFacility });
  // F-27 대형 단지 구역 조회 중 안내(PRD 10.2.8)
  if (vm.sites?.status === 'loading' && text.siteLoading) items.push({ kind: 'note', text: text.siteLoading });
  if (show.has('levels')) for (const s of LEVEL_ORDER) items.push({ kind: 'level', levelKey: s.key, glyph: s.glyph, text: s.name });
  return items;
}

// UI-5 지도 오른쪽 위 작은 바람 알약 — 화살표는 바람이 가는 쪽(VEC + 180°, PRD 8.3 (3)). UI-6: 각도 대신 16방위 이름(windDirName — 화면 표시용).
// 정온이면 mapInfo.calm(화살표 없음), 바람 자료가 없으면 null(상자 숨김)
export function windBoxText(vm, text) {
  if (vm?.windError || !vm?.wind) return null;
  if (vm.wind.calm) return { text: text.mapInfo.calm, rotate: null };
  const dir = windDirName(vm.wind.vec, text.validation?.dirNames);
  if (!dir) return null;
  return { text: fillTemplate(text.ui.map.windBox, { dir, wsd: vm.wind.wsd }), rotate: (vm.wind.vec + 180) % 360 };
}

export function renderWindBox(box, vm, text) {
  if (!box) return;
  const w = windBoxText(vm, text);
  box.replaceChildren();
  box.hidden = !w;
  if (!w) return;
  if (w.rotate != null) {
    const arrow = document.createElement('span');
    arrow.className = 'map-wind-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↑';
    arrow.style.transform = `rotate(${w.rotate}deg)`;
    box.append(arrow);
  }
  const s = document.createElement('span');
  s.textContent = w.text;
  box.append(s);
}

// 범례 (지도 밖 HTML — 스크린리더도 읽는다)
const LEGEND_SWATCH = { sector: ['lg-sector', ''], calm: ['lg-calm', '·'], wind: ['lg-wind', '↑'], adjacent: ['lg-sector lg-adj', ''], home: ['lg-home', '⌂'] };
function renderLegend(legendEl, vm, text) {
  lastLegend = { legendEl, vm, text };
  legendEl.replaceChildren();
  legendEl.classList.toggle('is-detail', detail);
  const sw = (cls, glyph = '') => { const s = document.createElement('span'); s.className = cls; s.setAttribute('aria-hidden', 'true'); s.textContent = glyph; return s; };
  for (const it of legendItems(vm, text, detail)) {
    const li = document.createElement('li');
    let swatch = null;
    if (it.kind === 'facility') swatch = sw(detail ? 'lg-zone' : 'lg-zone lg-neutral');
    else if (it.kind === 'level') swatch = sw(`lv lv-${it.levelKey}`, it.glyph);
    else if (LEGEND_SWATCH[it.kind]) {
      swatch = sw(...LEGEND_SWATCH[it.kind]);
      if (it.kind === 'wind') swatch.style.transform = `rotate(${(vm.wind.vec + 180) % 360}deg)`;
    }
    if (swatch) li.append(swatch, ' ');
    li.append(it.text);
    legendEl.append(li);
  }
  // F-27 구역을 그렸으면 출처(약관 제13조 ⑧) — 범례 항목이 아니라 늘 보이는 작은 줄(UI-5). UI-7 행정 경계 출처도 같은 줄
  attribState.sites = vm.facilities.some((f) => f.shapes?.some((s) => s.origin === 'vworld'));
  updateAttrib(text);
}

// UI-7 2절 출처 줄 문구(순수 함수) — 구역(siteAttribution)·행정 경계(ui.map.mask.attribution)를 " · "로 합침. 둘 다 없으면 ''
export function attributionText({ sites, boundary }, text) {
  const parts = [];
  if (sites && text.siteAttribution) parts.push(text.siteAttribution);
  if (boundary && text.ui?.map?.mask?.attribution) parts.push(text.ui.map.mask.attribution);
  return parts.join(' · ');
}

// 행정 경계는 지도에 경계선을 실제로 그렸을 때만(상자 덮개·지도 실패면 표기하지 않음)
function updateAttrib(text = attribState.text) {
  attribState.text = text ?? attribState.text;
  const el = document.getElementById('map-attrib');
  if (!el || !attribState.text) return;
  const s = attributionText({ sites: attribState.sites, boundary: !!(map && maskSpec?.outline?.length) }, attribState.text);
  el.textContent = s;
  el.hidden = !s;
}

// UI-7 1·2절 덮개(구멍 뚫린 다각형 1개)·경계선·최대 축소 수준 — 지도 객체에 한 번 그리고 결과를 다시 그려도 남긴다
// 덮개에는 이벤트를 달지 않는다(사업장 누르기는 덮개 위 도형·이름표가 받음)
function drawMask(maps) {
  maskObjs.forEach((o) => o.setMap(null));
  maskObjs = [];
  if (!map || !maskSpec) { updateAttrib(); return; }
  if (maskSpec.maxLevel) map.setMaxLevel(maskSpec.maxLevel);
  const L = (p) => new maps.LatLng(p.lat, p.lng);
  maskObjs.push(new maps.Polygon({ map, path: maskSpec.rings.map((r) => r.map(L)), strokeWeight: 0,
    fillColor: MASK_COLOR, fillOpacity: maskSpec.opacity, zIndex: Z_MASK }));
  for (const r of maskSpec.outline ?? []) {
    maskObjs.push(new maps.Polyline({ map, path: [...r, r[0]].map(L), strokeWeight: OUTLINE_WEIGHT,
      strokeColor: OUTLINE_COLOR, strokeOpacity: OUTLINE_OPACITY, zIndex: Z_OUTLINE }));
  }
  updateAttrib();
}

// UI-7 1절 지도 중심이 울산 범위 상자 밖이면 상자 안 가장 가까운 점으로 부드럽게 되돌림(dragend·zoom_changed)
function keepInBox() {
  const box = maskSpec?.box;
  if (!map || !mapsRef || !box) return;
  const c = map.getCenter();
  const p = { lat: c.getLat(), lng: c.getLng() };
  const q = clampToBox(p, box);
  if (q.lat !== p.lat || q.lng !== p.lng) map.panTo(new mapsRef.LatLng(q.lat, q.lng));
}

// UI-7 main.js 입구 — 처음엔 상자 덮개, 경계가 오면 경계 덮개로 바꿔 그림(판정은 다시 하지 않음). 지도가 아직 없으면 만들 때 그린다
export function setMapMask(spec) {
  maskSpec = spec ?? null;
  if (map && mapsRef) { drawMask(mapsRef); keepInBox(); }
}

// UI-2 "지도 자세히" 켜고 끄기 — 지도를 다시 그리지 않고 층만 붙였다 뗀다(F-UI2 이름표·강조·연결은 그대로)
export function setMapDetail(on) {
  detail = !!on;
  applyDetail();
  if (lastLegend) renderLegend(lastLegend.legendEl, lastLegend.vm, lastLegend.text);
  return detail;
}
export const mapDetail = () => detail;

function applyDetail() {
  const l = mapLayers(detail);
  const vis = (objs, on) => objs.forEach((o) => o.setMap(on && map ? map : null));
  vis(detailObjs.rings, l.rings);
  vis(detailObjs.ringLabels, l.ringLabels);
  vis(detailObjs.adjacent, l.adjacentSector);
  for (const { obj, color } of facShapes) {
    const c = l.levelColors ? color : FAC_NEUTRAL;
    obj.setOptions({ strokeColor: c, fillColor: c });
  }
  document.querySelector('.map-wrap')?.classList.toggle('is-detail', l.levelColors);
}

// 지도에 그린 사업장을 표로도 (PRD 13장 접근성)
function renderList(listEl, vm, text) {
  const u = text.ui.map;
  listEl.replaceChildren();
  const summary = document.createElement('summary');
  summary.textContent = fillTemplate(u.listSummary, { n: vm.facilities.length });
  const table = document.createElement('table');
  table.className = 'evidence-table';
  const head = table.createTHead().insertRow();
  for (const h of [u.listCols.name, u.listCols.precision, u.listCols.pct, u.listCols.distance]) {
    const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; head.append(th);
  }
  const body = table.createTBody();
  for (const f of vm.facilities) {
    const lv = levelStyle(f.level_pct);
    const row = body.insertRow();
    const th = document.createElement('th'); th.scope = 'row';
    // F-UI2 사업장 이름 버튼 → 지도에서 그 사업장 강조(main.js가 받음)
    if (f.id) th.append(facilityButton(f)); else th.textContent = f.label;
    row.append(th);
    row.insertCell().textContent = precisionLabel(f);
    row.insertCell().textContent = `${lv.glyph} ${f.level_pct == null ? text.ui.cards.noData : `${f.level_pct}%`} · ${lv.name}`;
    row.insertCell().textContent = `${f.score.distance_km}km`;
  }
  const wrap = document.createElement('div'); wrap.className = 'table-wrap'; wrap.append(table);
  listEl.append(summary, wrap);
}

function overlay(maps, pos, cls, textContent, title) {
  const span = document.createElement('span');
  span.className = cls;
  span.textContent = textContent;
  if (title) span.title = title;
  const o = new maps.CustomOverlay({ position: pos, content: span, yAnchor: 0.5, xAnchor: 0.5 });
  o.setMap(map);
  drawn.push(o);
  return o;
}

// UI-2 정보 상자 — 마우스 올림·포커스 때 그 사업장, 떠나면 숨김. 지금 그린 지도의 vm·text
const infoState = { vm: null, text: null, byId: new Map() };
const infoBox = () => document.getElementById('map-info');
function showInfo(id) {
  const f = id == null ? null : infoState.byId.get(id);
  renderMapInfo(infoBox(), f ?? null, infoState.vm, infoState.text);
}

let listCounter = 0;

// UI-2 이름표 버튼 ↔ 정보 상자: 마우스 올림·포커스 → 보임, 떠남·포커스 빠짐 → 숨김. 보이는 설명을 aria-describedby로 연결
function hoverInfo(btn, id) {
  btn.setAttribute('aria-describedby', 'map-info');
  btn.addEventListener('mouseenter', () => showInfo(id));
  btn.addEventListener('focus', () => showInfo(id));
  btn.addEventListener('mouseleave', () => showInfo(null));
  btn.addEventListener('blur', () => showInfo(null));
}

// F-UI2 이름표 하나(planLabels 결과) — 버튼(Tab·Enter). 한 곳이면 누르면 onLabel(id)(aria-pressed = 고름 상태),
// 묶음이면 눌러서 묶인 사업장 목록을 펼치고(aria-expanded) 각 사업장 버튼(aria-pressed)이 onLabel(id)(2단계 연결)
// 스크린리더·title에는 이름 + 배출 수준 + 위치 정확도(대략 ±r km / 구역)를 함께(C2·reviewer 1·2, 사람 결정 12/6)
const memberText = (m) => `${m.name} · ${m.levelName} · ${m.precision}`;

function labelNode(l, onLabel, u) {
  const btn = document.createElement('button');
  btn.type = 'button';
  // UI-5 A1 누르는 영역 24×24px 이상(map-hit, 투명) — 보이는 이름표·아이콘은 안쪽 칩(map-fac-chip) 크기 그대로
  btn.className = `map-fac map-hit lv-${l.levelKey}${l.showName ? '' : ' map-fac-icon'}`;
  const chip = document.createElement('span');
  chip.className = 'map-fac-chip';
  chip.textContent = l.text;
  btn.append(chip);
  btn.title = l.members.map(memberText).join(' / ');
  if (l.members.length === 1) {
    const m = l.members[0];
    btn.setAttribute('aria-label', fillTemplate(u.labelAria, { member: memberText(m) }));
    btn.setAttribute('aria-pressed', String(m.focused));
    btn.dataset.facId = m.id;
    if (onLabel) btn.addEventListener('click', () => { showInfo(null); onLabel(m.id, btn); });
    hoverInfo(btn, m.id);
    return { content: btn, label: btn };
  }
  const wrap = document.createElement('span');
  wrap.className = 'map-fac-wrap';
  const ul = document.createElement('ul');
  ul.className = 'map-fac-list';
  ul.id = `map-fac-list-${++listCounter}`;
  ul.hidden = true;
  btn.setAttribute('aria-label', fillTemplate(u.groupAria, { n: l.members.length, list: l.members.map(memberText).join(', ') }));
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', ul.id);
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    ul.hidden = !open;
  });
  for (const m of l.members) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'map-fac-item map-hit';
    b.dataset.facId = m.id;
    b.textContent = m.name;
    b.title = memberText(m);
    b.setAttribute('aria-label', fillTemplate(u.labelAria, { member: memberText(m) }));
    b.setAttribute('aria-pressed', String(m.focused));
    if (onLabel) b.addEventListener('click', () => { showInfo(null); onLabel(m.id, b); });
    hoverInfo(b, m.id);
    li.append(b);
    ul.append(li);
  }
  wrap.append(btn, ul);
  return { content: wrap, label: btn };
}

// F-UI2 이름표·대표점 그리기 — 고른 사업장(focusedId)에 따라 이름 글자·◦ 대상이 바뀐다
function drawLabels(maps, facilities, focusedId, onLabel, text) {
  labelDrawn.forEach((o) => o.setMap(null));
  labelDrawn = [];
  const L = (p) => new maps.LatLng(p.lat, p.lng);
  const { labels, dots } = planLabels(facilities, focusedId, text);
  const u = text.ui.map;
  // 이름 없는 아이콘을 먼저, 이름표를 나중에 올려 이름이 위에 보이게
  for (const l of [...labels].sort((a, b) => a.showName - b.showName)) {
    const { content, label } = labelNode(l, onLabel, u);
    // 버튼은 눌러야 하므로 지도 끌기·클릭이 가로채지 않게 clickable
    const o = new maps.CustomOverlay({ position: L(l), content, yAnchor: 0.5, xAnchor: 0.5, clickable: true, zIndex: l.showName ? 3 : 2 });
    o.setMap(map);
    labelDrawn.push(o);
    for (const id of l.ids) { const e = focusState.entries.get(id); if (e) e.label = label; }
  }
  // 점수가 가장 높게 나온 대표점 (PRD 8.5) — 상위 3곳 + 고른 사업장만(D-2 A)
  for (const d of dots) {
    const span = document.createElement('span');
    span.className = 'map-point';
    span.textContent = '◦';
    span.title = fillTemplate(u.dotTitle, { name: d.label });
    const o = new maps.CustomOverlay({ position: L(d), content: span, yAnchor: 0.5, xAnchor: 0.5, zIndex: 1 });
    o.setMap(map);
    labelDrawn.push(o);
  }
}

// UI-6 지도 위 안내(처음 상태) — 글자가 있으면 보이고, 없으면 숨김
function setHint(msg) {
  const hint = document.getElementById('map-hint');
  if (!hint) return;
  hint.textContent = msg ?? '';
  hint.hidden = !msg;
}

// 카카오맵 준비 — 지도 객체는 하나만 만들고(처음 상태 ↔ 결과 모두 같은 객체로 이동, UI-6 1.2) 크기가 바뀌면 relayout
// fallback: SDK를 못 쓸 때 문구 — 판정 결과 지도는 표 안내가 있는 text.ui.map.fallback, 판정 없는 지도는 fallbackPlain(표가 없음, UI-6 R6)
async function ensureMap(mapEl, center, level, text, isCurrent, fallback = text.ui.map.fallback) {
  let maps;
  try {
    maps = await kakaoReady();
  } catch (e) {
    if (!isCurrent()) return null;
    console.warn(e.message);
    // 대체 문구가 지도 DOM을 지우므로 다음에 SDK가 준비되면 지도를 새로 만든다
    drawn = [];
    maskObjs = [];
    map = null;
    focusState.map = null;
    updateAttrib(); // 경계선이 없어졌으므로 행정 경계 출처를 뺀다(UI-7 검토 R1)
    mapEl.replaceChildren();
    const p = document.createElement('p');
    p.className = 'map-fallback';
    p.textContent = fallback;
    mapEl.append(p);
    mapEl.setAttribute('aria-label', fallback); // P3 #map은 role="img"라 안의 글자는 읽히지 않는다 — 같은 문구를 이름으로
    return null;
  }
  if (!isCurrent()) return null;
  mapsRef = maps;
  if (!map) {
    mapEl.replaceChildren(); // 이전 실패 때 넣은 대체 문구를 지운다
    map = new maps.Map(mapEl, { center: new maps.LatLng(center.lat, center.lng), level });
    // UI-7 덮개·최대 축소·되돌림 — 지도 객체마다 한 번(덮개가 아직 없으면 setMapMask가 나중에 그림)
    maps.event.addListener(map, 'dragend', keepInBox);
    maps.event.addListener(map, 'zoom_changed', keepInBox);
    drawMask(maps);
    // UI-1 컨테이너 크기가 바뀌면(격자 폭·창 크기·숨김 → 보임) 다시 맞춘다 — 지도가 잘리거나 회색으로 남지 않게
    // 지도를 다시 만들면(SDK 실패 뒤 재시도) 앞 옵저버는 끊는다(검토: 누적 방지)
    if (typeof ResizeObserver === 'function') {
      resizeObs?.disconnect();
      const m = map;
      resizeObs = new ResizeObserver(() => { if (map === m && mapEl.clientWidth > 0) m.relayout(); });
      resizeObs.observe(mapEl);
    }
  }
  return maps;
}

// 앞 그림(도형·이름표·강조·자세히 층)을 모두 지운다
function clearDrawn() {
  drawn.forEach((o) => o.setMap(null));
  drawn = [];
  labelDrawn.forEach((o) => o.setMap(null));
  labelDrawn = [];
  detailObjs = { rings: [], ringLabels: [], adjacent: [] };
  facShapes = [];
  focusState.entries = new Map();
  focusState.focused = null;
  focusState.relabel = null;
}

// UI-6 판정 없는 지도 — ① 처음 상태(D1 B): 울산 전체(text.ui.map.initialView) + 사업장 대략 위치를 중립색 원 테두리로 옅게
// (이름표·부채꼴·누르기 없음) + 지도 위 안내(startHint) ② 바람 자료 없음: 우리 집 표시만(UI-5 R3 — 지도 칸은 남김).
// opts: { facilities: [{ shapes }], home: { lat, lng } | null, hint: 문구 | null }. 판정·점수와 무관(그리기만)
export async function renderPlainMap(mapEl, legendEl, { facilities = [], home = null, hint = null } = {}, text, isCurrent = () => true) {
  const u = text.ui.map;
  lastLegend = null; // "지도 더 보기"를 눌러도 앞 결과 범례를 다시 그리지 않게
  // UI-6 R10 판정 없는 지도에는 켤 층이 없다 — 자세히 상태를 끄고 시작(다음 결과도 기본 보기로). 버튼 눌림 상태는 main.js showJudgeParts
  detail = false;
  legendEl.classList.remove('is-detail');
  document.querySelector('.map-wrap')?.classList.remove('is-detail');
  // UI-6 R6 표가 없는 지도 — 화면 읽기 프로그램에 "표에 있어요"라고 하지 않는다
  mapEl.setAttribute('aria-label', home ? u.ariaHome : u.ariaStart);
  const li = (cls, glyph, label) => {
    const item = document.createElement('li');
    const sw = document.createElement('span');
    sw.className = cls;
    sw.setAttribute('aria-hidden', 'true');
    sw.textContent = glyph;
    item.append(sw, ' ', label);
    return item;
  };
  legendEl.replaceChildren(...(home ? [li('lg-home', '⌂', u.legendHomeShort)] : []),
    ...(facilities.length ? [li('lg-zone lg-neutral', '', u.legendFacilityShort)] : []));
  attribState.sites = false; // 판정 없는 지도는 구역 출처 없음(행정 경계 출처는 경계선을 그렸으면 남김, UI-7)
  updateAttrib(text);
  renderWindBox(document.getElementById('map-wind'), null, text);
  infoState.byId = new Map();
  showInfo(null);
  document.getElementById('map-list')?.replaceChildren();
  setHint(hint);
  const view = home ? { lat: home.lat, lng: home.lng, level: 8 } : u.initialView;
  const maps = await ensureMap(mapEl, view, view.level, text, isCurrent, u.fallbackPlain);
  if (!maps) return;
  clearDrawn();
  focusState.map = map;
  const L = (p) => new maps.LatLng(p.lat, p.lng);
  const keep = (o) => { o.setMap(map); drawn.push(o); return o; };
  const style = { strokeWeight: 1.5, strokeColor: FAC_NEUTRAL, strokeOpacity: START_STROKE_OPACITY, fillColor: FAC_NEUTRAL, fillOpacity: START_FILL_OPACITY, zIndex: Z_ABOVE };
  for (const f of facilities) {
    for (const s of f.shapes ?? []) {
      if (s.type === 'circle') keep(new maps.Circle({ center: L(s), radius: s.r_km * 1000, ...style }));
      else if (s.rings?.length) keep(new maps.Polygon({ path: s.rings.map((r) => r.map(L)), ...style }));
    }
  }
  if (home) overlay(maps, L(home), 'map-home', u.home);
  map.relayout();
  map.setLevel(view.level);
  map.setCenter(L(view));
}

// isCurrent: 이 그리기가 아직 마지막 요청인지 (SDK를 기다리는 사이 다른 예시를 누르면 그리지 않음)
// onLabel(id): F-UI2 사업장 이름표를 눌렀을 때(main.js가 표 줄 강조·스크롤)
export async function renderMap(mapEl, legendEl, vm, text, isCurrent = () => true, { onLabel } = {}) {
  setHint(null); // UI-6 처음 상태 안내는 결과가 오면 지운다
  mapEl.setAttribute('aria-label', text.ui.map.ariaResult); // UI-6 R6 결과 지도는 계산 과정 보기의 표가 같은 내용
  renderLegend(legendEl, vm, text);
  renderWindBox(document.getElementById('map-wind'), vm, text); // UI-5 지도 위 작은 바람 상자(SDK 실패해도 글자는 보임)
  infoState.vm = vm;
  infoState.text = text;
  infoState.byId = new Map(vm.facilities.filter((f) => f.id).map((f) => [f.id, f]));
  showInfo(null);
  document.querySelector('.map-wrap')?.classList.toggle('is-detail', mapLayers(detail).levelColors);
  renderList(document.getElementById('map-list'), vm, text);
  // 이전 그림의 강조는 버린다(지도 객체를 새로 그리므로)
  focusState.entries = new Map();
  focusState.focused = null;
  focusState.relabel = null;

  const home = { lat: vm.home.lat, lng: vm.home.lng };
  // UI-6 1.2 처음 상태에서 만든 같은 지도 객체를 그대로 쓰고, 아래 setBounds로 우리 집 쪽으로 옮긴다(새로 만들지 않음)
  const maps = await ensureMap(mapEl, home, 8, text, isCurrent);
  if (!maps) return;
  const L = (p) => new maps.LatLng(p.lat, p.lng);
  clearDrawn();
  focusState.map = map;
  const keep = (o) => { o.setMap(map); drawn.push(o); return o; };

  // 거리 링 (선택 반경 이하만) — UI-2 "지도 자세히"에서만 보임(applyDetail). UI-7 zIndex 기본값 = 덮개 아래(사람 결정 12/11)
  for (const km of RING_KM.filter((k) => k <= vm.radius_km)) {
    detailObjs.rings.push(keep(new maps.Circle({ center: L(home), radius: km * 1000, strokeWeight: 1, strokeColor: '#374151',
      strokeOpacity: 0.6, strokeStyle: 'dash', fillOpacity: 0 })));
    detailObjs.ringLabels.push(overlay(maps, L(destination(home, 0, km)), 'map-ring-label', `${km}km`));
  }

  // 집 기준 바람 부채꼴 1개 (정온이면 그리지 않음). 인접 구간을 아래에 먼저 그린다
  if (!vm.wind.calm) {
    const { vec, phi } = vm.wind;
    detailObjs.adjacent.push(keep(new maps.Polygon({ path: sectorPath(home, vec, phi + ADJACENT_EXTRA_DEG, vm.radius_km).map(L),
      strokeWeight: 0, fillColor: SECTOR_COLOR, fillOpacity: ADJ_OPACITY, zIndex: Z_ABOVE })));
    keep(new maps.Polygon({ path: sectorPath(home, vec, phi, vm.radius_km).map(L),
      strokeWeight: 1, strokeColor: SECTOR_COLOR, strokeOpacity: 0.5, fillColor: SECTOR_COLOR, fillOpacity: SECTOR_OPACITY, zIndex: Z_ABOVE }));
  }

  // 사업장 대략 위치 — 원·구역(핀 금지). 도형은 모두 그린다. 이름표·대표점은 아래 drawLabels(F-UI2 3단계)
  for (const f of vm.facilities) {
    const lv = levelStyle(f.level_pct);
    const objects = [];
    for (const s of f.shapes) {
      const style = { strokeWeight: FAC_STROKE, strokeColor: lv.color, strokeOpacity: 0.9, fillColor: lv.color, fillOpacity: 0.2, zIndex: Z_ABOVE };
      const obj = s.type === 'circle'
        ? keep(new maps.Circle({ center: L(s), radius: s.r_km * 1000, ...style }))
        : keep(new maps.Polygon({ path: s.rings.map((r) => r.map(L)), ...style }));
      objects.push(obj);
      facShapes.push({ obj, color: lv.color });
      // UI-2 도형에 마우스 올림 → 정보 상자, 누름 → 이름표와 같은 길(onLabel). 키보드는 이름표 버튼이 같은 일을 한다
      if (f.id) {
        maps.event.addListener(obj, 'mouseover', () => showInfo(f.id));
        maps.event.addListener(obj, 'mouseout', () => showInfo(null));
        if (onLabel) maps.event.addListener(obj, 'click', () => onLabel(f.id, null));
      }
    }
    if (f.id && f.shapes.length) focusState.entries.set(f.id, { objects, label: null, pos: L(labelPoint(f.shapes[0])) });
  }
  const facilities = vm.facilities;
  focusState.relabel = (id) => drawLabels(maps, facilities, id, onLabel, text);
  drawLabels(maps, facilities, null, onLabel, text);

  // 우리 집 (사업장이 아니므로 표시 마커를 쓴다)
  overlay(maps, L(home), 'map-home', text.ui.map.home);

  applyDetail(); // UI-2 지금 "지도 자세히" 상태대로 층·색

  // 선택 반경이 다 보이게
  const bounds = new maps.LatLngBounds();
  for (const b of [0, 90, 180, 270]) bounds.extend(L(destination(home, b, vm.radius_km)));
  map.relayout();
  map.setBounds(bounds);
}
