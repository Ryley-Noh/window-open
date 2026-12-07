// js/ui/panel.js — 지도 정보 상자·공장 상세 패널 (UI-2, PRD 9장 S3·S4, 9.4.1, 10.1, 8.3 (7))
// 판정 결과(사업장 score·wind.calm)와 이미 받아 둔 TMS 배출구 값(tmsParse 결과)을 그리기만 한다.
// 점수·관문·배출 수준을 다시 계산하지 않는다. 정확한 소재지 주소는 넣지 않는다(PRD 9.4.1).
// 단위·평균 주기는 기술문서·포털 출력 항목에 없어(api-facts 1절, 12/7) 쓰지 않는다. 문구는 config/rules.json text.panel·text.mapInfo
import { TMS_ITEMS } from '../core/tmsParse.js';
import { ALIGN_MATCH, ALIGN_ADJACENT } from '../core/rules.js';
import { levelStyle, precisionLabel, fillTemplate, displayPct } from './cards.js';

const CLEANSYS_URL = 'https://www.cleansys.or.kr/index.do'; // 카드 UI-2 3절 원문 링크

// ---------- 순수 함수 (DOM 없음) ----------

// UI-2 패널 표 — 배출구 여러 개면 항목마다 기준 대비가 가장 높은 배출구 값 한 줄(기준 대비가 없으면 값이 있는 첫 배출구).
// 측정값이 숫자가 아닌 항목(null·상태 문자열)은 뺀다. 순서는 TMS 7종(PRD 10.1).
// stacks: [{ stackCode, time, items: { tsp: { value, std, pct }, ... } }]
// 반환 { rows: [{ key, value, std, pct, stackCode, time }], stackCount, times: 고른 행의 측정 시각(중복 없이 오름차순) }
export function panelRows(stacks) {
  const list = Array.isArray(stacks) ? stacks : [];
  const rows = [];
  for (const key of TMS_ITEMS) {
    let best = null;
    for (const s of list) {
      const it = s?.items?.[key];
      if (it?.value == null) continue;
      const better = best == null
        || (it.pct != null && (best.pct == null || it.pct > best.pct));
      if (better) best = { key, value: it.value, std: it.std ?? null, pct: it.pct ?? null, stackCode: s.stackCode, time: s.time ?? null };
    }
    if (best) rows.push(best);
  }
  const times = [...new Set(rows.map((r) => r.time).filter((t) => t != null))].sort();
  return { rows, stackCount: list.length, times };
}

// UI-2 바람 문장 — 판정이 정한 풍향 관문 결과(score.align·excluded·inside)와 정온(wind.calm)을 말로만 바꾼다.
// 정온 → 구역 안(Q-14, 집이 도형 안) → 제외 → 일치 → 인접 순. 관문 결과가 없거나 모르는 값이면 null(문장을 지어내지 않음)
export function windSentence(f, wind, text) {
  const t = text?.mapInfo;
  const s = f?.score;
  if (!t || !s) return null;
  if (wind?.calm) return t.calm;
  if (s.inside) return t.inside;
  if (s.excluded) return t.away;
  if (s.align === ALIGN_MATCH) return t.match;
  if (s.align === ALIGN_ADJACENT) return t.adjacent;
  return null;
}

// UI-2 패널 열림 상태 — 열린 사업장 id 하나. sync는 표 ↔ 지도 선택(F-UI2 createFacilityLink)을 따라가고,
// dismiss(× 버튼)·onKey(Esc)는 사용자가 패널을 닫는 길 — 닫으면 연 요소로 포커스를 돌려준다(restoreFocus(opener, id))
// open(id)·close()·restoreFocus는 호출부(main.js)가 DOM으로 한다 — 이 함수는 순서와 상태만.
// open(id)이 false를 돌려주면(그 사업장을 그리지 못함) 열린 상태로 두지 않는다(검토 참고 14)
export function createPanelState({ open, close, restoreFocus }) {
  let current = null;
  let opener = null;
  const shut = () => {
    const id = current;
    const from = opener;
    current = null;
    opener = null;
    close();
    restoreFocus?.(from, id);
    return id;
  };
  return {
    get current() { return current; },
    // 선택이 바뀌었을 때(id) 또는 풀렸을 때(null). 같은 사업장을 다시 눌러 풀린 경우는 누른 요소에 포커스가 있으므로 옮기지 않는다
    sync(id, from = null) {
      if (id == null) {
        if (current == null) return;
        current = null;
        opener = null;
        close();
        return;
      }
      if (open(id) === false) {
        if (current != null) close();
        current = null;
        opener = null;
        return;
      }
      current = id;
      opener = from;
    },
    // × 버튼 — 닫은 사업장 id를 돌려준다(호출부가 표·지도 강조도 푼다)
    dismiss() { return current == null ? null : shut(); },
    // Esc — 열려 있을 때만 닫고 true
    onKey(e) {
      if (e?.key !== 'Escape' || current == null) return false;
      shut();
      return true;
    },
  };
}

