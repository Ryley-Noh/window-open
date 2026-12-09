// js/ui/panel.js — 지도 정보 상자·공장 상세 패널 (UI-2, PRD 9장 S3·S4, 9.4.1, 10.1, 8.3 (7))
// 판정 결과(사업장 score·wind.calm)와 이미 받아 둔 TMS 배출구 값(tmsParse 결과)을 그리기만 한다.
// 점수·관문·배출 수준을 다시 계산하지 않는다. 정확한 소재지 주소는 넣지 않는다(PRD 9.4.1).
// 단위·평균 주기는 기술문서·포털 출력 항목에 없어(api-facts 1절, 12/7) 쓰지 않는다. 문구는 config/rules.json text.panel·text.mapInfo
import { TMS_ITEMS } from '../core/tmsParse.js';
import { ALIGN_MATCH, ALIGN_ADJACENT } from '../core/rules.js';
import { levelStyle, precisionLabel, fillTemplate, displayPct, stationLineParts, stagnationLineText, facilityButton, dayHourLabel, siteFailedText, windDirName, worstStationItem, ITEM_ORDER, cardHead, precisionKind } from './cards.js';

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

// UI-3 "왜 그런가요?" 쉬운 말 이유 — 판정·측정 결과를 문장으로만 옮긴다(새 계산 없음, 입력 vm 값만).
// ① 바람: 정온이면 정온 안내(text.calmNote), 근거 표 상위 사업장(top)이 없으면 사업장 없음 문장,
//    가장 앞 사업장(judge 정렬 = 점수가 가장 높은 곳)이 제외면 "주변 사업장 쪽에서 오지 않아요", 아니면 그 사업장 바람 문장(UI-2 windSentence).
//    관문 결과를 말로 바꿀 수 없으면(windSentence null) 이 줄은 뺀다(지어내지 않음)
// ② 측정소 공기: W-1과 같은 6항목·순서로 고른 한 값(stationLineParts — UI-5에서 답 카드 한 줄은 지움, 6타일 카드가 항목별로 보임)
// ②-1 경보: 발령 중이고 이름이 있으면(S18, 사람 결정 12/7 — 경보로 W-1이 된 이유가 빠지지 않게)
// ③ 대기정체: 받은 값이 있을 때만(stagnationLineText). 받지 못했으면 아래 대기정체 카드(UI-5)의 "확인 불가"가 이미 알린다
// whyItems는 줄마다 kind(estimated 바람·예보 / measured 측정소·경보)를 붙인다 — 화면이 측정값 줄을 점선으로 나눈다(S3 A)
export function whyLines(vm, text) {
  return whyItems(vm, text).map((x) => x.text);
}

export function whyItems(vm, text) {
  const t = text.ui.why;
  const lines = [];
  const top = (vm?.facilities ?? []).find((f) => f.top);
  const est = (s) => lines.push({ kind: 'estimated', text: s });
  const meas = (s) => lines.push({ kind: 'measured', text: s });
  if (vm?.wind?.calm) est(text.calmNote);
  else if (!top) est(fillTemplate(text.reasons.noFacility, { radius: vm?.radius_km }));
  else if (top.score?.excluded) est(t.windAway);
  else {
    const sentence = windSentence(top, vm.wind, text);
    if (sentence) est(fillTemplate(t.wind, { name: top.label, sentence }));
  }
  const sl = stationLineParts(vm?.station, text);
  meas(fillTemplate(t.station, { label: sl.label, value: sl.value }));
  if (vm?.alert?.active && vm.alert.name) meas(fillTemplate(t.alert, { name: vm.alert.name }));
  if (vm?.stagnation) est(stagnationLineText(vm.stagnation, text.stagnation));
  return lines;
}

// UI-6 R7 "왜 그런가요?" 안 안내 줄 — 요약 칸 title에만 있던 두 문장을 터치·키보드 사용자도 보게(사람 결정 12/9).
// 바람 꼬리 "바람이 바뀌면 판정도 바뀌어요"(PRD 4장 F)는 바람 자료가 있을 때, 공기 머무름 설명(stayHint)은 값이 있을 때만
export function whyNotes(vm, text) {
  const notes = [];
  if (!(vm?.windError || !vm?.wind)) notes.push(text.ui.bottom.windTail);
  if (vm?.stagnation) notes.push(text.ui.summary.stayHint);
  return notes;
}

// ---------- UI-5 바람·사업장·대기정체 데이터 → UI-6 답 카드 요약 3칸·"지금 살펴볼 사업장" 카드 — vm 값만 옮긴다(새 계산 없음) ----------

