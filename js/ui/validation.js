// js/ui/validation.js — S6 "이 판정 규칙, 실제로 맞았을까?" 화면 그리기 (F-28UI, PRD F-28·9.2 S6)
// 런타임 API 호출 없음: 저장된 검증 결과(data/validation-L.json 주 결과, validation-R.json 보조)와 문구(config/rules.json)만 읽는다.
// 숫자는 js/core/validationView.js 결과만 쓴다(여기서 계산하지 않는다). 문구는 rules.json text.validation에서 받는다.

import { getJSON } from '../util/http.js';
import { buildValidationView, roseGeometry } from '../core/validationView.js';
import { fillTemplate, createFontScale, fontStorage } from './cards.js';

// UI-5 B5 글자 크기 — 메인 화면과 같은 배율 값(브라우저 저장소 한 값, cards.js)을 쓴다. 문구는 text.ui.fontScale
const fontScale = createFontScale(fontStorage());
const applyFont = () => document.documentElement.style.setProperty('--font-scale', String(fontScale.value));
applyFont();
function wireFontButtons(rulesText) {
  const now = document.getElementById('font-now');
  const step = (dir) => {
    fontScale.step(dir);
    applyFont();
    const tpl = rulesText?.ui?.fontScale?.now;
    if (now && tpl) now.textContent = fillTemplate(tpl, { pct: Math.round(fontScale.value * 100) });
  };
  document.getElementById('font-down')?.addEventListener('click', () => step(-1));
  document.getElementById('font-up')?.addEventListener('click', () => step(+1));
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ROSE_SIZE = 240; // 장미 그림 한 변(px, 화면 배치용)
const ROSE_PAD = 26;   // 방위 글자(북·동·남·서) 자리

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
  for (const c of children.flat()) if (c != null) node.append(c);
  return node;
}

const orderText = (t, holds) => (holds === true ? t.orderHeld : holds === false ? t.orderNotHeld : t.orderUnknown);

// 판정 등급 | 시간 수 | SO₂ 상위 10% 비율 (색 없이 문구로)
function gradeTable(t, rows, caption) {
  return el('div', { class: 'table-wrap' },
    el('table', { class: 'evidence-table v-table' },
      el('caption', { class: 'sr-only', text: caption }),
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: t.colGrade }),
        el('th', { scope: 'col', class: 'num', text: t.colHours }),
        el('th', { scope: 'col', class: 'num', text: t.colShare }))),
      el('tbody', {}, rows.map((r) => el('tr', {},
        el('th', { scope: 'row', text: r.grade }),
        el('td', { class: 'num', text: r.hours }),
        el('td', { class: 'num', text: r.share }))))));
}

// 방위 이름: 16방위 표의 순서(0°부터 22.5°씩)
const dirName = (t, deg) => t.dirNames?.[Math.round(deg / 22.5) % 16] ?? `${deg}°`;

// PRD F-28 CPF 장미 — 도형 숫자는 roseGeometry 결과 그대로
function roseSvg(t, rose, stationName) {
  const g = roseGeometry(rose.bins, rose.peak, rose.bearings, ROSE_SIZE);
  const { x: cx, y: cy } = g.center;
  const R = g.radius;
  const box = `${-ROSE_PAD} ${-ROSE_PAD} ${ROSE_SIZE + ROSE_PAD * 2} ${ROSE_SIZE + ROSE_PAD * 2}`;
  const label = (deg, dx, dy, anchor) => svg('text', { x: cx + dx, y: cy + dy, 'text-anchor': anchor, class: 'rose-dir' }, dirName(t, deg));
  return svg('svg', { viewBox: box, class: 'rose', role: 'img', 'aria-label': `${stationName} ${t.roseTitle} — ${t.roseTableSummary}` },
    svg('circle', { cx, cy, r: R, class: 'rose-ring' }),
    svg('circle', { cx, cy, r: R / 2, class: 'rose-ring' }),
    svg('line', { x1: cx, y1: cy - R, x2: cx, y2: cy + R, class: 'rose-axis' }),
    svg('line', { x1: cx - R, y1: cy, x2: cx + R, y2: cy, class: 'rose-axis' }),
    g.sectors.filter((s) => s.path).map((s) => svg('path', {
      d: s.path,
      class: s.empty ? 'rose-empty' : s.peak ? 'rose-sector rose-peak' : 'rose-sector',
    })),
    // 바늘은 부채꼴 위에 그린다(검토 G1 — 봉우리 칸에서 가려지지 않게)
    g.needles.map((n) => svg('line', { x1: n.x1, y1: n.y1, x2: n.x2, y2: n.y2, class: 'rose-needle' })),
    label(0, 0, -R - 8, 'middle'),
    label(90, R + 6, 4, 'start'),
    label(180, 0, R + 18, 'middle'),
    label(270, -R - 6, 4, 'end'));
}

