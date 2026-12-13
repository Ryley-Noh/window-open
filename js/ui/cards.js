// js/ui/cards.js — 창문 안내 카드(F-08 3단계)·측정소 카드(F-11)·판정 근거 표(F-09) (PRD 8.4·8.4.1·8.5·9.2)
// 판정 결과를 받아 그리기만 한다. 점수·등급·φ·창문 안내 조건을 다시 계산하지 않는다.
// 안내 문구·배지·footer·[왜?]는 config/rules.json의 text에서 받는다.
import { levelScore, ALIGN_MATCH, ALIGN_ADJACENT } from '../core/rules.js';
import { stationConfirmed, GRADE_DEFAULTS, BAD_GRADES } from '../core/grade.js';

// ---------- 공통 ----------

// 자리 표시자 채우기 — "{radius}" → vars.radius. 값이 없는 자리는 그대로 둔다
export function fillTemplate(tpl, vars = {}) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
}

// "2026-11-29T15:00+09:00" → "15시" (문자열의 시각을 그대로 읽는다 — 기기 시간대와 무관)
export function hourLabel(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? '');
  if (!m) return '';
  return m[2] === '00' ? `${Number(m[1])}시` : `${Number(m[1])}시 ${m[2]}분`;
}

// "2026-11-23T23:30+09:00" → "11/23 23시 30분" (저장 데이터는 날짜가 섞이므로 날짜까지 적는다, F-REAL 리뷰 2)
export function dayHourLabel(iso) {
  const m = /^\d{4}-(\d{2})-(\d{2})T/.exec(iso ?? '');
  return m ? `${Number(m[1])}/${Number(m[2])} ${hourLabel(iso)}` : hourLabel(iso);
}

// ---------- UI-3 글자 크기 조절 ----------
// 단계는 카드 UI-3 3절(90·100·115·130%) — 화면 표시 배율이라 판정과 무관. 값은 브라우저 저장소(되면)와 메모리
export const FONT_STEPS = [0.9, 1, 1.15, 1.3];
const FONT_KEY = 'fontScale';

// 지금 배율에서 dir(+1 올림 / -1 내림)만큼 한 단계. 끝에서는 멈춘다. 모르는 값이면 100%에서 시작
export function stepFontScale(cur, dir) {
  let i = FONT_STEPS.indexOf(cur);
  if (i < 0) i = FONT_STEPS.indexOf(1);
  return FONT_STEPS[Math.min(FONT_STEPS.length - 1, Math.max(0, i + Math.sign(dir)))];
}

// storage: getItem·setItem이 있는 저장소(또는 null). 읽기·쓰기가 실패하면 메모리 값만 쓴다(사생활 보호 모드 등)
export function createFontScale(storage) {
  let value = 1;
  try {
    const saved = Number(storage?.getItem(FONT_KEY));
    if (FONT_STEPS.includes(saved)) value = saved;
  } catch { /* 저장소를 못 쓰면 100% */ }
  return {
    get value() { return value; },
    step(dir) {
      value = stepFontScale(value, dir);
      try { storage?.setItem(FONT_KEY, String(value)); } catch { /* 메모리만 */ }
      return value;
    },
  };
}

// 브라우저 저장소(없거나 막혀 있으면 null) — 글자 크기 배율 한 값만 둔다(판정·API 자료는 저장하지 않음)
export function fontStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

// 측정소 항목 순서(측정소 6타일·W-1 이음·"왜 그런가요?" 측정소 줄·UI-6 처음 상태 6칸 공통)
export const ITEM_ORDER = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

// ---------- UI-6 화면 표시용 작은 도우미 ----------

// UI-6 바람 각도(VEC, 불어오는 쪽) → 16방위 이름 — 화면 표시용 변환(판정과 무관). 22.5° 칸, 경계(11.25° 등)는 다음 칸.
// dirNames = config/rules.json text.validation.dirNames(16개). 값이 숫자가 아니거나 이름표가 16개가 아니면 null
const DIR_COUNT = 16;
const DIR_STEP = 360 / DIR_COUNT;
export function windDirName(deg, dirNames) {
  if (typeof deg !== 'number' || !Number.isFinite(deg) || !Array.isArray(dirNames) || dirNames.length !== DIR_COUNT) return null;
  const i = Math.floor((((deg % 360) + 360) % 360 + DIR_STEP / 2) / DIR_STEP) % DIR_COUNT;
  return dirNames[i];
}

// UI-6 1.3 발표용 줄(예시·시나리오)은 주소에 ?demo가 있을 때만
export function isDemoMode(search) {
  try { return new URLSearchParams(search ?? '').has('demo'); } catch { return false; }
}

// UI-8 1-2(사람 12/13) 지금 자료를 받지 못했을 때 — 'live'(지금 자료로 판정) | 'snapshot'(저장 자료로 판정) | 'error'(판정 안 함, 오류 안내)
// 일반 화면: 키가 없거나 굴뚝(TMS) 지금 자료가 없으면 error. 바람·측정소·대기정체·경보 실패는 지금처럼 각자의 안내(여기서 보지 않음)
// 발표 화면(?demo): 키가 없으면 저장 자료(F-19 폴백). 키가 있으면 live — 굴뚝 실패는 decideLiveSources가 저장 자료로 대신한다
export function liveFailMode({ hasKey, tmsOk, demo }) {
  if (!hasKey) return demo ? 'snapshot' : 'error';
  if (!tmsOk && !demo) return 'error';
  return 'live';
}

// UI-8 4 "AI 해설 보기"를 열 때만, 해설 카드가 대기(idle)일 때만 바로 부른다(PRD 11장 버튼을 눌렀을 때만 호출).
// 다른 펼치기를 열 때·닫을 때·만드는 중·이미 나온 뒤·실패 뒤("다시 시도"를 사람이 누른다)에는 부르지 않는다
export const EXPLAIN_FOLD = 'fold-explain';
export function shouldAutoExplain(openedFold, status) {
  return openedFold === EXPLAIN_FOLD && status === 'idle';
}

// UI-6 펼치기 버튼 3개 — 한 번에 하나, 같은 버튼을 다시 누르면 닫힘. 반환 = 열 내용 id(없으면 null)
export function nextFold(current, clicked) {
  return current === clicked ? null : clicked;
}

// UI-6 펼치기 열기·닫기(DOM) — 버튼 button.fold-btn[data-fold]와 내용 .fold-panel(id). id가 null이면 모두 닫음.
// 지도에서 사업장을 고르면 markFacilityRows가 "계산 과정 보기"를 이것으로 연다
export function openFold(id) {
  for (const b of document.querySelectorAll('button.fold-btn[data-fold]')) b.setAttribute('aria-expanded', String(b.dataset.fold === id));
  for (const p of document.querySelectorAll('.fold-panel')) p.hidden = p.id !== id;
  return id;
}
export function currentFold() {
  return document.querySelector('button.fold-btn[aria-expanded="true"]')?.dataset.fold ?? null;
}

