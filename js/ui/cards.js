// js/ui/cards.js — 창문 안내 카드(F-08 3단계)·측정소 카드(F-11)·판정 근거 표(F-09) (PRD 8.4·8.4.1·8.5·9.2)
// 판정 결과를 받아 그리기만 한다. 점수·등급·φ·창문 안내 조건을 다시 계산하지 않는다.
// 안내 문구·배지·footer·[왜?]는 config/rules.json의 text에서 받는다.
import { levelScore, ALIGN_MATCH, ALIGN_ADJACENT } from '../core/rules.js';
import { stationConfirmed } from '../core/grade.js';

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
const STANDARD_PCT = 100; // PRD 9.4 배출허용기준 자체(기준 대비 100%) — 가정 아님
export const LEVEL_ORDER = ['none', 'low', 'mid', 'near', 'over'].map((k) => LEVEL_STYLES[k]);

export function levelStyle(pct) {
  if (pct == null) return LEVEL_STYLES.none;
  if (pct >= STANDARD_PCT) return LEVEL_STYLES.over;
  return [LEVEL_STYLES.low, LEVEL_STYLES.mid, LEVEL_STYLES.near][levelScore(pct)];
}

// PRD 8.5 위치 정확도 — A이고 r ≤ 0.2km면 "정확", A·B는 "대략 ±r km", C·D는 "구역", 집이 도형 안이면 "구역 안"
const EXACT_MAX_KM = 0.2; // PRD 8.5 "정확"(A, r ≤ 0.2km)
const ORIGIN_LABEL = { manual: '직접 작성', vworld: '지적도 기준' }; // .claude/rules/ui.md 구역 출처 표시

export function precisionLabel(f) {
  if (f.score?.inside) return '구역 안';
  const circle = f.shapes?.find((s) => s.type === 'circle');
  if ((f.precision === 'A' || f.precision === 'B') && circle) {
    if (f.precision === 'A' && circle.r_km <= EXACT_MAX_KM) return '정확';
    return `대략 ±${circle.r_km}km`;
  }
  const origin = f.shapes?.map((s) => ORIGIN_LABEL[s.origin]).find(Boolean);
  return origin ? `구역(${origin})` : '구역';
}

// ---------- 저장 데이터 배지 (PRD 13장 데이터 신선도) ----------

export function renderSourceBadge(root, vm) {
  root.replaceChildren();
  if (vm.source === 'fallback') {
    root.append(el('span', { class: 'badge badge-muted', text: `저장된 데이터(${hourLabel(vm.base_time)} 기준)` }));
  }
}

// ---------- 창문 안내 카드 (F-08, PRD 8.4·8.4.1·9.2) ----------

// 큰 글씨 앞 아이콘 — 색만으로 구분하지 않도록 모양도 바꾼다(○ 열기 / △ 짧게 / ✕ 닫기)
const TONE = {
  open:  { cls: 'tone-open',  glyph: '○' },
  short: { cls: 'tone-short', glyph: '△' },
  close: { cls: 'tone-close', glyph: '✕' },
};
// rule·grade로 아이콘만 고른다(문구는 decideWindowAdvice 결과 그대로)
function adviceTone(advice, grade) {
  if (advice.rule === 'W-1') return TONE.close;
  return { '높음': TONE.close, '보통': TONE.short, '낮음': TONE.open }[grade] ?? TONE.short;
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

export function renderAdviceCard(root, vm, text) {
  const { advice } = vm;
  const tone = adviceTone(advice, vm.grade);
  root.className = `card advice-card ${tone.cls}`;
  root.replaceChildren();

  // ① 큰 글씨(행동)
  root.append(el('h2', { class: 'advice-headline' },
    el('span', { class: 'advice-glyph', 'aria-hidden': 'true', text: tone.glyph }),
    el('span', { text: advice.headline })));

  // ② 근거 배지 (항상)
  root.append(el('div', { class: 'badges' }, badgeNodes(advice.badge, text)));

  // ③ 작은 글씨(이유)
  root.append(el('div', { class: 'advice-sub' }, advice.sub.map((s) => el('p', { text: s }))));

  // 경보 조회만 실패하고 측정소는 확인됨 → "경보 정보 확인 불가" (PRD 8.4.1 '확인됨' 정의)
  if (vm.alert?.unknown) root.append(el('p', { class: 'advice-note', text: text.alertUnknown }));

  // F-13 대기정체 한 줄(PRD 9장 S3 그림 "대기정체: 보통") — 예보값이라 판정(추정) 카드에 둔다. 없으면 "확인 불가"(PRD 10.4)
  // 가상 시나리오처럼 stagnation 필드 자체가 없는 뷰는 그리지 않는다
  if ('stagnation' in vm && text.stagnation) {
    root.append(vm.stagnation
      ? el('p', { class: 'stag-line', text: fillTemplate(text.stagnation.line, { level: vm.stagnation.level }) })
      : el('p', { class: 'advice-note', text: text.stagnation.unknown }));
  }

  // ④ 기준 시각 · 참고용 + W-0이면 [왜?]
  const foot = el('div', { class: 'advice-foot' },
    el('span', { text: fillTemplate(text.footer, { time: dayHourLabel(vm.base_time) }) }));
  root.append(foot);
  if (advice.rule === 'W-0') {
    const id = `why-${++whyCounter}`;
    const btn = el('button', { type: 'button', class: 'why-btn', 'aria-expanded': 'false', 'aria-controls': id, text: '왜?' });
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
      el('p', { text: `굴뚝·바람 판정: ${vm.grade} (점수 ${vm.total})` }),
      el('p', { text: text.w1LowNote })));
  }

  // 위치 미확인 사업장 안내 (PRD 6장 예외 흐름, 8.3 (11))
  if (vm.unlocated > 0) {
    root.append(el('p', { class: 'advice-note', text: fillTemplate(text.unlocatedNote, { n: vm.unlocated }) }));
  }
}