// 바람 — 큰 글자 풍속, 작은 글자 방향(16방위 이름, 정온이면 calmNote) · 관측 시각 · "바람이 바뀌면 판정도 바뀌어요"(PRD 4장 F).
// 방위 이름은 windDirName(화면 표시용 변환, 각도 숫자는 3단계에만 — UI-6 3.3). 바람 자료가 없으면(windError) 오류 문구만
export function windCardData(vm, text) {
  const b = text.ui.bottom;
  if (vm?.windError || !vm?.wind) return { big: null, lines: [text.ui.main.windError] };
  const w = vm.wind;
  const dir = windDirName(w.vec, text.validation?.dirNames);
  const lines = [w.calm ? text.calmNote : dir ? fillTemplate(b.windFrom, { dir }) : null].filter(Boolean);
  const time = dayHourLabel(vm.base_time);
  if (time) lines.push(fillTemplate(b.windObserved, { time }));
  lines.push(b.windTail);
  return { big: w.wsd == null ? null : fillTemplate(b.windSpeed, { wsd: w.wsd }), lines };
}

// 점수가 높은 사업장 3곳 — 근거 표와 같은 top(judge 정렬 그대로, UI-3 D3 A). 모양 기호 + 거리 + 바람 문장(windSentence).
// 바람 자료가 없으면 null(카드 숨김), 반경 안 사업장이 없으면 사업장 없음 문장
export function topCardData(vm, text) {
  if (vm?.windError) return null;
  const top = (vm?.facilities ?? []).filter((f) => f.top);
  if (!top.length) return { items: [], empty: fillTemplate(text.reasons.noFacility, { radius: vm?.radius_km }) };
  return {
    items: top.map((f) => {
      const lv = levelStyle(f.level_pct);
      return {
        id: f.id, label: f.label, glyph: lv.glyph, levelKey: lv.key, levelName: lv.name,
        distance: f.score?.distance_km == null ? null : fillTemplate(text.mapInfo.distance, { km: f.score.distance_km }),
        wind: windSentence(f, vm.wind, text),
      };
    }),
    empty: null,
  };
}

// 공기 머무름(대기정체) — 큰 글자 단계, 작은 글자 "{hour}시 예보"(발표 시각, 형식이 다르면 뺌).
// 없음·실패·필드 없음은 "공기 머무름 정도는 확인하지 못했어요"(PRD 10.4)
export function stagCardData(vm, text) {
  const s = vm?.stagnation;
  if (!s) return { big: null, line: text.stagnation.unknown };
  const m = /^\d{8}(\d{2})$/.exec(s.issuedAt ?? '');
  return { big: s.level ?? null, line: m ? fillTemplate(text.stagnation.hour, { hour: String(Number(m[1])) }) : null };
}

// UI-6 답 카드 오른쪽 요약 3칸 — 바람(초속·16방위·관측 시각) · 동네 공기(측정값: 6항목 중 가장 나쁜 등급 + 그 항목 이름,
// 답 카드·"왜 그런가요?"와 같은 stationLineParts 규칙 — 확인 불가면 "확인하지 못했어요") · 공기 머무름(단계 + 예보 시각).
// 반환 [{ key, title, value(없으면 null → 화면 "—"), lines: [], hint?(칸 title), grade?(동네 공기 칩) }]
export function summaryTiles(vm, text) {
  const u = text.ui.summary;
  const w = windCardData(vm, text);
  const ok = !(vm?.windError || !vm?.wind);
  const wind = { key: 'wind', title: u.wind, value: w.big, lines: ok ? w.lines.slice(0, -1) : w.lines, hint: ok ? text.ui.bottom.windTail : null };
  const sl = stationLineParts(vm?.station, text);
  const worst = sl.grade === 'none' ? null : worstStationItem(vm?.station);
  const air = worst
    ? { key: 'air', title: u.air, value: worst.level, lines: [text.itemNames?.[worst.key] ?? worst.key], grade: sl.grade }
    : { key: 'air', title: u.air, value: u.airUnknown, lines: [], grade: 'none' };
  const sd = stagCardData(vm, text);
  const stay = { key: 'stay', title: u.stay, value: sd.big, lines: sd.line ? [sd.line] : [], hint: u.stayHint };
  return [wind, air, stay];
}