// ---------- 그리기 ----------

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

// "2026-11-23 23:30" → "23:30"
const hhmm = (t) => /(\d{2}:\d{2})$/.exec(t ?? '')?.[1] ?? null;

// 정보 상자·패널 첫 줄 — 대략 위치 · 우리 집에서 거리(근거 표와 같은 대표점 값) · 바람 문장
export function infoParts(f, vm, text) {
  const parts = [precisionLabel(f)];
  if (f.score?.distance_km != null) parts.push(fillTemplate(text.mapInfo.distance, { km: f.score.distance_km }));
  const w = windSentence(f, vm.wind, text);
  if (w) parts.push(w);
  return parts;
}

// 지도 왼쪽 아래 정보 상자 — 마우스 올림·키보드 포커스 때. f가 null이면 숨김
export function renderMapInfo(box, f, vm, text) {
  if (!box) return;
  if (!f || !text?.mapInfo) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.replaceChildren(el('strong', { text: f.label }), el('span', { text: infoParts(f, vm, text).join(' · ') }));
  box.hidden = false;
}

// 기준 대비 칸 — 막대(장식) + 모양 + 글자 %(색만으로 말하지 않음) + 배출 수준 구간 이름(levelStyle)
function pctCell(pct) {
  const shown = displayPct(pct);
  const td = el('td', { class: 'pct-cell' });
  if (shown == null) { td.textContent = '—'; return td; }
  const lv = levelStyle(shown);
  const bar = el('span', { class: 'pct-bar', 'aria-hidden': 'true' }, el('span', { class: `pct-fill lv-bg-${lv.key}` }));
  bar.firstChild.style.width = `${Math.min(shown, 100)}%`;
  td.append(bar, el('span', { class: `lv lv-${lv.key}`, 'aria-hidden': 'true', text: lv.glyph }), ` ${shown}%`,
    el('span', { class: 'pct-name' }, el('span', { class: 'sr-only', text: ' · ' }), lv.name));
  return td;
}

const num = (v) => (v == null ? '—' : String(v));

// 공장 상세 패널 내용(PRD 9장 S4) — f: 뷰 모델 사업장(f.tms = { stacks }가 있으면 표), vm: 화면 뷰 모델
// onClose: × 버튼. 제목 h3는 tabindex -1(열 때 포커스 받을 수 있게)
export function renderPanel(root, f, vm, text, { onClose } = {}) {
  const t = text.panel;
  root.replaceChildren();
  const title = el('h3', { class: 'panel-title', id: 'fac-panel-title', tabindex: '-1', text: f.label });
  const closeBtn = el('button', { type: 'button', class: 'panel-close', 'aria-label': `${t.close}: ${f.label}`, text: '×' });
  if (onClose) closeBtn.addEventListener('click', onClose);
  root.append(el('span', { class: 'panel-grip', 'aria-hidden': 'true' }), el('div', { class: 'panel-head' }, title, closeBtn));
  root.append(el('p', { class: 'panel-info', text: infoParts(f, vm, text).join(' · ') }));

  const stacks = f.tms?.stacks;
  if (!stacks) {
    // 가상 시나리오(source fallback)는 배출구 자료가 없다 — 데모 파일은 바꾸지 않는다
    root.append(el('p', { class: 'muted', text: vm.source === 'fallback' ? t.demoNoData : t.noData }));
  } else {
    const { rows, stackCount, times } = panelRows(stacks);
    if (times.length) root.append(el('p', { class: 'panel-time', text: fillTemplate(t.measuredAt, { time: times.map(hhmm).filter(Boolean).join('·') }) }));
    if (!rows.length) {
      root.append(el('p', { class: 'muted', text: t.noData }));
    } else {
      const head = el('tr', {}, [t.colItem, t.colStd, t.colValue, t.colPct].map((h) => el('th', { scope: 'col', text: h })));
      const body = rows.map((r) => el('tr', {},
        el('th', { scope: 'row', text: t.itemNames?.[r.key] ?? r.key }),
        el('td', { class: 'num', text: num(r.std) }),
        el('td', { class: 'num', text: num(r.value) }),
        pctCell(r.pct)));
      root.append(el('div', { class: 'table-wrap' }, el('table', { class: 'evidence-table panel-table' },
        el('caption', { class: 'sr-only', text: fillTemplate(t.caption, { name: f.label }) }),
        el('thead', {}, head), el('tbody', {}, body))));
      if (stackCount > 1) root.append(el('p', { class: 'muted', text: fillTemplate(t.multiStack, { n: stackCount }) }));
    }
  }
  root.append(el('p', { class: 'panel-note', text: t.outletNote }));
  root.append(el('p', { class: 'panel-source' },
    el('a', { href: CLEANSYS_URL, target: '_blank', rel: 'noopener' }, `${t.source} `, el('span', { 'aria-hidden': 'true', text: '↗' }))));
}
