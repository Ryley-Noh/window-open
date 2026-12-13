// js/core/explain.js — AI 해설 입력 만들기·검증·실명 되돌리기·기본 해설(템플릿) (F-15·F-16, PRD 11장)
// 순수 함수만. 문구·금칙어·템플릿은 인자(cfg)로 받는다(config/rules.json explain·data/explain_templates.json).
// LLM은 설명만 한다(PRD 11.1): 등급·점수·창문 안내는 판정 결과(view)를 그대로 옮기고, 출력이 어긋나면 버리고 템플릿을 쓴다.
import { stationConfirmed } from './grade.js';

const LABEL_PREFIX = '사업장 '; // PRD 11.2 익명 라벨 "사업장 A" (Q-6)
const LABEL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const EXCLUDED_REASON = '바람 방향 아님'; // PRD 11.2 excluded_reason 예시 문구
const GRADE_KEYS = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co']; // decideWindowAdvice가 보는 순서(측정소 grades)
const BAD = new Set(['나쁨', '매우나쁨']); // PRD 8.4.1 '나쁨' 이상 (grade.js와 같은 뜻 — 템플릿 문장 고르기에만 씀)
const OPEN_FREE_RULE = 'W-4'; // PRD 11.4 + 검토 S2(12/5 사람 결정): W-4("창문 열어도 좋아요")만 창문을 여는 표현 허용
const DIRS = 16; // 16방위

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round1 = (v) => (isNum(v) ? Math.round(v * 10) / 10 : null);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 바람이 불어오는 방위 이름 (dirNames = 16방위 이름, config/rules.json text.validation.dirNames)
function dirText(deg, dirNames) {
  if (!isNum(deg) || !Array.isArray(dirNames) || dirNames.length !== DIRS) return null;
  const i = Math.round((((deg % 360) + 360) % 360) / (360 / DIRS)) % DIRS;
  return dirNames[i];
}

// PRD 11.2 입력 JSON — 판정 결과(view, main.js 뷰 모델 + advice)를 옮긴다. 사업장은 label만, 주소는 동 단위(area)만
// opts: { area: 동 단위 주소, dirNames: 16방위, limits: [], limitW1: W-1일 때 맨 앞 한계, precisionLabel: (f) → 위치 정확도 문자열 }
// 반환: { input, nameMap } — nameMap은 label → 실명(메모리에만, 검사 통과 뒤 restoreNames가 쓴다)
export function buildExplainInput(view, { area, dirNames, limits = [], limitW1 = null, precisionLabel = null } = {}) {
  const w = view.wind ?? {};
  const calm = !!w.calm;
  const v06 = w.phi_source === 'stability';
  const advice = view.advice ?? {};
  const st = view.station ?? {};
  const grades = st.grades ?? {};

  const nameMap = {};
  const top = (view.facilities ?? []).filter((f) => f.top).map((f, i) => {
    const label = `${LABEL_PREFIX}${LABEL_LETTERS[i]}`;
    nameMap[label] = f.label;
    const s = f.score ?? {};
    return {
      label,
      distance_km: round1(s.distance_km),
      delta_deg: round1(s.delta_deg),
      level_pct: isNum(f.level_pct) ? f.level_pct : null,
      location_precision: precisionLabel ? precisionLabel(f) : null,
      excluded: !!s.excluded,
      excluded_reason: s.excluded ? EXCLUDED_REASON : null,
      score_breakdown: { wind_align: s.align ?? 0, distance: s.dist ?? 0, level: s.level ?? 0 },
    };
  });

  // PRD 11.2 (v0.8.4) station — 6개 항목 등급 모두(W-1이 어느 항목으로 정해졌는지 설명할 수 있게)
  const station = { name: st.name ?? null };
  for (const k of GRADE_KEYS) station[`${k}_grade`] = grades[k] ?? null;
  station.measured = stationConfirmed(st);

  const input = {
    address_display: area ?? null,
    base_time: view.base_time ?? null,
    radius_km: isNum(view.radius_km) ? view.radius_km : null, // PRD 11.2 (v0.8.4) 템플릿 "반경 {radius}km"
    grade: view.grade,
    total_score: view.total,
    window_advice: advice.headline ?? null,
    window_rule: advice.rule ?? null,
    window_reason: (advice.sub ?? []).join('. '),
    // PRD 11.3 규칙 8: 정온이면 방향 판정 불가 — 방향·허용각은 넣지 않는다(null)
    wind: {
      from_deg: calm || !isNum(w.vec) ? null : Math.round(w.vec),
      from_text: calm ? null : dirText(w.vec, dirNames),
      speed_ms: round1(w.wsd),
      calm,
      half_angle_deg: calm ? null : round1(w.phi),
      // PRD 11.2 (v0.6) phi_source "v0.4"(폴백)이면 안정도·phi_* 는 null
      stability_class: v06 && !calm ? (w.cls ?? null) : null,
      phi_plume_deg: v06 && !calm ? round1(w.phi_plume) : null,
      phi_wind_deg: v06 && !calm ? round1(w.phi_wind) : null,
      phi_source: v06 ? 'v0.6' : 'v0.4',
    },
    stagnation_index: view.stagnation_text ?? null,
    station,
    alert: view.alert?.active ? { name: view.alert.name ?? null } : null,
    top_facilities: top,
    // PRD 11.2 — judge()의 alignedCount(뷰 모델 aligned_count, 데모 파일에도 저장)를 그대로. 다시 세지 않는다(검토 S7)
    aligned_facility_count: isNum(view.aligned_count) ? view.aligned_count : null,
    // UI-8 3(사람 12/13): 위치 미확인 사업장 수는 넣지 않는다 — "계산 과정 보기" 근거 표 아래에만(PRD 8.3 (11)·Q-17)
    limits: advice.rule === 'W-1' && limitW1 ? [limitW1, ...limits] : [...limits],
  };
  return { input, nameMap };
}

