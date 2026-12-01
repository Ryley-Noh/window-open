// tools/lib/validate-core.js — 판정 규칙 실측 검증의 순수 함수 (PRD 8.9, F-28)
// 판정은 다시 짜지 않고 js/core/*를 그대로 부른다(PRD 8.9 원칙). DOM·fetch 없음 → node --test로 검사
// CSV 열 이름은 tools/data/의 실제 파일 머리글 그대로(기상자료개방포털 ASOS 시간자료, 에어코리아 최종확정 자료)
import { solarElevation } from '../../js/core/solar.js';
import { pgClass } from '../../js/core/stability.js';
import { halfAngle, CALM_WSD } from '../../js/core/rules.js';
import { circleRing } from '../../js/core/zone.js';
import { judge } from '../../js/core/grade.js';
import { haversineKm, bearingDeg } from '../../js/core/geo.js';
import { cpf } from '../../js/core/cpf.js';

// ---------- 열 이름 (실제 CSV 머리글, F-28 보고서 확인 2·3) ----------
export const ASOS_COL = {
  time: '일시', ws: '풍속(m/s)', wsQc: '풍속 QC플래그', wd: '풍향(16방위)', wdQc: '풍향 QC플래그', cloud: '전운량(10분위)',
};
export const AK_COL = { time: '날짜', station: '측정소명', so2: '아황산가스' };

// ---------- 도구 상수 ----------
const KST_OFFSET_H = 9;               // 한국 표준시 UTC+9 (solar.js와 같은 기준)
const HOUR_MS = 3600 * 1000;
const P90_QUANTILE = 0.9;             // PRD 8.9.2 (가정) 기준 x = 측정소별 상위 10% 경계
const BIN_DEG_16 = 22.5;              // PRD 8.9.2 (가정) 16방위
const KMA_WD_ROUND_DEG = 10;          // F-28 확인 2·결정 1 A: CSV 풍향은 16방위 중심각을 10° 단위로 반올림한 값(실제 파일 17종 확인)
// F-28 결정 6 ① (사람 승인 12/1) 등급 칸 시간 수 < 30이면 비율을 표시하지 않음 — CPF minCount(PRD 8.9.2)와 같은 값
export const MIN_GRADE_HOURS = 30;
// PRD 8.3 (6-1) 전운량(10분위) → 하늘상태: 0~5 맑음(1) / 6~8 구름많음(3) / 9~10 흐림(4) (가정)
const CLOUD_CLEAR_MAX = 5;
const CLOUD_CLOUDY_MAX = 8;
const CLOUD_MAX = 10;
const SKY_CLEAR = 1, SKY_CLOUDY = 3, SKY_OVERCAST = 4;

const pad = (n) => String(n).padStart(2, '0');

