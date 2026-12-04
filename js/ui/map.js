// js/ui/map.js — 지도: 집·거리 링·사업장 대략 위치·집 기준 바람 부채꼴 (PRD 9.4·9.4.1·10.8, F-03·F-06)
// 판정 결과(wind.phi, 사업장 점수)를 받아 그리기만 한다. φ는 halfAngle() 결과(wind.phi)를 그대로 쓴다.
// 사업장은 핀이 아니라 원·구역으로 그린다. 지도와 같은 정보를 아래 목록 표로도 제공한다.
import { destination } from '../core/geo.js';
import { ADJACENT_EXTRA_DEG } from '../core/rules.js';
import { levelStyle, precisionLabel, LEVEL_ORDER, fillTemplate } from './cards.js';

const RING_KM = [5, 10];         // PRD 10.8 거리 링 5/10km (v0.8.2, 판정 거리 구간 8.3 (7) ②와 같은 값)
const ARC_SEGMENTS = 16;         // PRD 10.8 호를 16등분해 꼭짓점 계산
const SECTOR_OPACITY = 0.25;     // PRD 9.4 부채꼴 반투명 파랑(불투명도 0.25)
const ADJ_OPACITY = 0.1;         // PRD 9.4 인접 구간 더 옅은 파랑(불투명도 0.1)
const SECTOR_COLOR = '#2563eb';
const KAKAO_WAIT_MS = 5000;      // SDK 준비를 기다리는 최대 시간 — 넘으면 표만 보여 준다

let map = null;
let drawn = [];                  // 다시 그릴 때 지울 지도 객체들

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

// 범례 (지도 밖 HTML — 스크린리더도 읽는다)
function renderLegend(legendEl, vm, text) {
  legendEl.replaceChildren();
  const add = (html) => { const li = document.createElement('li'); li.append(...html); legendEl.append(li); };
  const sw = (cls, glyph = '') => { const s = document.createElement('span'); s.className = cls; s.setAttribute('aria-hidden', 'true'); s.textContent = glyph; return s; };
  if (vm.wind.calm) {
    add([sw('lg-calm', '·'), ` ${text.calmNote}`]);
  } else {
    const phi = Math.round(vm.wind.phi * 10) / 10; // 받은 φ를 표시용으로만 반올림
    add([sw('lg-sector'), ` 지금 바람이 불어오는 쪽(우리 집 기준 ±${phi}°) · 영향권·농도 예측 아님`]);
    add([sw('lg-sector lg-adj'), ' 인접 구간(옅게)']);
    // 화살표는 바람이 가는 쪽(VEC + 180°)을 가리킨다 — '↑'(북)을 그만큼 돌림 (PRD 8.3 (3))
    const arrow = sw('lg-wind', '↑');
    arrow.style.transform = `rotate(${(vm.wind.vec + 180) % 360}deg)`;
    add([arrow, ` 바람 ${vm.wind.vec}°에서 불어옴 · ${vm.wind.wsd}m/s`]);
  }
  add([sw('lg-home', '⌂'), ` 우리 집 (${vm.home.label}) · 거리 링 ${RING_KM.join('/')}km`]);
  add([sw('lg-zone'), ' 사업장 대략 위치(원·구역) — 실제 굴뚝 위치와 다를 수 있음']);
  // F-27 대형 단지 구역(PRD 10.2.8) — 조회 중·실패 안내, 구역을 그렸으면 출처(약관 제13조 ⑧). 문구는 config/rules.json text
  const st = vm.sites;
  if (st?.status === 'loading' && text.siteLoading) add([text.siteLoading]);
  if (st && st.status !== 'loading' && st.failed?.length && text.siteFailed) add([fillTemplate(text.siteFailed, { sites: st.failed.join('·') })]);
  if (text.siteAttribution && vm.facilities.some((f) => f.shapes?.some((s) => s.origin === 'vworld'))) add([text.siteAttribution]);
  for (const s of LEVEL_ORDER) add([sw(`lv lv-${s.key}`, s.glyph), ` ${s.name}`]);
}