// 저장된 응답(실제 저장본·가상 시나리오)인지 — 실시간 연결 전까지는 모두 저장 데이터
const isStored = (vm) => vm.source === 'snapshot' || vm.source === 'fallback';

// 요소 만들기 도우미 — 문자열은 textContent로만 넣는다(HTML 주입 없음)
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

// PRD 9.4 색 구간 — 색 + 아이콘 모양 + 범례 문구를 함께 바꾼다. 지도(map.js)도 같이 쓴다
// 30%·70% 경계는 rules.js levelScore(배출 수준 점수 0/1/2)를 그대로 따르고, 100%는 배출허용기준 자체다
const LEVEL_STYLES = {
  none: { key: 'none', glyph: '○', name: '측정값 없음/점검 중', color: '#6b7280' },
  low:  { key: 'low',  glyph: '●', name: '기준보다 크게 낮음', color: '#15803d' },
  mid:  { key: 'mid',  glyph: '◆', name: '기준의 절반 안팎', color: '#a16207' },
  near: { key: 'near', glyph: '▲', name: '기준에 가까움', color: '#c2410c' },
  over: { key: 'over', glyph: '■', name: '기준값 이상 측정 (미확정 자료)', color: '#b91c1c' },
};
// UI-2 "지도 자세히"를 끈 기본 지도의 사업장 색 — 등급 5색·창문 안내 2색·부채꼴 파랑과 겹치지 않는 따뜻한 회색(흰 바탕 7.6:1)
export const FAC_NEUTRAL = '#57534e';

// UI-3 S14 색 값은 여기 한 곳 — 카카오 지도 객체(map.js)는 이 문자열을, CSS는 이 값을 넣은 변수(--level-*·--fac-neutral)를 쓴다
export function applyLevelColors(rootEl) {
  for (const s of Object.values(LEVEL_STYLES)) rootEl?.style.setProperty(`--level-${s.key}`, s.color);
  rootEl?.style.setProperty('--fac-neutral', FAC_NEUTRAL);
}
const STANDARD_PCT = 100; // PRD 9.4 배출허용기준 자체(기준 대비 100%) — 가정 아님
export const LEVEL_ORDER = ['none', 'low', 'mid', 'near', 'over'].map((k) => LEVEL_STYLES[k]);

export function levelStyle(pct) {
  if (pct == null) return LEVEL_STYLES.none;
  if (pct >= STANDARD_PCT) return LEVEL_STYLES.over;
  return [LEVEL_STYLES.low, LEVEL_STYLES.mid, LEVEL_STYLES.near][levelScore(pct)];
}

// F-04 D-7 P% 표시 — 정수로 내림, 0 미만은 0. 반올림하면 69.6%가 "70%·▲"로 보이는데 점수는 1점(70% 미만)이 되어 어긋나므로 내림.
// 판정 level_pct(main.js)와 공장 상세 패널 표(UI-2 panel.js)가 같은 규칙을 쓴다
export const displayPct = (v) => (v == null ? null : Math.max(0, Math.floor(v)));

// PRD 8.5 위치 정확도 — A이고 r ≤ 0.2km면 "정확", A·B는 "대략 ±r km", C·D는 "구역", 집이 도형 안이면 "구역 안"
const EXACT_MAX_KM = 0.2; // PRD 8.5 "정확"(A, r ≤ 0.2km)
const ORIGIN_LABEL = { manual: '직접 작성', vworld: '지적도 기준' }; // .claude/rules/ui.md 구역 출처 표시

// 위치 정확도 종류 — inside | exact | approx(대략 ±r km, r_km 함께) | zone. UI-6 패널 쉬운 표기(panel.js panelPlace)도 이 결과를 쓴다
export function precisionKind(f) {
  if (f.score?.inside) return { kind: 'inside' };
  const circle = f.shapes?.find((s) => s.type === 'circle');
  if ((f.precision === 'A' || f.precision === 'B') && circle) {
    if (f.precision === 'A' && circle.r_km <= EXACT_MAX_KM) return { kind: 'exact' };
    return { kind: 'approx', r_km: circle.r_km };
  }
  return { kind: 'zone' };
}

export function precisionLabel(f) {
  const p = precisionKind(f);
  if (p.kind === 'inside') return '구역 안';
  if (p.kind === 'exact') return '정확';
  if (p.kind === 'approx') return `대략 ±${p.r_km}km`;
  const origin = f.shapes?.map((s) => ORIGIN_LABEL[s.origin]).find(Boolean);
  return origin ? `구역(${origin})` : '구역';
}

// ---------- 저장 데이터 배지 (PRD 13장 데이터 신선도) ----------

export function renderSourceBadge(root, vm, text) {
  root.replaceChildren();
  if (vm.source === 'fallback') {
    root.append(el('span', { class: 'badge badge-muted', text: fillTemplate(text.ui.cards.sourceBadge, { time: hourLabel(vm.base_time) }) }));
  }
}

// ---------- 창문 안내 카드 (F-08, PRD 8.4·8.4.1·9.2) ----------

// UI-1 창문 그림 상태(data-advice) — decideWindowAdvice가 정한 rule과 판정 grade에서만 고른다(새 판단 없음).
// W-0 + 낮음은 열림·닫힘 어느 쪽도 아닌 check(PRD 8.4.1: W-0은 "열어도 좋아요"라 안내하지 않음).
// W-0 + 보통·높음은 큰 글씨가 등급 headline(짧게·닫아 두기)이라 그 행동 그림 short·close(사람 결정 12/7 B).
// 그 밖은 예전 adviceTone과 같은 결과: W-1·W-2(높음) → close, W-3(보통) → short, W-4(낮음) → open.
// rule이 없으면 grade로 고르되 open은 내지 않는다 — 열림 그림은 "창문 열어도 좋아요"(W-4 = 판정 낮음)에서만(AGENTS 3.4).
// W-4인데 판정이 낮음이 아니면(깨진 vm, 검토 Codex 고칠 것 1) open 대신 short
const RULE_STATE = { 'W-1': 'close', 'W-2': 'close', 'W-3': 'short', 'W-4': 'open' };
export function adviceState(vm) {
  const rule = vm?.advice?.rule;
  if (rule === 'W-0' && vm?.grade === '낮음') return 'check';
  const st = RULE_STATE[rule] ?? (vm?.grade === '높음' ? 'close' : 'short');
  return st === 'open' && vm?.grade !== '낮음' ? 'short' : st;
}