// 장미와 같은 내용의 표 (<details>) — 봉우리는 글자로도 표시
function roseTable(t, rose, stationName) {
  return el('details', { class: 'v-rose-table' },
    el('summary', { text: t.roseTableSummary }),
    el('div', { class: 'table-wrap' },
      el('table', { class: 'evidence-table v-table' },
        el('caption', { class: 'sr-only', text: `${stationName} ${t.roseTitle}` }),
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col', text: t.colDir }),
          el('th', { scope: 'col', class: 'num', text: t.colN }),
          el('th', { scope: 'col', class: 'num', text: t.colCpf }),
          el('th', { scope: 'col', text: t.peakMark }))),
        el('tbody', {}, rose.table.map((r) => el('tr', { class: r.peak ? 'v-peak-row' : null },
          el('th', { scope: 'row', text: `${dirName(t, r.deg)} (${r.deg}°)` }),
          el('td', { class: 'num', text: r.n }),
          el('td', { class: 'num', text: r.cpf }),
          el('td', { text: r.peak ? `▲ ${t.peakMark}` : '' })))))));
}

function renderStation(root, t, view) {
  const s = view.station;
  root.replaceChildren();
  if (!s) return;
  root.append(
    el('h3', { class: 'v-sub', text: s.name }),
    gradeTable(t, s.rows, s.name),
    // 판단 불가면 "구분력 —배" 줄 대신 이유만 보인다(검토 R4)
    s.undetermined
      ? el('p', { class: 'v-note', text: `ⓘ ${fillTemplate(t.undetermined, { reason: s.undetermined })}` })
      : el('p', { class: 'v-line', text: fillTemplate(t.discrimination, { d: s.discrimination, order: orderText(t, s.orderHolds) }) }),
    el('h4', { class: 'v-sub', text: t.roseTitle }),
    el('div', { class: 'v-rose-wrap' }, roseSvg(t, s.rose, s.name)),
    el('p', { class: 'muted', text: fillTemplate(t.roseLegend, { km: view.radiusKm ?? '' }) }),
    roseTable(t, s.rose, s.name));
}