// ---------- 검증 (PRD 11.4) ----------

// 문자열 속 숫자(정수·소수) — ignoreTokens(PM2.5 같은 오염물질 이름)는 숫자로 보지 않는다
function numbersIn(text, ignoreTokens = []) {
  let s = String(text);
  for (const t of ignoreTokens) if (t) s = s.replace(new RegExp(escapeRe(t), 'gi'), ' ');
  return (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

// 입력 JSON 안 모든 값(숫자, 문자열 속 숫자)
function inputNumbers(value, out = new Set()) {
  if (isNum(value)) out.add(value);
  else if (typeof value === 'string') for (const n of numbersIn(value)) out.add(n);
  else if (Array.isArray(value)) value.forEach((v) => inputNumbers(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => inputNumbers(v, out));
  return out;
}

// PRD 11.4 출력 형식 — summary·measured_vs_estimated 문자열, things_to_check 문자열 1~3개
const THINGS_MIN = 1;
const THINGS_MAX = 3;
function shapeOk(o) {
  return !!o && typeof o === 'object' && !Array.isArray(o) &&
    typeof o.summary === 'string' && o.summary.trim() !== '' &&
    typeof o.measured_vs_estimated === 'string' &&
    Array.isArray(o.things_to_check) && o.things_to_check.length >= THINGS_MIN && o.things_to_check.length <= THINGS_MAX &&
    o.things_to_check.every((t) => typeof t === 'string' && t.trim() !== '');
}

const compact = (s) => String(s).replace(/\s+/g, '');
// 문장 또는 공백을 지운 문장에 낱말(공백을 지운 형태 포함)이 있는지 — 띄어쓰기를 바꾼 표현도 잡는다(검토 S9)
const hasWord = (text, ctext, w) => !!w && (text.includes(w) || ctext.includes(compact(w)));

// PRD 11.4 검증 — 하나라도 걸리면 { ok: false, reason }. reason: parse | shape | forbidden | open | advice | realName | number
// output: LLM 응답 본문(JSON 문자열) 또는 객체. cfg: { forbidden, openWords, adviceTexts, realNames, ignoreTokens }
// 한계: 한글 수사("세 곳"), 금칙어 활용형("안전하죠"), 바꿔 말한 창문 안내는 못 잡는다
export function validateExplain(output, input, { forbidden = [], openWords = [], adviceTexts = [], realNames = [], ignoreTokens = [] } = {}) {
  let o = output;
  if (typeof o === 'string') {
    try { o = JSON.parse(o); } catch { return { ok: false, reason: 'parse', output: null }; }
  }
  if (!shapeOk(o)) return { ok: false, reason: 'shape', output: null };
  const out = { summary: o.summary, measured_vs_estimated: o.measured_vs_estimated, things_to_check: [...o.things_to_check] };
  const text = [out.summary, out.measured_vs_estimated, ...out.things_to_check].join('\n');
  const ctext = compact(text);
  const fail = (reason) => ({ ok: false, reason, output: out });

  if (forbidden.some((w) => hasWord(text, ctext, w))) return fail('forbidden');
  // 창문을 여는 표현 — W-4가 아니면 금지(PRD 11.4 "열어도" + 검토 S2 openWords, config/rules.json explain.openWords)
  if (input.window_rule !== OPEN_FREE_RULE && openWords.some((w) => hasWord(text, ctext, w))) return fail('open');
  // 다른 창문 안내 문구 — 지금 안내와 한쪽이 다른 쪽을 품으면("닫아 두는 걸 권해요" ↔ "지금은 닫아 두는 걸 권해요") 같은 안내로 본다
  const advice = input.window_advice ?? '';
  const other = adviceTexts.some((p) => p && text.includes(p) && !advice.includes(p) && !(advice && p.includes(advice)));
  if (other) return fail('advice');
  if (realNames.some((n) => n && n.length >= 2 && hasWord(text, ctext, n))) return fail('realName');
  const allowed = inputNumbers(input);
  if (numbersIn(text, ignoreTokens).some((n) => !allowed.has(n))) return fail('number');
  return { ok: true, reason: null, output: out };
}

// ---------- 실명 되돌리기 (12/5 사람 결정, 방식 A) ----------

// UI-10 1 — 이름 마지막 글자의 받침: 'none' | 'rieul'(ㄹ) | 'other' | null(알 수 없음)
// 끝의 공백·")"·"]"는 건너뛴다("OCI(주)" → "주"). ㈜는 "주"로 읽는다. 숫자·영문은 읽는 소리 기준
const DIGIT_FINAL = { 0: 'other', 1: 'rieul', 2: 'none', 3: 'other', 4: 'none', 5: 'none', 6: 'other', 7: 'rieul', 8: 'rieul', 9: 'none' };
export function finalConsonant(name) {
  const s = String(name ?? '').replace(/[\s)\]]+$/, '');
  const ch = s.slice(-1);
  if (!ch) return null;
  if (ch === '㈜') return 'none';
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return jong === 0 ? 'none' : jong === 8 ? 'rieul' : 'other';
  }
  if (ch >= '0' && ch <= '9') return DIGIT_FINAL[ch];
  if (/[A-Za-z]/.test(ch)) {
    const u = ch.toUpperCase();
    return u === 'L' || u === 'R' ? 'rieul' : u === 'M' || u === 'N' ? 'other' : 'none';
  }
  return null;
}