// UI-1 측정소 등급 이름 → data-grade 키(색 토큰 --grade-*). 모르는 값·없음은 none
const GRADE_KEY = { '좋음': 'good', '보통': 'normal', '나쁨': 'bad', '매우나쁨': 'verybad' };
export function gradeKey(name) {
  return GRADE_KEY[name] ?? 'none';
}

// UI-1 답 카드 측정소 한 줄 — 측정소 카드와 decideWindowAdvice가 받은 등급을 그대로 고르기만 한다.
// 항목은 W-1 판단과 같은 6개(사람 결정 12/7 A — 큰 글씨와 어긋나지 않게).
// 순서도 W-1 → W-0과 같다: '나쁨' 이상 항목이 있으면 확인 여부와 무관하게 그 등급(큰 글씨와 어긋나지 않게),
// 없고 측정소를 확인하지 못했으면(stationConfirmed) none + 짧은 text.stationLine.unknown("확인 못 함"),
// 아니면 가장 나쁜 등급. (W-0 배지·작은 글씨에 이미 확인 못 했다는 문장이 있어 한 줄 값은 짧게 — UI-3 D2 B, 사람 결정 12/7)
// 반환 { grade: data-grade 키, label: 앞 문구, value: 등급(나쁨 이상이면 "등급 (항목)") }
const STATION_LINE_ITEMS = ITEM_ORDER;
export const GRADE_RANK = ['좋음', '보통', '나쁨', '매우나쁨']; // 에어코리아 등급 순서(좋음 → 매우나쁨) — UI-3 등급 범례도 같은 이름

// 6항목 중 가장 나쁜 등급(같으면 앞 항목) — { key, level } | null(고를 등급 없음). stationLineParts·UI-6 요약 "동네 공기" 칸 공통
export function worstStationItem(station) {
  const grades = station?.grades ?? {};
  let worst = null;
  for (const k of STATION_LINE_ITEMS) {
    const r = GRADE_RANK.indexOf(grades[k]);
    if (r >= 0 && (worst == null || r > worst.r)) worst = { key: k, r, level: grades[k] };
  }
  return worst && { key: worst.key, level: worst.level };
}

export function stationLineParts(station, text) {
  const t = text.stationLine;
  const worst = worstStationItem(station);
  const bad = worst != null && BAD_GRADES.includes(worst.level);
  // 고를 수 있는 등급이 하나도 없으면(예상 밖 문자열만 — 검토 Codex 막음 1) 확인 불가와 같이 none
  if (worst == null || (!bad && !stationConfirmed(station))) return { grade: 'none', label: t.label, value: t.unknown };
  const value = bad ? fillTemplate(t.levelItem, { level: worst.level, item: text.itemNames?.[worst.key] ?? worst.key }) : worst.level;
  return { grade: gradeKey(worst.level), label: t.label, value };
}

// UI-5 측정소 6타일(F-11 "측정된 값") — 측정소 응답의 등급 이름을 칸으로 옮기기만 한다(새 계산 없음).
// 순서 PM10·PM2.5·O₃·NO₂·SO₂·CO. 등급 이름이 GRADE_RANK에 없으면(null·상태 문자열) none + "자료 없음".
// 응답이 없으면(ok 아님) 타일 없이 카드 문구, 응답은 있으나 '확인됨'이 아니면(stationConfirmed, PRD 8.4.1) 타일 + 같은 문구.
// 반환 { tiles: [{ key, name, grade: data-grade 키, level: 등급 이름 | 자료 없음 }], notice: badges.noStation | null }
export function stationTiles(station, text) {
  const notice = stationConfirmed(station) ? null : text.badges.noStation;
  if (!station?.ok) return { tiles: [], notice };
  const tiles = ITEM_ORDER.map((k) => {
    const g = station.grades?.[k];
    const known = GRADE_RANK.includes(g);
    return { key: k, name: text.itemNames?.[k] ?? k, grade: known ? gradeKey(g) : 'none', level: known ? g : text.ui.cards.noData };
  });
  return { tiles, notice };
}

// F-27 대형 단지 구역을 받지 못했을 때 안내 한 줄(PRD 10.2.8) — 조회가 끝났고 실패 단지가 있을 때만, 아니면 null.
// UI-5: 이 문장은 "왜 그런가요?"와 근거 표 아래 두 곳에서만 쓴다(지도 범례에서는 뺌)
export function siteFailedText(sites, text) {
  if (!sites || sites.status === 'loading' || !sites.failed?.length || !text.siteFailed) return null;
  return fillTemplate(text.siteFailed, { sites: sites.failed.map((n) => n ?? text.ui.main.complexFallback).join('·') });
}

// ---------- UI-1 그림 (인라인 SVG, 모두 aria-hidden — 뜻은 옆 글자가 전달) ----------
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  for (const c of children) if (c) node.append(c);
  return node;
}