// UTC 밀리초(KST 달력값을 UTC로 담은 것) → 'YYYY-MM-DD HH:00'
function keyFromKstMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:00`;
}

// 'YYYY-MM-DD HH:00' → KST 달력값을 UTC로 담은 밀리초. 형식이 틀리면 null
function kstMsFromKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):00$/.exec(key ?? '');
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4]);
}

// ---------- CSV ----------
// 이 도구가 읽는 두 CSV는 따옴표·쉼표 포함 값이 없다(F-28 확인). 단순 분리만 한다
export function parseCsv(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l !== '');
  if (lines.length === 0) return [];
  const head = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  });
}

// ---------- 시각 맞추기 (PRD 8.9.1) ----------
// 에어코리아 'YYYY-MM-DD HH'(HH = 01~24) → KST 정시 키. 24시 = 다음 날 00:00
export function akTimeKey(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const hh = +m[4];
  if (hh < 1 || hh > 24) return null;
  return keyFromKstMs(Date.UTC(+m[1], +m[2] - 1, +m[3]) + hh * HOUR_MS);
}

// ASOS 'YYYY-MM-DD HH:MM' → 정시만 키로. 정시가 아니면 null
export function asosTimeKey(s) {
  return kstMsFromKey(s) == null ? null : s;
}

// 키(KST) → 절대 시각 Date (solarElevation 입력)
export function keyToDate(key) {
  const ms = kstMsFromKey(key);
  return ms == null ? null : new Date(ms - KST_OFFSET_H * HOUR_MS);
}

// F-28 결정 4: 달 = 측정 구간 시작(키 − 1시간)의 달. '2026-07-01 00:00'(6/30 24시) → '2026-06'
export function periodMonth(key) {
  const ms = kstMsFromKey(key);
  if (ms == null) return null;
  return keyFromKstMs(ms - HOUR_MS).slice(0, 7);
}

export function isEvenMonth(ym) {
  return Number(ym.slice(5, 7)) % 2 === 0;
}

// ---------- 값 변환 ----------
export function toNum(s) {
  if (s == null || String(s).trim() === '') return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

// F-28 결정 1 A·1-1: CSV 풍향 코드 → 16방위 중심각. '0' = 정온 코드('calm'), 목록 밖 값 → null
const WD_CODES = new Map(
  Array.from({ length: 16 }, (_, i) => {
    const deg = (i + 1) * BIN_DEG_16;                                  // 22.5 … 360
    return [Math.round(deg / KMA_WD_ROUND_DEG) * KMA_WD_ROUND_DEG, deg % 360]; // 20→22.5 … 360→0
  }),
);
export function decodeWd(raw) {
  if (raw === '0') return 'calm';
  if (!/^\d+$/.test(raw ?? '')) return null;
  return WD_CODES.has(Number(raw)) ? WD_CODES.get(Number(raw)) : null;
}

// F-28 결정 2 A-1: QC 플래그 빈칸·'0' = 정상, 그 밖 값 = 제외 (PRD 8.9.1 wdQcflag ≠ 0 제외와 같은 뜻)
export function qcOk(raw) {
  return raw == null || raw === '' || raw === '0';
}

// PRD 8.3 (6-1) 전운량(10분위) → 하늘상태 코드. 빈칸·정수 아님·범위 밖 → null(→ v0.4 폴백)
export function skyFromCloud(raw) {
  if (!/^\d+$/.test(raw ?? '')) return null;
  const c = Number(raw);
  if (c > CLOUD_MAX) return null;
  if (c <= CLOUD_CLEAR_MAX) return SKY_CLEAR;
  if (c <= CLOUD_CLOUDY_MAX) return SKY_CLOUDY;
  return SKY_OVERCAST;
}

// ---------- 병합 (PRD 8.9.1 품질) ----------
// 에어코리아 한 측정소의 시간값 기준으로 같은 KST 정시의 ASOS 행을 붙인다. 제외 사유는 아래 순서로 하나만 센다
// (시각 형식 → SO₂ 결측 → ASOS 없음 → 풍속 결측 → QC → 정온 → 풍향 결측 → 풍향 이상값)
export function mergeRows(asosRows, akRows, station) {
  const asosByKey = new Map();
  for (const r of asosRows) {
    const k = asosTimeKey(r[ASOS_COL.time]);
    if (k) asosByKey.set(k, r);
  }
  const excluded = { timeBad: 0, noAsos: 0, so2Missing: 0, wsMissing: 0, qc: 0, calm: 0, wdBad: 0, wdMissing: 0 };
  const rows = [];
  let total = 0;
  for (const a of akRows) {
    if (a[AK_COL.station] !== station) continue;
    total++;
    const key = akTimeKey(a[AK_COL.time]);
    if (!key) { excluded.timeBad++; continue; }
    const so2 = toNum(a[AK_COL.so2]);
    if (so2 == null) { excluded.so2Missing++; continue; }
    const w = asosByKey.get(key);
    if (!w) { excluded.noAsos++; continue; }
    const ws = toNum(w[ASOS_COL.ws]);
    if (ws == null) { excluded.wsMissing++; continue; }
    if (!qcOk(w[ASOS_COL.wdQc]) || !qcOk(w[ASOS_COL.wsQc])) { excluded.qc++; continue; }
    const wdRaw = w[ASOS_COL.wd];
    const wd = decodeWd(wdRaw);
    if (ws < CALM_WSD) { excluded.calm++; continue; } // PRD 8.9.1 정온 = 8.3절과 같은 기준

    if (wdRaw === '' || wdRaw == null) { excluded.wdMissing++; continue; }
    if (wd == null || wd === 'calm') { excluded.wdBad++; continue; }
    rows.push({ key, wd, ws, sky: skyFromCloud(w[ASOS_COL.cloud]), so2 });
  }
  return { station, total, rows, excluded };
}

// 한 측정소의 유효 SO₂ 시간값 전체 (P90 입력 — 바람 제외 전)
export function so2Values(akRows, station) {
  const out = [];
  for (const a of akRows) {
    if (a[AK_COL.station] !== station || !akTimeKey(a[AK_COL.time])) continue;
    const v = toNum(a[AK_COL.so2]);
    if (v != null) out.push(v);
  }
  return out;
}

// PRD 8.9.2 P90 — 오름차순 v[floor(0.9n)]. 같은 값이 많으면 "≥"로 처리하고 실제 고농도 비율(share)을 함께 돌려준다
export function p90(values) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const threshold = v[Math.floor(P90_QUANTILE * v.length)];
  const share = v.filter((x) => x >= threshold).length / v.length;
  return { threshold, share, n: v.length };
}

// ---------- 규칙 재현 (PRD 8.9.3) ----------
// facilities.json → judge 입력. F-28 카드 (가) 'a' = 원 r 그대로 / (나) 'b' = 같은 중심, r 0(점, T20)
// 사업장 이름은 넣지 않는다(PRD 14.2 — 결과 파일에 이름이 남지 않게). 배출 수준은 이력이 없어 null(PRD 8.9.3 가정)
export function buildFacilities(facilitiesJson, shapeMode) {
  const list = facilitiesJson?.facilities ?? [];
  return list
    .map((f, i) => ({
      id: i,
      name: null,
      levelPct: null,
      rings: (f.shapes ?? [])
        .filter((s) => s.type === 'circle')
        .map((s) => circleRing({ lat: s.lat, lng: s.lng }, shapeMode === 'b' ? 0 : s.r_km)),
    }))
    .filter((f) => f.rings.length > 0);
}

// PRD 8.9.4 보정 후보 — windUncertDeg 세 구간에 같은 오프셋을 더한 cfg 사본 (원본 그대로)
export function withOffset(cfg, offset) {
  return { ...cfg, windUncertDeg: cfg.windUncertDeg.map((b) => ({ ...b, deg: b.deg + offset })) };
}

// PRD 8.9.3 한 시간 재현 — 측정소 = 집. 태양고도 → 안정도 → 허용각(halfAngle) → judge(앱과 같은 함수, F-28 결정 3 A)
// mode 'v0.4' = 안정도 없이 폴백 φ / 'v0.6' = 분해 φ(offset은 v0.6에만). 대기정체·측정소 가산 null → total = max(S)
export function reproduceHour({ home, row, facilities, cfg, mode, offset = 0, radiusKm }) {
  let pg = null;
  if (mode !== 'v0.4') {
    const solarElevDeg = solarElevation(home.lat, home.lng, keyToDate(row.key));
    pg = pgClass({ wsd: row.ws, solarElevDeg, sky: row.sky });
  }
  const c = offset ? withOffset(cfg, offset) : cfg;
  const h = halfAngle(row.ws, pg, c);
  const r = judge({
    facilities, home, wind: { vec: row.wd, wsd: row.ws }, phi: h.phi,
    stagnation: null, station: null, radiusKm,
  });
  return { grade: r.grade, total: r.total, phi: h.phi, source: h.source, cls: pg?.cls ?? null };
}

// ---------- 집계 ----------
const GRADES = ['높음', '보통', '낮음'];

// PRD 8.9.3 등급별 시간 수·SO₂ ≥ P90 비율, 구분력 = 높음 비율 ÷ 낮음 비율(어느 쪽이 null이거나 낮음 비율 0이면 null)
export function gradeTable(hours, minHours = MIN_GRADE_HOURS) {
  const rows = Object.fromEntries(GRADES.map((g) => [g, { n: 0, high: 0, share: null }]));
  for (const h of hours) {
    const r = rows[h.grade];
    if (!r) continue;
    r.n++;
    if (h.high) r.high++;
  }
  for (const g of GRADES) rows[g].share = rows[g].n >= minHours ? rows[g].high / rows[g].n : null;
  const hi = rows['높음'].share, lo = rows['낮음'].share;
  const discrimination = hi != null && lo != null && lo > 0 ? hi / lo : null;
  return { rows, n: hours.length, discrimination };
}

// PRD 8.9.4 짝수 달 구분력이 가장 큰 후보. F-28 결정 6 ②: 같으면 오프셋 0에 가까운 쪽(가정 유지 쪽), 그것도 같으면 목록 앞
export function pickOffset(candidates) {
  let best = null;
  for (const c of candidates) {
    const d = c?.even?.discrimination;
    if (!Number.isFinite(d)) continue;
    const bd = best?.even.discrimination;
    if (!best || d > bd || (d === bd && Math.abs(c.offset) < Math.abs(best.offset))) best = c;
  }
  return best;
}

// PRD 8.9.2 읽는 법 — CPF 봉우리: 최대 칸에서 양옆으로 CPF ≥ 최대/2인 칸을 이어 붙인 폭(칸 수 × 칸 폭)
export function peakHalfWidth(bins) {
  const len = bins.length;
  let i0 = -1;
  bins.forEach((b, i) => { if (b.cpf != null && (i0 < 0 || b.cpf > bins[i0].cpf)) i0 = i; });
  if (i0 < 0) return null;
  const max = bins[i0].cpf;
  const ok = (j) => bins[j].cpf != null && bins[j].cpf >= max / 2;
  let left = i0, right = i0, count = 1;
  while (count < len && ok((left - 1 + len) % len)) { left = (left - 1 + len) % len; count++; }
  while (count < len && ok((right + 1) % len)) { right = (right + 1) % len; count++; }
  return {
    centerDeg: bins[i0].centerDeg, maxCpf: max, widthDeg: count * (360 / len),
    fromDeg: bins[left].centerDeg, toDeg: bins[right].centerDeg,
  };
}

// PRD 8.9.2 그림용 — 측정소 → 사업장(원 중심) 방위. 이름 없이 각도·거리만, 반경 안만
export function facilityBearings(home, facilitiesJson, radiusKm) {
  const out = [];
  for (const f of facilitiesJson?.facilities ?? []) {
    for (const s of f.shapes ?? []) {
      if (s.type !== 'circle') continue;
      const p = { lat: s.lat, lng: s.lng };
      const d = haversineKm(home, p);
      if (d <= radiusKm) out.push({ bearingDeg: bearingDeg(home, p), distanceKm: d });
    }
  }
  return out.sort((a, b) => a.bearingDeg - b.bearingDeg);
}

// ---------- 전체 실행 (PRD 8.9.2~8.9.4) ----------
// 화면(tools/validate.js)과 Node 미리 실행이 같은 함수를 쓴다. tick: 브라우저가 멈추지 않게 가끔 양보하는 비동기 함수
const round = (v, d = 4) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const roundTable = (t) => ({
  n: t.n,
  discrimination: round(t.discrimination, 3),
  rows: Object.fromEntries(Object.entries(t.rows).map(([g, r]) => [g, { n: r.n, high: r.high, share: round(r.share) }])),
});

// PRD 8.9.3 기대 "높음 > 보통 > 낮음" — 비율이 있는 칸끼리 내림차순인지. 칸이 2개 미만이면 null(판단 불가)
export function orderHolds(table) {
  const s = GRADES.map((g) => table.rows[g].share).filter((v) => v != null);
  if (s.length < 2) return null;
  return s.every((v, i) => i === 0 || s[i - 1] > v);
}

const orderLabel = (v) => (v == null ? '판단 불가' : v ? '지켜짐' : '안 지켜짐');

// 한계 문구 키 → 문장 (PRD 8.6 한계 13·14, 8.8, 8.9.5, F-28 카드)
export const LIMIT_TEXT = {
  period7m: '측정소 최종확정 자료가 7개월(2025-12~2026-06)뿐이라, 해풍이 잦은 여름(7~8월)이 빠졌다(PRD 8.6 한계 13).',
  correlation: '상관관계이며 원인을 뜻하지 않는다(PRD 8.6 한계 14).',
  singleAsos: '울산 ASOS 1개 지점의 바람이 산단·측정소의 바람을 대표하지 못할 수 있다(해풍 [S36]).',
  otherSources: '측정소 SO₂에는 선박·도로 등 다른 배출원이 섞인다.',
  noLevel: 'TMS 이력이 없어 배출 수준 점수와 지역 가산을 뺐다(PRD 8.9.3 가정).',
  pointApprox: '(나)는 사업장을 인허가 주소 대표점 1개로 본다. 실제 굴뚝과 수백 m~1km 어긋날 수 있다(PRD 8.8).',
  insideA: '(가)에서 측정소가 사업장 원(반경 1km) 안이면 풍향과 무관하게 높음이 된다(Q-14) — 부곡동·여천동이 해당.',
  wdCode: 'ASOS 풍향은 16방위 코드(10° 반올림 값)를 16방위 중심각으로 되돌려 썼다.',
};

export async function runValidation({
  asosText, akText, facilitiesJson, rulesCfg, stations, radiusKm, offsets,
  generatedAt, onProgress = () => {}, tick = async () => {},
}) {
  const asos = parseCsv(asosText);
  const ak = parseCsv(akText);
  const fac = { a: buildFacilities(facilitiesJson, 'a'), b: buildFacilities(facilitiesJson, 'b') };
  const cfg = { sigmaYRatio: rulesCfg.sigmaYRatio, windUncertDeg: rulesCfg.windUncertDeg, phiMin: rulesCfg.phiMin };
  const runs = [
    { id: 'a-v0.4', shape: 'a', mode: 'v0.4', offset: 0 },
    { id: 'a-v0.6', shape: 'a', mode: 'v0.6', offset: 0 },
    { id: 'b-v0.4', shape: 'b', mode: 'v0.4', offset: 0 },
    { id: 'b-v0.6', shape: 'b', mode: 'v0.6', offset: 0 },
    ...offsets.map((o) => ({ id: `b-off${o}`, shape: 'b', mode: 'v0.6', offset: o })),
  ];

  // 기간: 에어코리아 자료의 달(측정 구간 시작 기준)
  const months = [...new Set(ak.map((a) => akTimeKey(a[AK_COL.time])).filter(Boolean).map(periodMonth))].sort();

  const pooled = Object.fromEntries(runs.map((r) => [r.id, []])); // 측정소 합산 시간 목록
  const out = [];
  const totalWork = stations.length * runs.length;
  let done = 0;

  for (const st of stations) {
    const home = { lat: st.lat, lng: st.lng };
    const p = p90(so2Values(ak, st.name));
    const merged = mergeRows(asos, ak, st.name);
    const rows = merged.rows.map((r) => ({ ...r, high: p != null && r.so2 >= p.threshold, even: isEvenMonth(periodMonth(r.key)) }));
    const bins = p ? cpf(rows.map((r) => ({ wd: r.wd, ws: r.ws, c: r.so2 })), { threshold: p.threshold }) : [];
    const sources = {};
    const classes = {};

    const tables = {};
    for (const run of runs) {
      onProgress({ station: st.name, run: run.id, fraction: done / totalWork });
      const hours = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const res = reproduceHour({ home, row: r, facilities: fac[run.shape], cfg, mode: run.mode, offset: run.offset, radiusKm });
        hours.push({ grade: res.grade, high: r.high, even: r.even });
        if (run.id === 'b-v0.6') {
          sources[res.source] = (sources[res.source] ?? 0) + 1;
          if (res.cls) classes[res.cls] = (classes[res.cls] ?? 0) + 1;
        }
        if (i % 250 === 249) await tick();
      }
      pooled[run.id].push(...hours);
      const all = gradeTable(hours);
      tables[run.id] = {
        all: roundTable(all), orderHolds: orderHolds(all),
        even: roundTable(gradeTable(hours.filter((h) => h.even))),
        odd: roundTable(gradeTable(hours.filter((h) => !h.even))),
      };
      done++;
      await tick();
    }

    out.push({
      name: st.name, lat: st.lat, lng: st.lng, insideCircles: st.insideCircles,
      so2: p && { p90Ppm: p.threshold, shareAtOrAbove: round(p.share), n: p.n },
      totalHours: merged.total, usedHours: rows.length, excluded: merged.excluded,
      phiSources: sources, stabilityClasses: classes,
      cpf: bins.map((b) => ({ centerDeg: b.centerDeg, n: b.n, cpf: round(b.cpf) })),
      peak: peakHalfWidth(bins),
      facilityBearingsDeg: facilityBearings(home, facilitiesJson, radiusKm)
        .map((f) => ({ deg: round(f.bearingDeg, 1), km: round(f.distanceKm, 2) })),
      tables,
    });
  }

  // 보정 후보 — (나)·측정소 3곳 합산으로 고른다(F-28 결정 5 A)
  const tablesOf = (h) => ({ all: gradeTable(h), even: gradeTable(h.filter((x) => x.even)), odd: gradeTable(h.filter((x) => !x.even)) });
  const candidates = offsets.map((o) => {
    const t = tablesOf(pooled[`b-off${o}`]);
    return { offset: o, windUncertDeg: withOffset(cfg, o).windUncertDeg.map((b) => b.deg), even: t.even, odd: t.odd, oddOrderHolds: orderHolds(t.odd) };
  });
  const best = pickOffset(candidates);

  onProgress({ fraction: 1 });
  return {
    version: 1,
    generatedAt,
    note: '상관관계이며 원인을 뜻하지 않음',
    period: { from: months[0], to: months.at(-1), months: months.length, label: `${months.length}개월(${months[0]}~${months.at(-1)}) 기준` },
    method: {
      pollutant: 'SO₂ 시간값(에어코리아 최종확정)', wind: '울산 ASOS(지점 152) 시간자료',
      binDeg: BIN_DEG_16, gradeMinHours: MIN_GRADE_HOURS,
      p90: '측정소별 유효 SO₂ 전체, 오름차순 v[floor(0.9n)], ≥ 처리',
      radiusKm, home: '측정소 좌표 = 집', levelPct: null, regionalBonus: 'none',
      shapes: { a: '원 r 1km(facilities.json 그대로)', b: '같은 중심, r 0(점) — 주 지표' },
      split: '짝수 달로 선택, 홀수 달로 확인 (달 = 측정 구간 시작 시각 기준)',
      excludes: '정온(ws < 0.5)·결측·QC(빈칸·0 외)·풍향 코드 이상값',
    },
    stations: out,
    pooled: Object.fromEntries(['a-v0.4', 'a-v0.6', 'b-v0.4', 'b-v0.6'].map((id) => {
      const t = tablesOf(pooled[id]);
      return [id, { all: roundTable(t.all), orderHolds: orderHolds(t.all), even: roundTable(t.even), odd: roundTable(t.odd) }];
    })),
    calibration: {
      basis: '(나)·측정소 3곳 합산 구분력, 짝수 달 최대 → 홀수 달 확인. 동점이면 오프셋 0에 가까운 쪽',
      initialWindUncertDeg: cfg.windUncertDeg.map((b) => b.deg),
      candidates: candidates.map((c) => ({
        offset: c.offset, windUncertDeg: c.windUncertDeg,
        even: roundTable(c.even), odd: roundTable(c.odd), oddOrderHolds: c.oddOrderHolds,
      })),
      chosenOffset: best ? best.offset : null,
      appliedToRules: false,
    },
    limits: Object.keys(LIMIT_TEXT),
  };
}

// ---------- 보고서 (.md) ----------
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const fx = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
const phiLabel = (id) => (id.endsWith('v0.4') ? 'v0.4(폴백)' : 'v0.6(분해)');

export function reportMarkdown(r) {
  const L = [];
  L.push('# 판정 규칙 실측 검증 결과 (F-28)', '');
  L.push(`- 기간: **${r.period.label}** · 생성 ${r.generatedAt}`);
  L.push(`- ${r.method.pollutant} × ${r.method.wind} · 측정소 좌표 = 집 · 반경 ${r.method.radiusKm}km · 배출 수준·지역 가산 없음`);
  L.push(`- **${r.note}**`, '');
  L.push('## 측정소별 입력', '');
  L.push('| 측정소 | 시간 | 사용 | SO₂결측 | ASOS없음 | 풍속결측 | QC | 정온 | 풍향결측 | 풍향이상 | P90 (ppm) | 실제 ≥P90 |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of r.stations) {
    const e = s.excluded;
    L.push(`| ${s.name} | ${s.totalHours} | ${s.usedHours} | ${e.so2Missing} | ${e.noAsos} | ${e.wsMissing} | ${e.qc} | ${e.calm} | ${e.wdMissing} | ${e.wdBad} | ${s.so2?.p90Ppm ?? '—'} | ${pct(s.so2?.shareAtOrAbove)} |`);
  }
  L.push('', '## CPF 봉우리 (16방위, 반값 폭)', '', '| 측정소 | 봉우리 방위 | 최대 CPF | 폭 | 범위 |', '|---|---|---|---|---|');
  for (const s of r.stations) {
    const p = s.peak;
    L.push(p ? `| ${s.name} | ${p.centerDeg}° | ${fx(p.maxCpf)} | ${p.widthDeg}° | ${p.fromDeg}° ~ ${p.toDeg}° |` : `| ${s.name} | — | — | — | — |`);
  }
  const blocks = [['(나) 점 — 주 지표', ['b-v0.4', 'b-v0.6']], ['(가) 원 r 1km — 앱과 같은 입력', ['a-v0.4', 'a-v0.6']]];
  for (const [label, ids] of blocks) {
    L.push('', `## 규칙 재현 ${label}`, '');
    L.push('| 측정소 | 허용각 | 높음 시간 | 높음 비율 | 보통 시간 | 보통 비율 | 낮음 시간 | 낮음 비율 | 구분력 | 순서 |');
    L.push('|---|---|---|---|---|---|---|---|---|---|');
    const list = [...r.stations.map((s) => [s.name, s.tables]), ['3곳 합산', r.pooled]];
    for (const [name, tables] of list) {
      for (const id of ids) {
        const t = tables[id];
        const g = (k) => `${t.all.rows[k].n} | ${pct(t.all.rows[k].share)}`;
        L.push(`| ${name} | ${phiLabel(id)} | ${g('높음')} | ${g('보통')} | ${g('낮음')} | ${fx(t.all.discrimination)} | ${orderLabel(t.orderHolds)} |`);
      }
    }
  }
  const c = r.calibration;
  L.push('', '## 보정 후보 ((나)·3곳 합산)', '', `기준: ${c.basis}`, '');
  L.push('구분력 = 높음 비율 ÷ 낮음 비율. 낮음 시간이 적으면 비율이 크게 흔들리므로 시간 수를 함께 본다.', '');
  L.push('| 오프셋 | windUncertDeg | 짝수 달 높음 (시간·비율) | 짝수 달 낮음 (시간·비율) | 짝수 달 구분력 | 홀수 달 낮음 (시간·비율) | 홀수 달 구분력 | 홀수 달 순서 |');
  L.push('|---|---|---|---|---|---|---|---|');
  const cell = (t, g) => `${t.rows[g].n} · ${pct(t.rows[g].share)}`;
  for (const k of c.candidates) {
    const mark = k.offset === c.chosenOffset ? ' ◀ 제안' : '';
    L.push(`| ${k.offset > 0 ? '+' : ''}${k.offset}°${mark} | ${k.windUncertDeg.join(' / ')} | ${cell(k.even, '높음')} | ${cell(k.even, '낮음')} | ${fx(k.even.discrimination)} | ${cell(k.odd, '낮음')} | ${fx(k.odd.discrimination)} | ${orderLabel(k.oddOrderHolds)} |`);
  }
  L.push('', `제안: 오프셋 **${c.chosenOffset ?? '선택 불가'}°** — config/rules.json 반영은 사람이 한다(이 도구는 제안만).`);
  L.push('', '## 한계', '', ...r.limits.map((k) => `- ${LIMIT_TEXT[k]}`), '');
  return L.join('\n');
}