// UI-10 1 — 조사 짝 [받침 없음, 받침 있음]. 로/으로는 받침이 ㄹ이면 "로"
const JOSA_PAIRS = [['라고', '이라고'], ['랑', '이랑'], ['로', '으로'], ['가', '이'], ['는', '은'], ['를', '을'], ['와', '과']];
const JOSA_LIST = JOSA_PAIRS.flat().sort((a, b) => b.length - a.length); // 긴 것 먼저(이라고 → 이)
const JOSA_RE = `(?:${JOSA_LIST.join('|')})`;

// 라벨 바로 뒤 글자들(rest)에서 조사 찾기 — 뒤에 한글이 바로 이어지면 조사가 아님("가장"). 단 로·으로 + 부터·서는 조사
function josaAt(rest) {
  for (const j of JOSA_LIST) {
    if (!rest.startsWith(j)) continue;
    const after = rest.slice(j.length);
    if (!/^[가-힣]/.test(after)) return j;
    if ((j === '로' || j === '으로') && /^(부터|서)/.test(after)) return j;
  }
  return '';
}

// 조사를 받침에 맞는 쪽으로. 받침을 알 수 없으면 그대로
function fitJosa(josa, kind) {
  if (!josa || !kind) return josa;
  const pair = JOSA_PAIRS.find((p) => p.includes(josa));
  if (pair[0] === '로' && kind === 'rieul') return '로';
  return kind === 'none' ? pair[0] : pair[1];
}