// 측정소 등급 칩 — 색(--grade-*, CSS가 data-grade로 고름) + 채움 모양(좋음 빈 원 · 보통 반 · 나쁨 ¾ · 매우나쁨 꽉 참 · 없음 점선)
const CHIP_FILL = { good: 0, normal: 0.5, bad: 0.75, verybad: 1 };
export function gradeChip(key) {
  const k = key in CHIP_FILL || key === 'none' ? key : 'none';
  const root = svg('svg', { class: 'grade-chip', 'data-grade': k, viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true', focusable: 'false' });
  if (k === 'none') {
    root.append(svg('circle', { cx: 8, cy: 8, r: 6.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }));
    return root;
  }
  const f = CHIP_FILL[k];
  if (f >= 1) root.append(svg('circle', { cx: 8, cy: 8, r: 6.5, fill: 'currentColor' }));
  else if (f > 0) {
    // 12시에서 시계 방향으로 f만큼 채운 부채꼴
    const a = 2 * Math.PI * f;
    const x = 8 + 6.5 * Math.sin(a);
    const y = 8 - 6.5 * Math.cos(a);
    root.append(svg('path', { d: `M8 8 L8 1.5 A6.5 6.5 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`, fill: 'currentColor' }));
  }
  root.append(svg('circle', { cx: 8, cy: 8, r: 6.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }));
  // 바깥 얇은 진한 테두리 — 밝은 등급 색(나쁨 주황)도 흰 바탕에서 모양이 보이게
  root.append(svg('circle', { cx: 8, cy: 8, r: 7.5, fill: 'none', class: 'chip-edge', 'stroke-width': 0.75 }));
  return root;
}

// 창문 그림 — 상태마다 모양이 다르다(열림: 양쪽 창이 밖으로 · 짧게: 오른쪽 창이 반쯤 · 닫힘: 걸쇠 · 확인: 물음표)
function windowArt(state) {
  const g = svg('svg', { class: 'window-art', viewBox: '0 0 120 96', width: 104, height: 83, 'aria-hidden': 'true', focusable: 'false' });
  const frame = svg('rect', { class: 'wa-frame', x: 14, y: 8, width: 92, height: 78, rx: 3 });
  const sill = svg('line', { class: 'wa-frame', x1: 8, y1: 90, x2: 112, y2: 90 });
  const pane = (x, w, cls = 'wa-pane') => svg('rect', { class: cls, x, y: 12, width: w, height: 70 });
  const air = (y) => svg('path', { class: 'wa-air', d: `M40 ${y} q10 -6 20 0 t20 0` });
  if (state === 'open') {
    g.append(frame,
      svg('polygon', { class: 'wa-pane', points: '18,12 4,20 4,74 18,82' }),
      svg('polygon', { class: 'wa-pane', points: '102,12 116,20 116,74 102,82' }),
      air(32), air(47), air(62), sill);
  } else if (state === 'short') {
    g.append(frame, pane(18, 42), pane(40, 42, 'wa-pane wa-slide'), air(47), sill);
  } else if (state === 'close') {
    g.append(frame, pane(18, 42), pane(60, 42), svg('rect', { class: 'wa-latch', x: 56, y: 42, width: 8, height: 10, rx: 1 }), sill);
  } else {
    g.append(frame, pane(18, 42, 'wa-pane wa-unknown'), pane(60, 42, 'wa-pane wa-unknown'),
      svg('circle', { class: 'wa-q-bg', cx: 60, cy: 47, r: 15 }),
      svg('text', { class: 'wa-q', x: 60, y: 54, 'text-anchor': 'middle' }), sill);
    g.querySelector('.wa-q').textContent = '?';
  }
  return g;
}

// 배지 키 → 문구. "stackWind+noStation"은 배지 2개(F-08 report: '+'로 나눔)
// W-2~W-4(badge = "stackWind")는 "굴뚝·바람 기준" + "측정소 확인"(badges.stationOk) 2개 (PRD 8.4.1 표)
// rules.json에 stationOk가 아직 없으면 그 배지만 빼고 그린다
function badgeNodes(badge, text) {
  const keys = String(badge).split('+');
  if (badge === 'stackWind' && text.badges.stationOk) keys.push('stationOk');
  return keys.map((k) => {
    const label = text.badges[k] ?? k;
    const cls = k === 'noStation' ? 'badge badge-warn' : k === 'measured' ? 'badge badge-measured' : 'badge';
    return el('span', { class: cls, text: label });
  });
}

let whyCounter = 0;

// UI-6 답 카드 위 띠 — ⌂ 위치 이름 · 오른쪽 "주변 10km · ○시 기준"(판정 기준 시각, 아래 footer와 같은 값). 시각이 없으면 오른쪽 없음
function adviceBand(vm, text) {
  const time = hourLabel(vm?.base_time);
  return el('div', { class: 'advice-band' },
    el('p', { class: 'advice-place' }, el('span', { 'aria-hidden': 'true', text: '⌂ ' }), vm?.home?.label ?? ''),
    time && vm?.radius_km != null ? el('span', { class: 'advice-time', text: fillTemplate(text.ui.head.radiusTime, { radius: vm.radius_km, time }) }) : null);
}

// UI-6 큰 글씨 — 주소 후보로 고르면 포커스를 받는다(tabindex -1, UI-5 R1 대신)
const headline = (s) => el('h2', { class: 'advice-headline', tabindex: '-1', text: s });

// UI-6 1.1 처음 상태·불러오는 중 — 같은 칸에 "확인" 그림 + 기다림 문구(view = panel.js emptyView 결과). 배지 없음
export function renderAdviceEmpty(root, view) {
  root.dataset.advice = 'check';
  root.dataset.rule = '';
  root.replaceChildren(el('div', { class: 'advice-band advice-band-empty' }),
    el('div', { class: 'advice-top' },
      el('div', { class: 'advice-art' }, windowArt('check')),
      el('div', { class: 'advice-main' }, headline(view.headline),
        view.reason ? el('div', { class: 'advice-sub' }, el('p', { text: view.reason })) : null)));
}

// UI-6 답 카드 오른쪽 요약 3칸(바람 · 동네 공기 · 공기 머무름) — panel.js summaryTiles·emptyView 결과를 그리기만.
// "동네 공기"는 측정값이라 흰 칸으로 따로 나누고 머리말로 밝힌다(AGENTS 3.4 D4 예외). 아이콘은 aria-hidden(뜻은 글자가 전달)
const SUMMARY_ICON = {
  wind: ['M3 8h10a3 3 0 1 0-3-3', 'M3 12h15a3 3 0 1 1-3 3', 'M3 16h7'],
  stay: ['M4 7h16', 'M6 12h12', 'M8 17h8'],
};
function summaryIcon(t) {
  if (t.key === 'air') {
    const chip = gradeChip(t.grade ?? 'none');
    chip.setAttribute('width', '18');
    chip.setAttribute('height', '18');
    return el('span', { class: 'summary-icon', 'data-grade': t.grade ?? 'none' }, chip);
  }
  const g = svg('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' });
  for (const d of SUMMARY_ICON[t.key] ?? []) g.append(svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }));
  return el('span', { class: 'summary-icon' }, g);
}
export function renderSummary(root, tiles) {
  if (!root) return;
  root.replaceChildren(...tiles.map((t) => el('li', { class: 'summary-tile', 'data-key': t.key, title: t.hint ?? null },
    el('div', { class: 'summary-head' }, summaryIcon(t), el('span', { class: 'summary-title', text: t.title })),
    el('strong', { class: 'summary-value', text: t.value ?? '—' }),
    t.lines.map((s) => el('span', { class: 'summary-line', text: s })))));
}