// 지도에 그린 사업장을 표로도 (PRD 13장 접근성)
function renderList(listEl, vm) {
  listEl.replaceChildren();
  const summary = document.createElement('summary');
  summary.textContent = `지도에 표시한 사업장 ${vm.facilities.length}곳 (표로 보기)`;
  const table = document.createElement('table');
  table.className = 'evidence-table';
  const head = table.createTHead().insertRow();
  for (const h of ['사업장', '위치 정확도', '기준 대비 수준', '거리']) {
    const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; head.append(th);
  }
  const body = table.createTBody();
  for (const f of vm.facilities) {
    const lv = levelStyle(f.level_pct);
    const row = body.insertRow();
    const th = document.createElement('th'); th.scope = 'row'; th.textContent = f.label; row.append(th);
    row.insertCell().textContent = precisionLabel(f);
    row.insertCell().textContent = `${lv.glyph} ${f.level_pct == null ? '자료 없음' : `${f.level_pct}%`} · ${lv.name}`;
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
}

// isCurrent: 이 그리기가 아직 마지막 요청인지 (SDK를 기다리는 사이 다른 예시를 누르면 그리지 않음)
export async function renderMap(mapEl, legendEl, vm, text, isCurrent = () => true) {
  renderLegend(legendEl, vm, text);
  renderList(document.getElementById('map-list'), vm);

  let maps;
  try {
    maps = await kakaoReady();
  } catch (e) {
    if (!isCurrent()) return;
    console.warn(e.message);
    // 대체 문구가 지도 DOM을 지우므로 다음에 SDK가 준비되면 지도를 새로 만든다
    drawn = [];
    map = null;
    mapEl.replaceChildren();
    const p = document.createElement('p');
    p.className = 'map-fallback';
    p.textContent = '지도를 불러오지 못했어요. 아래 표에서 같은 정보를 볼 수 있어요.';
    mapEl.append(p);
    return;
  }
  if (!isCurrent()) return;
  const L = (p) => new maps.LatLng(p.lat, p.lng);
  const home = { lat: vm.home.lat, lng: vm.home.lng };

  if (!map) {
    mapEl.replaceChildren(); // 이전 실패 때 넣은 대체 문구를 지운다
    map = new maps.Map(mapEl, { center: L(home), level: 8 });
  }
  drawn.forEach((o) => o.setMap(null));
  drawn = [];
  const keep = (o) => { o.setMap(map); drawn.push(o); return o; };

  // 거리 링 (선택 반경 이하만)
  for (const km of RING_KM.filter((k) => k <= vm.radius_km)) {
    keep(new maps.Circle({ center: L(home), radius: km * 1000, strokeWeight: 1, strokeColor: '#374151',
      strokeOpacity: 0.6, strokeStyle: 'dash', fillOpacity: 0 }));
    overlay(maps, L(destination(home, 0, km)), 'map-ring-label', `${km}km`);
  }

  // 집 기준 바람 부채꼴 1개 (정온이면 그리지 않음). 인접 구간을 아래에 먼저 그린다
  if (!vm.wind.calm) {
    const { vec, phi } = vm.wind;
    keep(new maps.Polygon({ path: sectorPath(home, vec, phi + ADJACENT_EXTRA_DEG, vm.radius_km).map(L),
      strokeWeight: 0, fillColor: SECTOR_COLOR, fillOpacity: ADJ_OPACITY }));
    keep(new maps.Polygon({ path: sectorPath(home, vec, phi, vm.radius_km).map(L),
      strokeWeight: 1, strokeColor: SECTOR_COLOR, strokeOpacity: 0.5, fillColor: SECTOR_COLOR, fillOpacity: SECTOR_OPACITY }));
  }

  // 사업장 대략 위치 — 원·구역(핀 금지) + 모양 아이콘 + 이름·정확도
  for (const f of vm.facilities) {
    const lv = levelStyle(f.level_pct);
    for (const s of f.shapes) {
      const style = { strokeWeight: 2, strokeColor: lv.color, strokeOpacity: 0.9, fillColor: lv.color, fillOpacity: 0.2 };
      if (s.type === 'circle') keep(new maps.Circle({ center: L(s), radius: s.r_km * 1000, ...style }));
      else keep(new maps.Polygon({ path: s.rings.map((r) => r.map(L)), ...style }));
    }
    const pos = L(labelPoint(f.shapes[0]));
    overlay(maps, pos, `map-fac lv-${lv.key}`, `${lv.glyph} ${f.label} · ${precisionLabel(f)}`, lv.name);
    // 점수가 가장 높게 나온 대표점 (PRD 8.5 — 그 점을 지도에 표시)
    if (f.point && !f.score.inside) overlay(maps, L(f.point), 'map-point', '◦', `${f.label} 대표점`);
  }

  // 우리 집 (사업장이 아니므로 표시 마커를 쓴다)
  overlay(maps, L(home), 'map-home', '⌂ 우리 집');

  // 선택 반경이 다 보이게
  const bounds = new maps.LatLngBounds();
  for (const b of [0, 90, 180, 270]) bounds.extend(L(destination(home, b, vm.radius_km)));
  map.relayout();
  map.setBounds(bounds);
}