// 출력의 label → 실명. 긴 라벨 먼저. 뒤에 영문·숫자가 이어지거나("사업장 AB") 앞에 한글·영문·숫자가 붙으면("미사업장 A")
// 라벨이 아닌 것으로 보고 바꾸지 않는다(검토 S8). 한 번에 바꿔 실명 속 글자를 다시 바꾸지 않는다
// UI-10 1: 라벨 바로 뒤 조사는 실명 마지막 글자 받침에 맞춘다(모델은 "A"에 맞춰 "가·는·를"을 붙임)
export function restoreNames(output, nameMap = {}) {
  const labels = Object.keys(nameMap).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!labels.length) return { ...output, things_to_check: [...(output.things_to_check ?? [])] };
  const re = new RegExp(`(?<![가-힣A-Za-z0-9])(${labels.map(escapeRe).join('|')})(?![A-Za-z0-9])(${JOSA_RE})?`, 'g');
  const swap = (s) => String(s).replace(re, (m, label, part = '', offset, str) => {
    const name = nameMap[label];
    if (name == null) return m;
    const josa = part ? josaAt(str.slice(offset + label.length)) : '';
    return name + fitJosa(josa, finalConsonant(name)) + part.slice(josa.length);
  });
  return {
    summary: swap(output.summary),
    measured_vs_estimated: swap(output.measured_vs_estimated),
    things_to_check: (output.things_to_check ?? []).map(swap),
  };
}

// UI-10 2 — "확인할 일"은 행동만: 끝(마침표·느낌표·공백 제거 뒤)이 "세요"인 항목만 남긴다.
// 남는 것이 없으면 원래 목록 그대로(빈 칸을 만들지 않음 — 형식 검사 THINGS_MIN 유지). 검사(validateExplain)와 별개
export function keepActions(things = []) {
  const list = [...things];
  const acts = list.filter((t) => String(t).replace(/[\s.!?]+$/, '').endsWith('세요'));
  return acts.length ? acts : list;
}

// ---------- 기본 해설 (PRD 11.5 템플릿) ----------

// 자리표시자 채우기 — 값이 없는 자리가 하나라도 있으면 null(그 문장은 빼고 그린다, 검토 S12)
function fill(tpl, vars = {}) {
  if (typeof tpl !== 'string' || !tpl) return null;
  let missing = false;
  const s = tpl.replace(/\{(\w+)\}/g, (m, k) => {
    const v = vars[k];
    if (v == null || v === '') { missing = true; return m; }
    return String(v);
  });
  return missing ? null : s;
}

// 문장 끝 마침표 (판정 작은 글씨처럼 마침표 없는 문구를 이어 붙일 때)
const sentence = (s) => (s && !/[.!?]$/.test(s.trim()) ? `${s.trim()}.` : s);

// "2026-12-01T15:00+09:00" → "15시" (문자열 그대로 읽는다)
function hourText(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? '');
  if (!m) return null;
  return m[2] === '00' ? `${Number(m[1])}시` : `${Number(m[1])}시 ${Number(m[2])}분`;
}

const minBy = (arr, key) => arr.reduce((best, x) => (best == null || x[key] < best[key] ? x : best), null);
const isInside = (f) => f.location_precision === '구역 안';