export function renderAdviceCard(root, vm, text) {
  const { advice } = vm;
  const state = adviceState(vm);
  // UI-1 상태는 data 속성으로만(생김새는 CSS). 문구·배지·순서는 PRD 9.2·.claude/rules/ui.md 그대로
  // UI-6: root는 답 카드 왼쪽(#advice-body) — 오른쪽 요약 3칸(#summary)은 renderSummary가 그린다
  root.dataset.advice = state;
  root.dataset.rule = advice.rule ?? '';
  root.replaceChildren();

  root.append(adviceBand(vm, text));
  // UI-1 창문 그림(aria-hidden, 뜻은 옆 큰 글씨가 전달) + ① 큰 글씨(행동) → ② 근거 배지(항상) → ③ 작은 글씨(이유)
  root.append(el('div', { class: 'advice-top' },
    el('div', { class: 'advice-art' }, windowArt(state)),
    el('div', { class: 'advice-main' },
      headline(advice.headline),
      el('div', { class: 'badges' }, badgeNodes(advice.badge, text)),
      el('div', { class: 'advice-sub' }, advice.sub.map((s) => el('p', { text: s }))))));

  // UI-5: 근처 측정소 공기 한 줄은 바로 아래 측정소 6타일 카드가 같은 값을 보여 주므로 지움(카드 3.2),
  // 대기정체 줄은 아래 대기정체 카드로 옮김(카드 3.4)

  // 경보 조회만 실패하고 측정소는 확인됨 → "경보 정보 확인 불가" (PRD 8.4.1 '확인됨' 정의)
  if (vm.alert?.unknown) root.append(el('p', { class: 'advice-note', text: text.alertUnknown }));

  // ④ 기준 시각 · 참고용 + W-0이면 [왜?]
  const foot = el('div', { class: 'advice-foot' },
    el('span', { text: fillTemplate(text.footer, { time: dayHourLabel(vm.base_time) }) }));
  root.append(foot);
  if (advice.rule === 'W-0') {
    const id = `why-${++whyCounter}`;
    const btn = el('button', { type: 'button', class: 'why-btn', 'aria-expanded': 'false', 'aria-controls': id, text: text.ui.cards.why });
    const body = el('p', { class: 'why-body', id, hidden: true, text: text.w0Why });
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
    });
    foot.append(btn);
    root.append(body);
  }

  // W-1인데 굴뚝·바람 판정이 낮음 → 두 정보를 나란히 (PRD 8.4.1 원칙, 9.2 W-1 와이어프레임)
  if (advice.rule === 'W-1' && vm.grade === '낮음') {
    root.append(el('div', { class: 'advice-judge' },
      el('p', { text: fillTemplate(text.ui.cards.w1Judge, { grade: vm.grade, total: vm.total }) }),
      el('p', { text: text.w1LowNote })));
  }

  // UI-8 3(사람 12/13): 위치 미확인 사업장 안내는 답 카드에서 뺐다 — "계산 과정 보기" 근거 표 아래에만(renderEvidence, PRD 8.3 (11)·Q-17)
}

// F-POLISH 대기정체 한 줄(DOM 없음 — 테스트용, PRD 10.4). 발표 시각은 pickStagnation() 결과 issuedAt('YYYYMMDDHH')의 시
// (앞 발표로 폴백했으면 그 시각이 보인다). UI-3: 0을 붙이지 않는다("6시" — hourLabel과 같은 표기, 바꿀 말 표).
// 시각이 없거나 형식이 다르면 틀에서 {hour}가 든 ' · ' 조각만 뺀다
// 틀 약속(사람 결정 12/7, 검토 C-1): text.stagnation.line을 ' · '로 나누면 {hour}는 한 조각에만 있고, 그 조각에 {level}은 없다.
// 틀을 바꾸면 STAG-LINE-4가 실패해 알려 준다
export function stagnationLineText(stag, t) {
  const m = /^\d{8}(\d{2})$/.exec(stag?.issuedAt ?? '');
  const tpl = m ? t.line : String(t.line).split(' · ').filter((part) => !part.includes('{hour}')).join(' · ');
  return fillTemplate(tpl, { level: stag?.level ?? '', hour: m ? String(Number(m[1])) : '' });
}

// ---------- 경보 배너 (F-12, PRD 8.4.1 "W-1과 별개로 안내 카드 위") ----------
// 발령 중이면 아이콘·문구를 함께 보인다(색만으로 구분하지 않음). 문구는 config/rules.json text.alert
// 배너 문구(DOM 없음 — 테스트용). 권역 이름이 지역 이름으로 시작하면("울산권역") 지역 이름을 빼서 겹치지 않게(사람 결정 12/6)
export function alertBannerText(a, t) {
  // 권역 이름(moveName)이 비면 지역 이름을 그 자리에 둔다 — "울산 에 …" 빈칸 대신 "울산에 …"(F-POLISH, 문구 키 그대로)
  const rawArea = a?.area ?? '';
  const area = rawArea || (a?.district ?? '');
  const district = rawArea && a?.district && !rawArea.startsWith(a.district) ? a.district : '';
  return {
    main: fillTemplate(t.banner, { district, area, name: a?.name ?? '' }).replace(/\s+/g, ' ').trim(),
    detail: fillTemplate(t.bannerDetail, { time: dayHourLabel(a?.issuedAt) }),
  };
}

// F-19b 모의 경보 표시(PRD 18.1 준비 규칙 "모의 데이터임을 화면에 표시") — 시연 파일이 simulated:true(불리언)로 표시한
// 발령 중 경보에만 text.alert.demoTag. 실제 alertState() 결과에는 simulated가 없어 붙지 않는다
export function alertDemoTag(a, t) {
  return a?.active && a.simulated === true && t?.demoTag ? t.demoTag : null;
}

export function renderAlertBanner(root, vm, text) {
  if (!root) return;
  const a = vm.alert;
  const t = text.alert;
  if (!a?.active || !t) {
    root.hidden = true;
    root.replaceChildren();
    return;
  }
  const { main, detail } = alertBannerText(a, t);
  const tag = alertDemoTag(a, t);
  root.hidden = false;
  root.replaceChildren(
    el('p', { class: 'alert-banner-main' },
      el('span', { class: 'alert-glyph', 'aria-hidden': 'true', text: '⚠' }),
      el('strong', { text: main }),
      tag ? el('span', { class: 'badge badge-demo', text: tag }) : null),
    el('p', { class: 'alert-banner-detail', text: detail }));
}

// ---------- 측정소 카드 (F-11 — "측정된 값", 판정 카드와 분리) ----------


// UI-5 6타일 카드(오른쪽 열 아래) — 머리: 제목 + 측정소 이름·거리 + "측정값 · ○시" 칩(측정값임을 밝힘, 추정과 분리)
// 타일: 항목 이름 → 큰 등급 칩 → 등급 글자(--ink). 아래: 등급 범례 한 줄 · 측정 시각·출처 · 측정망 안내(F-01)
// UI-6 측정소 6칸 — 46px 원(등급 옅은 바탕) 안 24px 등급 칩 → 등급 글자 → 항목 이름
function tileList(tiles) {
  return el('ul', { class: 'tiles' }, tiles.map((x) => {
    const chip = gradeChip(x.grade);
    chip.setAttribute('width', '24');
    chip.setAttribute('height', '24');
    return el('li', { class: 'tile', 'data-grade': x.grade },
      el('span', { class: 'tile-ring', 'data-grade': x.grade }, chip),
      el('strong', { class: 'tile-level', text: x.level }), el('span', { class: 'tile-name', text: x.name }));
  }));
}