// ---------- 경보 배너 (F-12, PRD 8.4.1 "W-1과 별개로 안내 카드 위") ----------
// 발령 중이면 아이콘·문구를 함께 보인다(색만으로 구분하지 않음). 문구는 config/rules.json text.alert
// 배너 문구(DOM 없음 — 테스트용). 권역 이름이 지역 이름으로 시작하면("울산권역") 지역 이름을 빼서 겹치지 않게(사람 결정 12/6)
export function alertBannerText(a, t) {
  const area = a?.area ?? '';
  const district = a?.district && !area.startsWith(a.district) ? a.district : '';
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

const GRADE_CLASS = { '좋음': 'g-good', '보통': 'g-normal', '나쁨': 'g-bad', '매우나쁨': 'g-verybad' };
const ITEM_ORDER = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

export function renderStationCard(root, vm, text) {
  const st = vm.station;
  root.className = 'card station-card';
  root.replaceChildren(el('h2', { class: 'card-title', text: st?.name ? `측정된 값 (${st.name} 측정소)` : '측정된 값' }));

  // '확인 불가' 기준은 안내 카드와 같은 stationConfirmed (PRD 8.4.1 '확인됨' 정의 — 응답 + PM10·PM2.5 등급)
  if (!stationConfirmed(st)) {
    root.append(el('div', { class: 'badges' }, el('span', { class: 'badge badge-warn', text: text.badges.noStation })));
  }
  if (!st?.ok) {
    root.append(el('p', { class: 'muted', text: '측정소 값을 불러오지 못했어요.' }));
    return;
  }
  const list = el('dl', { class: 'grades' });
  for (const k of ITEM_ORDER) {
    const g = st.grades?.[k];
    list.append(el('div', { class: 'grade-item' },
      el('dt', { text: text.itemNames[k] ?? k }),
      el('dd', { class: g ? GRADE_CLASS[g] ?? '' : 'g-none', text: g ?? '—' })));
  }
  root.append(list);
  if (st.time) {
    const kind = isStored(vm) ? '저장된 응답' : '실시간';
    root.append(el('p', { class: 'muted', text: `${dayHourLabel(st.time)} 기준 · 에어코리아 ${kind}(확정 전 자료)` }));
  }
}

// ---------- 판정 근거 표 (F-09, PRD 8.5) ----------

// 허용각 머리글 — 판정에 쓴 φ와 분해 값을 그대로 보여 준다(다시 계산하지 않음, 표시용 반올림만)
function phiHeader(wind, text) {
  if (wind.calm) return text.calmNote;
  const r = (v) => Math.round(v * 10) / 10;
  if (wind.phi_source !== 'stability' || wind.phi_plume == null || wind.phi_wind == null) {
    return `허용각 ±${r(wind.phi)}°(기본값 · 안정도 미반영)`;
  }
  const cls = wind.cls ? `(${wind.cls})` : '';
  return `허용각 ±${r(wind.phi)}° = 연기 퍼짐 ${r(wind.phi_plume)}°${cls} ⊕ 풍향 불확실성 ${r(wind.phi_wind)}°(가정)`;
}

// 점수 내역의 관문 점수 → 이름 (scoreFacility가 돌려준 값을 이름으로 바꿀 뿐, 관문을 다시 판단하지 않음)
const ALIGN_NAME = { [ALIGN_MATCH]: '일치', [ALIGN_ADJACENT]: '인접' }; // PRD 8.3 (7) ① 점수 상수는 rules.js에서

// 정온이면 방향 판정을 하지 않으므로 Δ 칸은 "—" (PRD 8.4 정온 우선 — 점수 내역은 judge 결과 그대로)
function deltaCell(s, calm) {
  if (calm) return '—';
  if (s.excluded) return '제외(바람 방향 아님)';
  const name = ALIGN_NAME[s.align] ?? '';
  if (s.inside) return `구역 안 (${name})`;
  return s.delta_deg == null ? name : `${s.delta_deg}° (${name})`;
}

export function renderEvidence(root, vm, text) {
  root.replaceChildren();
  root.append(el('h2', { class: 'card-title', text: '판정 근거 (바람으로 추정 · 상위 3곳)' }));
  root.append(el('p', { class: 'phi-header', text: phiHeader(vm.wind, text) }));
  root.append(el('p', { class: 'muted', text: `종합 점수 ${vm.total} → 판정 ${vm.grade} · 반경 ${vm.radius_km}km` }));
  if (vm.advice.rule === 'W-1') root.append(el('p', { class: 'advice-note', text: text.w1TableNote }));

  const top = vm.facilities.filter((f) => f.top);
  const phiCol = vm.wind.calm ? 'Δ' : `Δ (허용각 ±${Math.round(vm.wind.phi * 10) / 10}°)`;
  const head = el('tr', {}, ['사업장', '위치 정확도', '거리', phiCol, '기준 대비 %', '점수 내역', '합계']
    .map((h) => el('th', { scope: 'col', text: h })));
  const rows = top.map((f) => {
    const s = f.score;
    const lv = levelStyle(f.level_pct);
    return el('tr', { class: s.excluded ? 'row-excluded' : null },
      el('th', { scope: 'row', text: f.label }),
      el('td', { text: precisionLabel(f) }),
      el('td', { text: `${s.distance_km}km` }),
      el('td', { text: deltaCell(s, vm.wind.calm) }),
      el('td', {},
        el('span', { class: `lv lv-${lv.key}`, 'aria-hidden': 'true', text: lv.glyph }),
        ` ${f.level_pct == null ? '자료 없음' : `${f.level_pct}%`}`),
      el('td', { text: s.excluded ? '—' : `${s.align}+${s.dist}+${s.level}` }),
      el('td', { text: String(s.total) }));
  });
  const table = el('table', { class: 'evidence-table' },
    el('caption', { class: 'sr-only', text: '판정 근거 표: 점수 상위 3곳 사업장' }),
    el('thead', {}, head),
    el('tbody', {}, rows.length ? rows : el('tr', {}, el('td', { colspan: '7', text: fillTemplate(text.reasons.noFacility, { radius: vm.radius_km }) }))));
  root.append(el('div', { class: 'table-wrap' }, table));
  root.append(el('p', { class: 'muted', text: '점수 내역 = 풍향 + 거리 + 배출 수준 · 거리·Δ는 점수가 가장 높게 나온 대표점 기준' }));
  if (vm.unlocated > 0) root.append(el('p', { class: 'muted', text: fillTemplate(text.unlocatedNote, { n: vm.unlocated }) }));
}

// ---------- AI 해설 카드 (F-15·F-16, PRD 11장) ----------
// state: { status: 'idle', onRequest } | { status: 'loading' } | { status: 'done', result: { source: 'ai'|'template', reason, output } }
// 해설 내용은 받은 그대로 textContent로만 넣는다. 등급·창문 안내는 위 카드가 정본이고 이 카드는 설명만 한다
const EXPLAIN_NOTE = { quota: 'quota', noKey: 'no_key' }; // 사유 코드 → text.explain 문구 키(다른 사유는 콘솔에만)

export function renderExplainCard(root, state, text) {
  const t = text.explain ?? {};
  root.className = 'card explain-card';
  root.setAttribute('aria-live', 'polite');
  root.replaceChildren();
  if (state.status === 'idle' || state.status === 'loading') {
    const btn = el('button', { type: 'button', class: 'explain-btn', disabled: state.status === 'loading', text: t.button });
    if (state.onRequest) btn.addEventListener('click', () => { btn.disabled = true; state.onRequest(); });
    root.append(btn);
    if (state.status === 'loading') root.append(el('p', { class: 'muted', text: t.loading }));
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