// PRD 11.5 문장 템플릿 → 출력 형식(11.4). templates = data/explain_templates.json, itemNames = config/rules.json text.itemNames
export function fillTemplate(input, templates, { itemNames = {} } = {}) {
  const T = templates.summary ?? {};
  const w = input.wind ?? {};
  const st = input.station ?? {};
  const rule = input.window_rule;
  const top = input.top_facilities ?? [];
  const vars = {
    base_time: hourText(input.base_time),
    from_text: w.from_text,
    speed: w.speed_ms,
    station: st.name ?? templates.stationFallback,
    grade: input.grade,
    radius: input.radius_km,
    aligned: input.aligned_facility_count,
    stagnation: input.stagnation_index,
    phi: w.half_angle_deg,
    phi_plume: w.phi_plume_deg,
    phi_wind: w.phi_wind_deg,
    stability_text: templates.stabilityText?.[w.stability_class] ?? w.stability_class,
    reason: input.window_reason,
  };
  const parts = [];
  const add = (tpl, extra) => { parts.push(fill(tpl, extra ? { ...vars, ...extra } : vars)); };
  const reasonLine = () => { if (input.window_reason) parts.push(sentence(input.window_reason)); };

  // 1. 창문 안내 이유 — W-1(측정값) 먼저(PRD 11.3 규칙 3)
  if (rule === 'W-1') {
    const k = GRADE_KEYS.find((g) => BAD.has(st[`${g}_grade`]));
    if (k) add(T.w1, { item: itemNames[k] ?? k, level: st[`${k}_grade`] });
    else add(T.w1Alert);
  }
  let stationNoted = false; // W-0 측정소 미확인 문장을 이미 넣었는지
  if (w.calm) {
    add(T.calm);
    if (input.stagnation_index) add(T.stagnation);
  } else if (rule !== 'W-1') {
    if (top.length === 0) {
      // 반경 안 사업장 없음 — 판정 작은 글씨(reasonKey 문구, W-0이면 측정소 미확인 포함)를 그대로(검토 S11)
      reasonLine();
      stationNoted = true;
    } else if (input.grade === '높음') {
      add(T.high);
      const near = minBy(top.filter((f) => !f.excluded && !isInside(f) && isNum(f.distance_km) && f.distance_km > 0), 'distance_km');
      if (near) add(T.highNearest, { distance: near.distance_km });
      else add(T.highNoDistance);
    } else if (input.grade === '보통') {
      add(T.mid);
    } else if (rule === 'W-0') {
      add(T.w0Low);
      stationNoted = true;
    } else {
      add(T.w4);
    }
  }
  if (rule === 'W-0' && !stationNoted) add(T.noStation);

  // 2. 덧붙임 — 구역 안(정온 아닐 때만, 검토 S4), 제외(전체 중 가장 가까운 곳이 제외일 때만, 검토 S5), 허용각
  //    (위치 미확인 문장은 UI-8 3에서 뺌 — 사람 12/13)
  if (!w.calm) {
    if (top.some(isInside)) add(T.inside);
    const nearest = minBy(top.filter((f) => isNum(f.distance_km)), 'distance_km');
    if (nearest?.excluded) add(T.excluded, { distance: nearest.distance_km });
  }
  if (!w.calm && w.phi_source === 'v0.6' && isNum(w.half_angle_deg) && isNum(w.phi_plume_deg) && isNum(w.phi_wind_deg)) {
    add(T.phi);
  }

  let summary = parts.filter(Boolean).join(' ');
  if (!summary) summary = sentence(input.window_reason ?? '') || ''; // 모든 문장이 빠졌으면 판정 작은 글씨
  const C = templates.checks ?? {};
  const checks = (rule === 'W-0' ? [C.forecast, C.wind] : [C.station, C.wind]).filter(Boolean);
  return {
    summary,
    measured_vs_estimated: fill(templates.common, vars) ?? fill(templates.common, { ...vars, station: templates.stationFallback }) ?? '',
    things_to_check: checks,
  };
}

// ---------- 흐름 (F-15 카드 2단계 4번) ----------

// LLM 응답(raw) → 검사 → 통과면 실명으로 되돌린 AI 해설, 아니면(오류 포함) 실명으로 채운 기본 해설
// error: 호출 실패 사유 코드(noKey·quota·timeout 등) — 있으면 raw를 보지 않는다
// cfg: { forbidden, openWords, adviceTexts, realNames, ignoreTokens, templates, itemNames }
// 실명 검사에는 cfg.realNames(facilities.json)와 nameMap의 실명(라벨과 같은 가상 이름은 빼고)을 함께 쓴다(검토 S6)
// 반환: { source: 'ai' | 'template', reason: null | 사유 코드, output }
export function resolveExplain({ raw = null, error = null, input, nameMap = {}, cfg }) {
  let reason = error ?? (raw == null ? 'empty' : null);
  if (!reason) {
    const mapped = Object.values(nameMap).filter((n) => n && !(n in nameMap));
    const v = validateExplain(raw, input, { ...cfg, realNames: [...(cfg.realNames ?? []), ...mapped] });
    // UI-10 2: 검사 통과 뒤 상태 설명 항목을 빼고(keepActions) 실명으로 되돌린다
    if (v.ok) {
      const acted = { ...v.output, things_to_check: keepActions(v.output.things_to_check) };
      return { source: 'ai', reason: null, output: restoreNames(acted, nameMap) };
    }
    reason = v.reason;
  }
  const tpl = fillTemplate(input, cfg.templates, { itemNames: cfg.itemNames });
  return { source: 'template', reason, output: restoreNames(tpl, nameMap) };
}