// UI-6 카드 머리 하나(지도·측정소·사업장 공통) — 제목 왼쪽 + 오른쪽 작은 칩·버튼(있으면)
export function cardHead(title, right = null) {
  return el('div', { class: 'card-head' }, el('h2', { class: 'card-title', text: title }), right);
}

// UI-6 1.1 처음 상태·불러오는 중 — 6칸 모두 none 칩 + 항목 이름(칸 높이 그대로). view = panel.js emptyView 결과
export function renderStationEmpty(root, view, text) {
  root.replaceChildren(cardHead(text.ui.tiles.title), el('p', { class: 'tile-place', text: ' ' }), tileList(view.tiles));
}

export function renderStationCard(root, vm, text) {
  const st = vm.station;
  const u = text.ui.cards;
  const t = text.ui.tiles;
  root.replaceChildren();
  const place = st?.name ? (st.km != null ? fillTemplate(t.place, { name: st.name, km: Math.round(st.km * 10) / 10 }) : fillTemplate(t.placeBare, { name: st.name })) : null;
  const time = hourLabel(st?.time);
  root.append(cardHead(t.title, time ? el('span', { class: 'chip-measured', text: fillTemplate(t.chip, { time }) }) : null));
  if (place) root.append(el('p', { class: 'tile-place', text: place }));

  // '확인 불가' 기준은 안내 카드와 같은 stationConfirmed (PRD 8.4.1 '확인됨' 정의 — 응답 + PM10·PM2.5 등급)
  const { tiles, notice } = stationTiles(st, text);
  if (notice) root.append(el('p', { class: 'tile-notice' }, el('span', { class: 'badge badge-warn', text: notice })));
  if (tiles.length) {
    root.append(tileList(tiles));
    const foot = el('div', { class: 'tile-foot' });
    // 등급 범례 — 칩(색 + 채움 모양) + 에어코리아 등급 이름
    foot.append(el('ul', { class: 'grade-legend', 'aria-label': text.ui.why.gradeLegend },
      GRADE_RANK.map((g) => el('li', {}, gradeChip(gradeKey(g)), ` ${g}`))));
    // UI-5 R4: 응답이 없으면 위 배지(badges.noStation) 하나로 알린다 — 같은 뜻의 stationFailed 문장은 붙이지 않음(카드 3.3)
    // UI-3 측정 시각은 "… 측정"(공장 상세 패널과 같게), 저장 데이터는 "저장 자료"(바꿀 말 표)
    if (st?.ok && st.time) {
      const kind = isStored(vm) ? u.kindStored : u.kindLive;
      foot.append(el('p', { class: 'muted', text: fillTemplate(u.stationTime, { time: dayHourLabel(st.time), kind }) }));
    }
    // F-01 도로변대기·항만 측정소 안내(PRD 10.6) — 문구 키가 없으면 생략
    const mang = st?.roadside ? text.stationMangNote?.[st.mang] : null;
    if (mang) foot.append(el('p', { class: 'advice-note', text: mang }));
    if (foot.children.length) root.append(foot);
  }
}

// ---------- 계산식·등급 구간 (F-UI2, PRD 9장 "계산식 펼치기", 8.3 (8)(9), 8.4) ----------
// judge()가 돌려준 max_s·bonus·total·grade·reasonKey를 문장으로만 바꾼다. 점수를 더하거나 빼서 새 값을 만들지 않는다.
// total ≠ max_s + 가산이면 어긋남을 숨기지 않도록 문장을 만들지 않고 콘솔에 경고한다(null).
// 문구는 text.formula(config/rules.json), 등급 경계는 bounds(GRADE_DEFAULTS)에서 받는다.
// 반환: { line, band } — band는 합계 경로(default·calm)에만, 규칙 이름 경로(calmStagnant·noFacility)는 null
export function formulaText(vm, text, bounds) {
  const t = text?.formula;
  const b = vm?.bonus;
  if (!t || typeof vm?.max_s !== 'number' || !b || typeof b.stagnation !== 'number' || typeof b.station !== 'number') {
    console.warn('계산식: 판정 결과에 max_s·bonus가 없어 계산식을 표시하지 않음');
    return null;
  }
  // 확인만 한다 — 이 합은 화면에 쓰지 않고, 화면에는 받은 total을 쓴다
  if (vm.max_s + b.stagnation + b.station !== vm.total) {
    console.warn(`계산식: total(${vm.total}) ≠ max_s(${vm.max_s}) + 가산(${b.stagnation}·${b.station}) — 표시하지 않음`);
    return null;
  }
  const level = vm.stagnation?.level ?? vm.stagnation_text ?? '';
  const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\(\s/g, '(').trim();
  let line;
  let band = null;
  if (vm.reasonKey === 'noFacility') {
    line = fillTemplate(t.noFacility, { grade: vm.grade });
  } else if (vm.reasonKey === 'calmStagnant') {
    line = tidy(fillTemplate(t.calmStagnant, { level, grade: vm.grade }));
  } else {
    const calm = vm.reasonKey === 'calm';
    const terms = [fillTemplate(calm ? t.calmMaxS : t.maxS, { maxS: vm.max_s })];
    // 정온이면 가산만 있으므로 대기정체 항을 0이어도 보인다(확인 불가면 뺌). 그 밖에는 가산이 있을 때만
    if (b.stagnation > 0 || (calm && level)) terms.push(tidy(fillTemplate(t.stagnation, { level, bonus: b.stagnation })));
    if (b.station > 0) {
      const items = (b.stationItems ?? []).map((k) => tidy(fillTemplate(t.stationItem, {
        item: text.itemNames?.[k] ?? k, level: vm.station?.grades?.[k] ?? '',
      }))).join('·');
      terms.push(tidy(fillTemplate(t.station, { items, bonus: b.station })));
    }
    line = fillTemplate(t.sum, { terms: terms.join(' + '), total: vm.total, grade: vm.grade });
    band = bandText(t, bounds);
  }
  // W-1·W-0이면 창문 안내 규칙을 잇는다(PRD 9장 예시). 판정 등급·점수는 그대로
  const rule = vm.advice?.rule;
  if (rule === 'W-1' && t['W-1']) {
    // 적을 근거가 없으면(경보 이름 없음 등) 앞의 "· "까지 빼고 규칙만 잇는다
    const w1 = fillTemplate(t['W-1'], { reasons: w1Reasons(vm, text, tidy), headline: vm.advice.headline });
    line += ` ${w1.replace(/^·\s+→/, '→')}`;
  } else if (rule === 'W-0' && t['W-0']) {
    line += ` ${fillTemplate(t['W-0'], { headline: vm.advice.headline })}`;
  }
  return { line, band };
}