function render(L, R, t) {
  const $ = (id) => document.getElementById(id);
  let view = buildValidationView(L, { reference: R });

  document.title = `${t.title} — 창문 열래? 말래?`;
  $('v-title').textContent = t.title;
  $('v-back').textContent = t.back;
  $('v-conclusion').textContent = view.conclusion;
  $('v-headline').textContent = view.headline;

  // 합산 표 + 구분력 + v0.4/v0.6 비교
  $('v-pooled').replaceChildren(
    el('h2', { class: 'card-title', text: t.pooledTitle }),
    gradeTable(t, view.pooled.rows, t.pooledTitle),
    el('p', { class: 'v-line v-strong', text: fillTemplate(t.discrimination, { d: view.pooled.discrimination, order: orderText(t, view.pooled.orderHolds) }) }),
    el('p', { class: 'v-line', text: fillTemplate(t.compare, { a: view.compare.v04, b: view.compare.v06 }) }),
    // PRD 9.2 와이어프레임: 표 바로 아래 "ⓘ 상관관계…"(검토 R1). 문구는 한계 목록 1번과 같은 것을 쓴다
    el('p', { class: 'v-line v-strong', text: `ⓘ ${t.limits[0]}` }));

  // 측정소 고르기 — 기본은 목록 첫 번째
  const select = el('select', { id: 'v-station-select' },
    view.stations.map((s) => el('option', { value: s.name, text: s.name })));
  const stationBody = el('div', { id: 'v-station-body' });
  // 측정소를 바꾸면 이름 한 줄만 읽어 준다(검토 R7 — 표 16행·그림 전체를 읽지 않게)
  const live = el('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  $('v-station').replaceChildren(
    el('h2', { class: 'card-title', text: t.stationTitle }),
    el('label', { class: 'v-pick', for: 'v-station-select' }, `${t.stationPick} `, select),
    live,
    stationBody);
  select.addEventListener('change', () => {
    view = buildValidationView(L, { station: select.value, reference: R });
    renderStation(stationBody, t, view);
    live.textContent = view.station?.name ?? '';
  });
  renderStation(stationBody, t, view);

  // 연도별 안정성
  $('v-yearly').replaceChildren(
    el('h2', { class: 'card-title', text: t.yearlyTitle }),
    el('div', { class: 'table-wrap' },
      el('table', { class: 'evidence-table v-table' },
        el('caption', { class: 'sr-only', text: t.yearlyTitle }),
        el('thead', {}, el('tr', {},
          el('th', { scope: 'col', text: t.yearlyCorner }),
          view.yearly.map((y) => el('th', { scope: 'col', class: 'num', text: y.partial ? fillTemplate(t.yearPartial, { year: y.year }) : y.year })))),
        el('tbody', {},
          el('tr', {}, el('th', { scope: 'row', text: t.yearlyRowRatio }),
            view.yearly.map((y) => el('td', { class: 'num', text: fillTemplate(t.yearlyCell, { d: y.discrimination }) }))),
          el('tr', {}, el('th', { scope: 'row', text: t.yearlyRowOrder }),
            view.yearly.map((y) => el('td', { class: 'num', text: orderText(t, y.orderHolds) })))))));

  // 보조 자료 한 줄 (표 없음)
  if (view.reference) {
    $('v-reference').replaceChildren(
      el('h2', { class: 'card-title', text: t.referenceTitle }),
      el('p', { class: 'v-line', text: view.reference.text }));
  } else $('v-reference').hidden = true;

  // 한계 — rules.json text.validation.limits(사람 승인 12/4, 검토 G2·R2). 1번 "상관관계…"는 굵게
  $('v-limits').replaceChildren(
    el('h2', { class: 'card-title', text: t.limitsTitle }),
    el('ul', { class: 'v-limits' },
      t.limits.map((x, i) => el('li', {}, i === 0 ? el('strong', { text: `ⓘ ${x}` }) : x))));

  $('v-source').textContent = fillTemplate(t.source, { time: view.generatedAtKst ? `${view.generatedAtKst} (KST)` : '—' });
}

async function start() {
  const status = document.getElementById('v-status');
  const [L, R, rules] = await Promise.allSettled([
    getJSON('data/validation-L.json'),
    getJSON('data/validation-R.json'),
    getJSON('config/rules.json'),
  ]);
  wireFontButtons(rules.status === 'fulfilled' ? rules.value?.text : null);
  const t = rules.status === 'fulfilled' ? rules.value?.text?.validation : null;
  if (L.status !== 'fulfilled' || !t) {
    status.textContent = t?.loadFailed ?? status.dataset.failed;
    return;
  }
  render(L.value, R.status === 'fulfilled' ? R.value : null, t);
  status.textContent = '';
  status.hidden = true;
  document.getElementById('v-content').hidden = false;
}

start();