// UI-6 1.1 처음 상태(주소 고르기 전) · 1.2 불러오는 중 — 같은 칸에 기다림 문구만(칸 크기 그대로)
// 반환 { headline, reason, summary: 요약 3칸(값 "—"), tiles: 측정소 6칸(none), top: 사업장 카드 문구 }
const WAIT_VALUE = '—';
export function emptyView(text, loading = false) {
  const u = text.ui;
  const wait = loading ? u.empty.loading : u.summary.waiting;
  return {
    headline: loading ? u.empty.loading : u.empty.headline,
    reason: loading ? null : u.empty.reason,
    summary: ['wind', 'air', 'stay'].map((key) => ({ key, title: u.summary[key], value: WAIT_VALUE, lines: [wait], grade: key === 'air' ? 'none' : undefined })),
    tiles: ITEM_ORDER.map((key) => ({ key, name: text.itemNames?.[key] ?? key, grade: 'none', level: WAIT_VALUE })),
    top: wait,
  };
}

// UI-6 오른쪽 열 "지금 살펴볼 사업장" 카드 — 근거 표와 같은 top 3곳(topCardData), 이름은 같은 fac-link 버튼(표 ↔ 지도 · 패널 연결 그대로).
// message가 있으면(처음 상태·불러오는 중·바람 오류) 그 문구만
export function renderTopCard(root, vm, text, message = null) {
  if (!root) return;
  root.replaceChildren(cardHead(text.ui.why.nearTitle));
  const td = message == null ? topCardData(vm, text) : null;
  if (!td) { root.append(el('p', { class: 'top-empty', text: message ?? text.ui.main.windError })); return; }
  if (!td.items.length) { root.append(el('p', { class: 'top-empty', text: td.empty })); return; }
  root.append(el('ol', { class: 'top-list' }, td.items.map((x) => el('li', {},
    el('div', { class: 'top-name' },
      el('span', { class: `lv lv-${x.levelKey}`, 'aria-hidden': 'true', text: x.glyph }),
      el('span', { class: 'sr-only', text: `${x.levelName} · ` }),
      x.id ? facilityButton({ id: x.id, label: x.label }) : el('span', { text: x.label })),
    el('span', { class: 'top-meta', text: [x.distance, x.wind].filter(Boolean).join(' · ') })))));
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

// UI-6 3.4 사업장 상세 패널의 위치 표기 — 원(A·B, "대략 ±r km")이면 쉬운 말 "위치는 대략 r km 안쪽이에요"(text.panel.approx),
// 구역·정확·구역 안은 precisionLabel 그대로. precisionLabel 자체(근거 표·AI 해설 입력)는 바꾸지 않는다
export function panelPlace(f, text) {
  const p = precisionKind(f);
  return p.kind === 'approx' && text?.panel?.approx ? fillTemplate(text.panel.approx, { r: p.r_km }) : precisionLabel(f);
}

// 정보 상자·패널 첫 줄 — 대략 위치 · 우리 집에서 거리(근거 표와 같은 대표점 값) · 바람 문장. easy(UI-6): 패널은 쉬운 위치 표기
export function infoParts(f, vm, text, { easy = false } = {}) {
  const parts = [easy ? panelPlace(f, text) : precisionLabel(f)];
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
  root.append(el('p', { class: 'panel-info', text: infoParts(f, vm, text, { easy: true }).join(' · ') }));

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

// UI-3 "왜 그런가요?" 안 — 쉬운 말 이유(whyLines) + (UI-5) 구역 안내 한 줄(브이월드 실패 때).
// 상위 3곳 목록은 아래 3칸 카드, 측정소 카드·등급 범례는 6타일 카드로 옮겼다(중복 제거, UI-5 4절)
export function renderWhy(root, vm, text) {
  if (!root) return;
  // 바람·대기정체(추정·예보)와 측정소·경보(측정값)를 다른 목록으로 — 측정값 목록은 점선 위 칸(S3 A). 측정값 목록 이름(B4)
  const items = whyItems(vm, text);
  const list = (kind, cls, label) => el('ul', { class: cls, 'aria-label': label }, items.filter((x) => x.kind === kind).map((x) => el('li', { text: x.text })));
  // R7 안내 줄은 추정 목록 바로 아래(바람·공기 머무름 설명) — 측정값 칸(점선)과 섞지 않는다
  const notes = whyNotes(vm, text).map((t) => el('p', { class: 'advice-note', text: t }));
  root.replaceChildren(list('estimated', 'why-lines'), ...notes, list('measured', 'why-lines why-measured', text.ui.why.measuredAria));
  const site = siteFailedText(vm.sites, text);
  if (site) root.append(el('p', { class: 'advice-note', text: site }));
}