// W-1 이음의 근거(PRD 9장 "측정소 PM2.5 나쁨 → W-1") — W-1인지는 decideWindowAdvice가 정했고(advice.rule),
// 여기서는 측정소 카드에 보이는 '나쁨' 이상 항목과 발령 중 경보 이름을 그대로 적기만 한다(사람 결정 12/6, reviewer 4)
function w1Reasons(vm, text, tidy) {
  const t = text.formula;
  const parts = [];
  const items = ITEM_ORDER.filter((k) => BAD_GRADES.includes(vm.station?.grades?.[k]))
    .map((k) => tidy(fillTemplate(t.stationItem, { item: text.itemNames?.[k] ?? k, level: vm.station.grades[k] })));
  if (items.length && t['W-1item']) parts.push(fillTemplate(t['W-1item'], { items: items.join('·') }));
  if (vm.alert?.active && vm.alert.name && t['W-1alert']) parts.push(fillTemplate(t['W-1alert'], { alertName: vm.alert.name }));
  return parts.join(' · ');
}

// 등급 구간 줄 — 경계 숫자는 bounds(GRADE_DEFAULTS)에서. 점수는 정수라 "보통 mid~high−1 · 낮음 mid−1 이하"
function bandText(t, bounds) {
  if (!t.band || !bounds) return null;
  return fillTemplate(t.band, { high: bounds.high, mid: bounds.mid, midMax: bounds.high - 1, lowMax: bounds.mid - 1 });
}

// ---------- 근거 표 ↔ 지도 연결 (F-UI2 2단계) ----------
// 누른 사업장 id 하나만 기억한다. focusMap(id|null)은 지도(map.js focusFacility), markRows(id|null, { scroll })는 표 줄 강조.
// 지도 쪽이 실패해도(카카오맵 없음 등) 표 동작은 계속한다
// refocusLabel(id)(선택): 지도 이름표로 해제했을 때 다시 그린 그 이름표에 키보드 포커스(R-3 A, 사람 결정 12/6)
export function createFacilityLink({ focusMap, markRows, refocusLabel }) {
  let current = null;
  // scroll은 늘 false(UI-2 S4 A — 표로 스크롤하지 않음). reveal: 지도에서 고르면 강조할 표 줄이 접힌 곳(<details>) 안이면 연다(UI-3)
  const apply = (reveal) => {
    try { focusMap(current); } catch (e) { console.warn('지도 강조 실패:', e?.message); }
    markRows(current, { scroll: false, reveal });
    return current;
  };
  return {
    get current() { return current; },
    // 표 버튼: 같은 사업장을 다시 누르면 해제, 다른 사업장이면 옮김
    toggle(id) { current = current === id ? null : id; return apply(false); },
    // 지도 이름표: 그 사업장으로 옮기고 표의 그 줄은 강조만(스크롤·표 포커스 안 함 — 패널 제목으로 포커스, UI-2 S4 A 사람 결정 12/7).
    // 같은 사업장을 다시 누르면 해제(R-2 A, 사람 결정 12/6 — 표 버튼과 같은 동작)
    fromMap(id) {
      current = current === id ? null : id;
      apply(true);
      // 해제하면 이름표가 다시 그려져 방금 누른 버튼이 사라진다 → 새로 그린 그 사업장 이름표로 포커스(묶음이면 묶음 버튼)
      if (current == null && refocusLabel) {
        try { refocusLabel(id); } catch (e) { console.warn('이름표 포커스 실패:', e?.message); }
      }
      return current;
    },
    // 새 결과를 그릴 때 — 이전 강조를 버린다(지도·표는 새로 그려지므로 호출하지 않음)
    reset() { current = null; },
  };
}

// 사업장 이름 버튼(표 두 곳 공통) — 누르면 main.js가 document에서 받아 link.toggle(id)
export function facilityButton(f) {
  return el('button', { type: 'button', class: 'fac-link', 'data-fac-id': f.id, 'aria-pressed': 'false', text: f.label });
}

// 표 줄 강조 — 버튼 aria-pressed + 줄 class(굵기·테두리).
// reveal이면 강조한 줄(근거 표에 있으면 그 줄, 없으면 지도 표 줄)을 감싼 접힌 <details>를 모두 연다 — 스크롤·포커스는 옮기지 않는다
// (UI-3 "접힌 곳 자동 열기", UI-2 S4 A 스크롤 안 함). 예전 scroll 분기(스크롤·표 버튼 포커스)는 부르는 곳이 없어 지웠다(UI-2 재확인 참고)
export function markFacilityRows(id, { reveal = false } = {}) {
  for (const btn of document.querySelectorAll('button.fac-link[data-fac-id]')) {
    const on = id != null && btn.dataset.facId === id;
    btn.setAttribute('aria-pressed', String(on));
    btn.closest('tr')?.classList.toggle('row-focused', on);
  }
  if (!reveal || id == null) return;
  const rows = [...document.querySelectorAll('tr.row-focused')];
  const target = rows.find((r) => r.closest('#evidence')) ?? rows[0];
  for (let d = target?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  // UI-6 펼치기 버튼 3개 — 강조한 줄이 숨긴 펼침(.fold-panel) 안이면 그 펼침("계산 과정 보기")을 연다
  const panel = target?.closest('.fold-panel');
  if (panel?.hidden) openFold(panel.id);
}

// UI-3 접힌 곳(닫힌 <details>, UI-6 숨긴 펼침) 안에 있는 요소인지 — 포커스를 돌려줄 수 없는 곳(UI-2 재확인 참고)
export const isFolded = (node) => !!node?.closest?.('details:not([open]), .fold-panel[hidden]');

// ---------- 판정 근거 표 (F-09, PRD 8.5) ----------

// 허용각 머리글 — 판정에 쓴 φ와 분해 값을 그대로 보여 준다(다시 계산하지 않음, 표시용 반올림만)
function phiHeader(wind, text) {
  if (wind.calm) return text.calmNote;
  const u = text.ui.cards;
  const r = (v) => Math.round(v * 10) / 10;
  if (wind.phi_source !== 'stability' || wind.phi_plume == null || wind.phi_wind == null) {
    return fillTemplate(u.phiLegacy, { phi: r(wind.phi) });
  }
  const cls = wind.cls ? `(${wind.cls})` : '';
  return fillTemplate(u.phiStability, { phi: r(wind.phi), plume: r(wind.phi_plume), cls, wind: r(wind.phi_wind) });
}

// 점수 내역의 관문 점수 → 이름 (scoreFacility가 돌려준 값을 이름으로 바꿀 뿐, 관문을 다시 판단하지 않음)
// PRD 8.3 (7) ① 점수 상수는 rules.js에서, 이름 문구는 text.ui.cards
const alignName = (align, u) => ({ [ALIGN_MATCH]: u.alignMatch, [ALIGN_ADJACENT]: u.alignAdjacent })[align] ?? '';

// 정온이면 방향 판정을 하지 않으므로 Δ 칸은 "—" (PRD 8.4 정온 우선 — 점수 내역은 judge 결과 그대로)
function deltaCell(s, calm, u) {
  if (calm) return '—';
  if (s.excluded) return u.deltaExcluded;
  const name = alignName(s.align, u);
  if (s.inside) return fillTemplate(u.deltaInside, { name });
  return s.delta_deg == null ? name : fillTemplate(u.deltaDeg, { deg: s.delta_deg, name });
}

// bounds: 등급 경계(GRADE_DEFAULTS) — 구간 줄 표시용(F-UI2)
export function renderEvidence(root, vm, text, bounds = GRADE_DEFAULTS) {
  const u = text.ui.cards;
  root.replaceChildren();
  root.append(el('h2', { class: 'card-title', text: u.evidenceTitle }));
  root.append(el('p', { class: 'phi-header', text: phiHeader(vm.wind, text) }));
  // F-UI2 계산식 + 등급 구간(PRD 9장). 만들 수 없으면(어긋남·옛 데이터) 예전 한 줄로
  const fx = formulaText(vm, text, bounds);
  if (fx) {
    root.append(el('p', { class: 'formula-line', text: fillTemplate(u.formulaRadius, { line: fx.line, km: vm.radius_km }) }));
    if (fx.band) root.append(el('p', { class: 'muted formula-band', text: fx.band }));
  } else {
    root.append(el('p', { class: 'muted', text: fillTemplate(u.formulaFallback, { total: vm.total, grade: vm.grade, km: vm.radius_km }) }));
  }
  if (vm.advice.rule === 'W-1') root.append(el('p', { class: 'advice-note', text: text.w1TableNote }));

  const top = vm.facilities.filter((f) => f.top);
  const phiCol = vm.wind.calm ? u.phiColCalm : fillTemplate(u.phiCol, { phi: Math.round(vm.wind.phi * 10) / 10 });
  const c = u.cols;
  const head = el('tr', {}, [c.name, c.precision, c.distance, phiCol, c.pct, c.parts, c.total]
    .map((h) => el('th', { scope: 'col', text: h })));
  const rows = top.map((f) => {
    const s = f.score;
    const lv = levelStyle(f.level_pct);
    return el('tr', { class: s.excluded ? 'row-excluded' : null },
      el('th', { scope: 'row' }, f.id ? facilityButton(f) : f.label),
      el('td', { text: precisionLabel(f) }),
      el('td', { text: `${s.distance_km}km` }),
      el('td', { text: deltaCell(s, vm.wind.calm, u) }),
      el('td', {},
        el('span', { class: `lv lv-${lv.key}`, 'aria-hidden': 'true', text: lv.glyph }),
        ` ${f.level_pct == null ? u.noData : `${f.level_pct}%`}`),
      el('td', { text: s.excluded ? '—' : `${s.align}+${s.dist}+${s.level}` }),
      el('td', { text: String(s.total) }));
  });
  const table = el('table', { class: 'evidence-table' },
    el('caption', { class: 'sr-only', text: u.evidenceCaption }),
    el('thead', {}, head),
    el('tbody', {}, rows.length ? rows : el('tr', {}, el('td', { colspan: '7', text: fillTemplate(text.reasons.noFacility, { radius: vm.radius_km }) }))));
  root.append(el('div', { class: 'table-wrap' }, table));
  root.append(el('p', { class: 'muted', text: u.partsNote }));
  if (vm.unlocated > 0) root.append(el('p', { class: 'muted', text: fillTemplate(text.unlocatedNote, { n: vm.unlocated }) }));
}

// ---------- AI 해설 카드 (F-15·F-16, PRD 11장) ----------
// state: { status: 'idle' } | { status: 'loading' } | { status: 'retry', onRequest } | { status: 'done', result: { source: 'ai'|'template', reason, output } }
// UI-8 4: 대기(idle)는 빈 칸 — 펼치기를 열면 main.js가 바로 부른다(버튼 두 번 누르지 않게). 만드는 중엔 문구만, 실패 뒤에만 "다시 시도" 버튼
// 해설 내용은 받은 그대로 textContent로만 넣는다. 등급·창문 안내는 위 카드가 정본이고 이 카드는 설명만 한다
const EXPLAIN_NOTE = { quota: 'quota', noKey: 'no_key' }; // 사유 코드 → text.explain 문구 키(다른 사유는 콘솔에만)

export function renderExplainCard(root, state, text) {
  const t = text.explain ?? {};
  root.className = 'card explain-card';
  root.setAttribute('aria-live', 'polite');
  root.replaceChildren();
  if (state.status === 'idle') return;
  if (state.status === 'loading') { root.append(el('p', { class: 'muted', text: t.loading })); return; }
  if (state.status === 'retry') {
    const btn = el('button', { type: 'button', class: 'explain-btn', text: t.retry });
    if (state.onRequest) btn.addEventListener('click', () => { btn.disabled = true; state.onRequest(); });
    root.append(btn);
    return;
  }
  const { source, reason, output } = state.result;
  const ai = source === 'ai';
  root.append(el('div', { class: 'badges' }, el('span', { class: ai ? 'badge badge-ai' : 'badge badge-muted', text: ai ? t.source_ai : t.source_template })));
  const noteKey = ai ? null : EXPLAIN_NOTE[reason];
  if (noteKey && t[noteKey]) root.append(el('p', { class: 'advice-note', text: t[noteKey] }));
  root.append(el('p', { class: 'explain-summary', text: output.summary }));
  if (output.measured_vs_estimated) root.append(el('p', { class: 'explain-measured', text: output.measured_vs_estimated }));
  root.append(el('ul', { class: 'explain-checks' }, output.things_to_check.map((s) => el('li', { text: s }))));
  root.append(el('p', { class: 'muted explain-disclaimer', text: t.disclaimer }));
}
