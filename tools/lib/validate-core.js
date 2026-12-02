// tools/lib/validate-core.js — 판정 규칙 실측 검증의 순수 함수 (PRD 8.9, F-28 · F-28b)
// 판정은 다시 짜지 않고 js/core/*를 그대로 부른다(PRD 8.9 원칙). DOM·fetch 없음 → node --test로 검사
// CSV 열 이름은 tools/data/의 실제 파일 머리글 그대로(기상자료개방포털 ASOS 시간자료, 에어코리아 최종확정 자료)
import { solarElevation } from '../../js/core/solar.js';
import { pgClass } from '../../js/core/stability.js';
import { halfAngle, CALM_WSD, scoreFacility, SCORE_DEFAULTS } from '../../js/core/rules.js';
import { circleRing, shapeDistanceKm } from '../../js/core/zone.js';
import { judge, gradeOf, GRADE_DEFAULTS } from '../../js/core/grade.js';
import { haversineKm, bearingDeg, angleDiff, pointInPolygon } from '../../js/core/geo.js';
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
// 브라우저 도구(validate.js)와 Node 실행(run-validation.mjs)이 같은 값을 쓰도록 여기 한곳에 둔다
export const RADIUS_KM = 10;                          // PRD Q-9 — js/main.js RADIUS_KM과 같은 값(앱과 같은 반경, F-28 결정 3 A)
export const OFFSETS = [-15, -10, -5, 0, 5, 10, 15];  // F-28 카드·PRD 8.9.4 (Q-19 ①) windUncertDeg 오프셋 후보, 5° 간격
// F-28 1차 측정소 3곳 · F-28b 카드 11곳(도로변 4곳 제외, 한계 14). 이름은 airkorea_stations.sample.json 원문, 좌표는 거기서 읽는다(결정 Q ②)
export const STATIONS_1ST = ['부곡동(울산)', '여천동(울산)', '덕신리'];
export const STATIONS_11 = [...STATIONS_1ST, '선암동', '상남리', '삼산동', '신정동', '대송동', '효문동', '약사동', '성남동'];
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

// F-28b 결정 H: 날 = 측정 구간 시작(키 − 1시간)의 KST 날짜 'YYYY-MM-DD'. '2026-11-26 00:00'(11/25 24시) → '2026-11-25'
export function periodDay(key) {
  const ms = kstMsFromKey(key);
  if (ms == null) return null;
  return keyFromKstMs(ms - HOUR_MS).slice(0, 10);
}

// F-28b 결정 K: 연도 = 측정 구간 시작 기준. '2024-01-01 00:00'(2023-12-31 24시) → '2023'
export function periodYear(key) {
  const d = periodDay(key);
  return d == null ? null : d.slice(0, 4);
}

// PRD 8.9.4 보정용 나누기 — 'month'(1차·L: 짝수 달) / 'day'(R: 짝수 날, F-28b 결정 H)
export function isEvenPart(key, split = 'month') {
  if (split === 'day') {
    const d = periodDay(key);
    return d != null && Number(d.slice(8, 10)) % 2 === 0;
  }
  const m = periodMonth(key);
  return m != null && isEvenMonth(m);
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

// ---------- F-28b 파서 — 모두 1차 CSV 행과 같은 객체(1차 열 이름 키)를 돌려준다 ----------
// 근거: docs/api-facts.md 5절(ASOS ✅), 6.2(측정소별 실시간 3MONTH ✅), 6.3(확정 연도별 파일 📄)

// 확정 연도별 파일 열(api-facts 6.3 📄 — 사람 변환본 머리글)
const AK_FINAL_COL = { station: '측정소명', time: '측정일시', so2: 'SO2' };

// PRD 8.9.1 · api-facts 6.3: 확정 연도별 CSV → 1차 에어코리아 행 { 날짜: 'YYYY-MM-DD HH'(01~24), 측정소명, 아황산가스 }
// 측정일시 'YYYYMMDDHH'만 바꾼다(24시 처리는 1차 akTimeKey가 한다). 형식이 다르면 원문 그대로 → 병합에서 "시각 형식"으로 빠짐
// 결측 빈 칸은 빈 칸 그대로(→ toNum null → "SO₂ 결측"). 머리글에 필요한 열이 없으면 오류(멈춤)
export function parseAkFinalYear(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length) {
    const lacking = Object.values(AK_FINAL_COL).filter((c) => !(c in rows[0]));
    if (lacking.length) throw new Error(`확정 파일 머리글에 열이 없음: ${lacking.join(', ')}`);
  }
  return rows.map((r) => {
    const t = r[AK_FINAL_COL.time];
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})$/.exec(t ?? '');
    return {
      [AK_COL.time]: m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}` : t,
      [AK_COL.station]: r[AK_FINAL_COL.station],
      [AK_COL.so2]: r[AK_FINAL_COL.so2],
    };
  });
}

const API_OK = '00'; // api-facts 5절·6.2: 정상 resultCode
const pagesOf = (input) => (Array.isArray(input) ? input : [input]);
const headerOf = (page) => page?.response?.header ?? null;
const pageLabel = (i, n) => (n > 1 ? `${i + 1}쪽: ` : '');

// api-facts 6.2 ✅: 측정소별 실시간(dataTerm=3MONTH) 응답 쪽(1개 또는 배열) → 1차 에어코리아 행
// - 항목에 stationName이 없으므로 요청에 쓴 이름(requestedName)을 붙인다
// - dataTime 'YYYY-MM-DD HH:00'(01~24, 자정 '24:00') → 'YYYY-MM-DD HH'
// - 쪽 사이 같은 dataTime은 처음 것만 남기고(duplicates), so2Flag가 null이 아니면 제외하고 센다(결정 G ①)
// - 오래된 순으로 정렬. resultCode ≠ "00"·0건은 던지지 않고 경고만(PRD 13장 — 다른 측정소는 계속)
// 반환 { rows, flagged, flagCounts: { 플래그값: 개수 }, duplicates, warnings: string[] }
export function parseAkHistory(jsonOrPages, requestedName) {
  const pages = pagesOf(jsonOrPages);
  const warnings = [];
  const byTime = new Map();
  let duplicates = 0;
  pages.forEach((page, i) => {
    const h = headerOf(page);
    const tag = pageLabel(i, pages.length);
    if (!h || h.resultCode !== API_OK) {
      warnings.push(`${tag}${requestedName} 응답 오류 — 결과 코드 ${h?.resultCode ?? '없음'} ${h?.resultMsg ?? ''}`.trim());
      return;
    }
    const items = page.response.body?.items;
    if (!Array.isArray(items)) { warnings.push(`${tag}${requestedName} 응답에 items 배열 없음`); return; }
    for (const it of items) {
      const t = it?.dataTime;
      if (byTime.has(t)) { duplicates++; continue; }
      byTime.set(t, it);
    }
  });
  if (byTime.size === 0 && warnings.length === 0) warnings.push(`${requestedName} 0건`);

  const rows = [];
  const flagCounts = {};
  let flagged = 0;
  for (const it of byTime.values()) {
    if (it.so2Flag != null) {
      flagged++;
      flagCounts[it.so2Flag] = (flagCounts[it.so2Flag] ?? 0) + 1;
      continue;
    }
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}):00$/.exec(it.dataTime ?? '');
    rows.push({
      [AK_COL.time]: m ? `${m[1]} ${m[2]}` : (it.dataTime ?? ''),
      [AK_COL.station]: requestedName,
      [AK_COL.so2]: it.so2Value ?? '',
    });
  }
  sortByKey(rows, (r) => akTimeKey(r[AK_COL.time]));
  return { rows, flagged, flagCounts, duplicates, warnings };
}

// 키 오름차순, 키가 없는(형식 틀린) 행은 뒤로 — 안정 정렬
function sortByKey(rows, keyFn) {
  const k = new Map(rows.map((r) => [r, keyFn(r)]));
  rows.sort((a, b) => {
    const ka = k.get(a), kb = k.get(b);
    if (ka == null || kb == null) return (ka == null) - (kb == null);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

// api-facts 5절 ✅ 응답 필드 → 1차 ASOS_COL (QC 이름은 wdQcflg·wsQcflg — 결정 J)
const ASOS_API_FIELD = { time: 'tm', ws: 'ws', wsQc: 'wsQcflg', wd: 'wd', wdQc: 'wdQcflg', cloud: 'dc10Tca' };

// PRD 8.9.1 · api-facts 5절: ASOS 시간자료 API 응답 쪽(1개 또는 배열) → 1차 ASOS 행 { 일시, 풍속(m/s), … }
// 값은 문자열 그대로(null → 빈 칸). 같은 tm은 처음 것만, tm 오름차순. 풍향 코드가 1차 코드표 밖이면 경고(api-facts: 같은 코드 확인됨)
// 반환 { rows, warnings: string[] } — 오류·0건은 던지지 않고 경고만
export function parseAsosApi(jsonOrPages) {
  const pages = pagesOf(jsonOrPages);
  const warnings = [];
  const byTime = new Map();
  pages.forEach((page, i) => {
    const h = headerOf(page);
    const tag = pageLabel(i, pages.length);
    if (!h || h.resultCode !== API_OK) {
      warnings.push(`${tag}ASOS 응답 오류 — 결과 코드 ${h?.resultCode ?? '없음'} ${h?.resultMsg ?? ''}`.trim());
      return;
    }
    let items = page.response.body?.items?.item ?? [];
    if (!Array.isArray(items)) items = [items];
    for (const it of items) if (!byTime.has(it?.tm)) byTime.set(it?.tm, it);
  });
  if (byTime.size === 0 && warnings.length === 0) warnings.push('ASOS 0건');

  const str = (v) => (v == null ? '' : String(v));
  const rows = [...byTime.values()].map((it) => Object.fromEntries(
    Object.entries(ASOS_API_FIELD).map(([k, f]) => [ASOS_COL[k], str(it[f])]),
  ));
  sortByKey(rows, (r) => asosTimeKey(r[ASOS_COL.time]));
  // F-28b 카드 2번: 풍향 형식이 1차 CSV(16방위 10° 반올림·정온 0)와 다르면 멈춘다 → 개수를 돌려주고 실행 쪽(run-validation.mjs)이 멈춤
  const badWd = rows.filter((r) => r[ASOS_COL.wd] !== '' && decodeWd(r[ASOS_COL.wd]) == null).length;
  if (badWd) warnings.push(`ASOS 풍향 코드가 1차 코드표 밖인 행 ${badWd}개 — 형식이 다르면 멈춘다(F-28b 카드 2번)`);
  return { rows, warnings, badWd };
}

// ---------- 측정소 좌표·원 안 개수 ----------
// api-facts 6절 getMsrstnList ✅: response.body.items[]의 stationName, dmX = 위도, dmY = 경도(문자열)
// 이름으로 찾는다(코드로 묶지 않음 — 238124 야음동/선암동). 없는 이름·좌표 없음 → 오류(도구는 멈춤 표시)
export function stationsFromFixture(stationsJson, names) {
  const byName = new Map((stationsJson?.response?.body?.items ?? []).map((s) => [s.stationName, s]));
  const missing = names.filter((n) => !byName.has(n));
  if (missing.length) throw new Error(`측정소 목록에 없는 이름: ${missing.join(', ')}`);
  return names.map((name) => {
    const s = byName.get(name);
    const lat = Number(s.dmX), lng = Number(s.dmY);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || s.dmX === '' || s.dmY === '') {
      throw new Error(`측정소 좌표 없음: ${name}`);
    }
    return { name, lat, lng, address: s.addr ?? null };
  });
}

// F-28b 결정 T ②: 측정소를 덮는 (가) 원 수 — 판정(zone.js)과 같은 16각형 링(circleRing) + pointInPolygon으로 센다.
// 원 거리(≤ r)로 세면 16각형 변 바깥 약 20m 띠에서 판정과 어긋난다(옛 좌표 부곡동 5 vs 4).
export function countInsideCircles(home, facilitiesJson) {
  let n = 0;
  for (const f of facilitiesJson?.facilities ?? []) {
    for (const s of f.shapes ?? []) {
      if (s.type === 'circle' && pointInPolygon(home, circleRing({ lat: s.lat, lng: s.lng }, s.r_km))) n++;
    }
  }
  return n;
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
// 한 시간의 허용각 — 태양고도 → 안정도 → halfAngle. reproduceHour와 F-28c 조합 캐시가 같이 쓴다
export function hourPhi({ home, row, cfg, mode, offset = 0 }) {
  let pg = null;
  if (mode !== 'v0.4') {
    const solarElevDeg = solarElevation(home.lat, home.lng, keyToDate(row.key));
    pg = pgClass({ wsd: row.ws, solarElevDeg, sky: row.sky });
  }
  const c = offset ? withOffset(cfg, offset) : cfg;
  return { h: halfAngle(row.ws, pg, c), pg };
}

export function reproduceHour({ home, row, facilities, cfg, mode, offset = 0, radiusKm }) {
  const { h, pg } = hourPhi({ home, row, cfg, mode, offset });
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
  const c = newCounts();
  for (const h of hours) addCount(c, h.grade, h.high);
  c.n = hours.length;
  return finishTable(c, minHours);
}

// 등급별 개수 — gradeTable과 F-28c 조합 계산이 같이 쓴다(시간 객체를 만들지 않고 셈)
function newCounts() {
  return { rows: Object.fromEntries(GRADES.map((g) => [g, { n: 0, high: 0 }])), n: 0 };
}
function addCount(c, grade, high) {
  c.n++;
  const r = c.rows[grade];
  if (!r) return;
  r.n++;
  if (high) r.high++;
}
// 개수 → 등급표(비율·구분력). 30시간 미만 칸은 비율 null
function finishTable(c, minHours = MIN_GRADE_HOURS) {
  const rows = Object.fromEntries(GRADES.map((g) => {
    const r = c.rows[g];
    return [g, { n: r.n, high: r.high, share: r.n >= minHours ? r.high / r.n : null }];
  }));
  const hi = rows['높음'].share, lo = rows['낮음'].share;
  const discrimination = hi != null && lo != null && lo > 0 ? hi / lo : null;
  return { rows, n: c.n, discrimination };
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

// PRD 8.9.3 기대 "높음 > 보통 > 낮음" — 비율이 있는 칸끼리 내림차순인지
// F-28 결정 E-1 · F-28b 결정 X ②: '높음'·'낮음' 둘 다 비율이 있어야 기대를 확인할 수 있다. 하나라도 없으면 null(판단 불가)
// '보통'만 비율이 없으면 높음·낮음 두 칸으로 판정한다
export function orderHolds(table) {
  if (table.rows['높음'].share == null || table.rows['낮음'].share == null) return null;
  const s = GRADES.map((g) => table.rows[g].share).filter((v) => v != null);
  return s.every((v, i) => i === 0 || s[i - 1] > v);
}

// 순서가 깨진 첫 칸 쌍 — 예: '보통 ≥ 높음' (결정 AA 예외 표시)
function brokenPair(table) {
  const s = GRADES.filter((g) => table.rows[g].share != null);
  for (let i = 1; i < s.length; i++) {
    if (table.rows[s[i - 1]].share <= table.rows[s[i]].share) return `${s[i]} ≥ ${s[i - 1]}`;
  }
  return null;
}

// 판단 불가 이유 — '높음'·'낮음' 중 비율이 없는 칸의 시간 수 (결정 AA)
function undeterminedReason(table, minHours = MIN_GRADE_HOURS) {
  return ['높음', '낮음'].filter((g) => table.rows[g].share == null)
    .map((g) => (table.rows[g].n === 0 ? `'${g}' 0시간` : `'${g}' ${table.rows[g].n}시간(${minHours}시간 미만)`))
    .join('·');
}

const orderLabel = (v) => (v == null ? '판단 불가' : v ? '지켜짐' : '안 지켜짐');

// PRD 8.9.5 결과가 기대와 다를 때 쓸 원인 후보 ①~④
export const WEAK_CAUSES = [
  'ASOS 1개 지점이 산단의 바람을 대표하지 못함(해풍 [S36])',
  'SO₂에 선박·도로 배출이 섞임',
  '배출 수준을 뺀 검증',
  '위치 근사(PRD 8.8)',
];
const WEAK_TEXT = '검증 결과 구분력이 약함';

// F-28b 결정 AA · PRD 8.9.5: 결론을 숫자 문장으로 쓴다(판단 가능 수·지켜진 수·예외·합산 구분력·판단 불가와 이유)
// "구분력이 약함"은 ① 합산 순서가 지켜지지 않을 때(판단 불가 포함) ② 판단 가능한 측정소의 과반이 안 지켜질 때 ③ 판단 가능한 곳이 없을 때만 붙인다
// 입력: { stations: [{ name, all: 등급표, orderHolds? }], pooled: { all: 등급표, orderHolds? } }
// orderHolds를 주면 그대로 쓴다(표의 "순서" 열과 같게 — 반올림 전 표로 계산한 값, reviewer 검토 2-1). 없으면 all로 계산
export function discriminationVerdict({ stations, pooled }) {
  const holdsOf = (x) => (x.orderHolds !== undefined ? x.orderHolds : orderHolds(x.all));
  const judged = stations.map((s) => ({ name: s.name, all: s.all, holds: holdsOf(s) }));
  const ok = judged.filter((s) => s.holds === true);
  const bad = judged.filter((s) => s.holds === false);
  const und = judged.filter((s) => s.holds == null);
  const judgeable = ok.length + bad.length;
  const exceptions = bad.map((s) => ({ name: s.name, pair: brokenPair(s.all) }));
  const undetermined = und.map((s) => ({ name: s.name, reason: undeterminedReason(s.all) }));
  const pooledHolds = holdsOf(pooled);
  const pooledDisc = pooled.all.discrimination ?? null;
  const weak = pooledHolds !== true || bad.length * 2 > judgeable || judgeable === 0;

  // 판단 불가는 같은 이유끼리 묶는다(나온 순서 유지)
  const groups = [];
  for (const u of undetermined) {
    const g = groups.find((x) => x.reason === u.reason);
    if (g) g.names.push(u.name); else groups.push({ reason: u.reason, names: [u.name] });
  }
  const parts = [
    `측정소 ${stations.length}곳 중 판단 가능 ${judgeable}곳, 그중 순서 지켜짐 ${ok.length}곳`
      + (exceptions.length ? `(예외: ${exceptions.map((e) => `${e.name}(${e.pair})`).join(', ')})` : ''),
    `합산 구분력 ${pooledDisc == null ? '—' : pooledDisc.toFixed(2)}, 합산 순서 ${orderLabel(pooledHolds)}`,
  ];
  if (groups.length) parts.push(`판단 불가 ${und.length}곳: ${groups.map((g) => `${g.names.join('·')}(${g.reason})`).join(', ')}`);
  const text = parts.join(' · ') + (weak ? ` → ${WEAK_TEXT}` : '');
  return {
    weak,
    text,
    counts: { stations: stations.length, judgeable, held: ok.length, notHeld: bad.length, undetermined: und.length },
    exceptions,
    undetermined,
    pooled: { discrimination: pooledDisc, orderHolds: pooledHolds },
    causes: weak ? [...WEAK_CAUSES] : [],
  };
}

// F-28b 결정 Z ①: 확정 전 자료(R)의 결론 문장
export const NOT_COMPARABLE_TEXT = '확정 전 자료는 SO₂ 분해능 때문에 이 방법으로 비교 불가';

// 한계 문구 키 → 문장 (PRD 8.6 한계 13·14, 8.8, 8.9.5, F-28·F-28b 카드). insideA는 해당 측정소 이름을 limitLines에서 붙인다
export const LIMIT_TEXT = {
  coordSensitivity: '측정소 좌표를 옛 근사값에서 에어코리아 공식 좌표(airkorea_stations.sample.json)로 바꾸자 덕신리(725m 이동)의 (나)·v0.6 구분력이 2.12 → 1.89, (나)·v0.4는 순서가 뒤집혔다. 결과가 측정소 위치 근사에 민감하다(PRD 8.9.5 원인 ④, F-28b 결정 U).',
  period7m: '측정소 최종확정 자료가 7개월(2025-12~2026-06)뿐이라, 해풍이 잦은 여름(7~8월)이 빠졌다(PRD 8.6 한계 13).',
  facilityList2026: '사업장 위치(facilities.json)·TMS 목록은 2026년 기준이다. 그 전에는 없었거나 문을 닫은 사업장이 있을 수 있다.',
  rUnconfirmed: '측정소 값은 확정 전 자료(실시간 API)다. 확정 과정에서 값이 바뀔 수 있다.',
  rResolution: '실시간 SO₂는 소수 셋째 자리(0.001 ppm)라 P90 근처에 같은 값이 많다. 실제 ≥P90 비율을 함께 본다(F-28b 결정 I).',
  correlation: '상관관계이며 원인을 뜻하지 않는다(PRD 8.6 한계 14).',
  singleAsos: '울산 ASOS 1개 지점의 바람이 산단·측정소의 바람을 대표하지 못할 수 있다(해풍 [S36]).',
  otherSources: '측정소 SO₂에는 선박·도로 등 다른 배출원이 섞인다.',
  noLevel: 'TMS 이력이 없어 배출 수준 점수와 지역 가산을 뺐다(PRD 8.9.3 가정).',
  peakSeason: '남남동(157.5°) CPF 봉우리는 상관관계이며, 계절 영향(계절마다 다른 바람 방향·농도)이 섞였을 수 있다.',
  pointApprox: '(나)는 사업장을 인허가 주소 대표점 1개로 본다. 실제 굴뚝과 수백 m~1km 어긋날 수 있다(PRD 8.8).',
  insideA: '(가)에서 측정소가 사업장 원(반경 1km) 안이면 풍향과 무관하게 높음이 된다(Q-14).',
  wdCode: 'ASOS 풍향은 16방위 코드(10° 반올림 값)를 16방위 중심각으로 되돌려 썼다.',
  pooledP90Mix: '합산 표의 비율은 측정소마다 다른 P90으로 정한 고농도 여부를 섞은 것이다. 등급별 시간이 측정소마다 크게 달라 한 측정소가 합산을 좌우할 수 있다(F-28 결정 B).',
  p90Basis: 'P90은 바람 조건으로 빼기 전 유효 SO₂ 전체로 정했고, 등급표 비율은 정온·결측·QC 등을 뺀 시간으로 셌다. 그래서 등급표 전체의 고농도 비율이 정확히 10%가 아니다.',
};

// 결과의 한계 키 → 문장 목록. insideA에는 insideCircles > 0인 측정소 이름을 붙인다(측정소 이름 상수 없음)
export function limitLines(r) {
  const inside = (r.stations ?? []).filter((s) => s.insideCircles > 0).map((s) => s.name);
  return (r.limits ?? []).map((k) => (k === 'insideA' && inside.length
    ? `${LIMIT_TEXT.insideA} 해당: ${inside.join('·')}.`
    : LIMIT_TEXT[k]));
}

// ---------- 전체 실행 (PRD 8.9.2~8.9.4) ----------
// F-28b 자료 묶음(보고서 0절). 계산 규칙은 같고 입력·표시만 다르다
const BATCHES = {
  'final-7m': {
    confirmed: true, comparable: true, split: 'month', yearly: false, limits: ['period7m', 'coordSensitivity'],
    pollutant: 'SO₂ 시간값(에어코리아 최종확정)',
    role: '보정 후보',
    adoptedNote: '결정 A② 보정하지 않음 — 표본 부족',
  },
  'L-3y': {
    confirmed: true, comparable: true, split: 'month', yearly: true, limits: ['facilityList2026', 'peakSeason'],
    pollutant: 'SO₂ 시간값(에어코리아 최종확정, 연도별 파일)',
    role: '보정 후보',
    adoptedNote: '채택하지 않음 — 채택은 사람이 config/rules.json에서 한다',
  },
  'R-90d': {
    confirmed: false, comparable: false, split: 'day', yearly: false, limits: ['facilityList2026', 'rUnconfirmed', 'rResolution'],
    pollutant: 'SO₂ 시간값(에어코리아 실시간 API, 확정 전)',
    role: '결과로만 보고(보정 근거 아님)',
    adoptedNote: '결과로만 보고(보정 근거 아님) — 보정 후보는 확정자료(L)로만 고른다(결정 M ①)',
  },
};
const BASE_RUN_IDS = ['a-v0.4', 'a-v0.6', 'b-v0.4', 'b-v0.6'];
const splitUnit = (split) => (split === 'day' ? '날' : '달');

// period { from, to }: 측정 구간 시작 날짜('YYYY-MM-DD')의 앞부분과 비교 — 'YYYY-MM'·'YYYY-MM-DD' 모두 됨(양 끝 포함)
function inPeriod(key, period) {
  const d = periodDay(key);
  if (d == null) return false;
  if (period.from && d.slice(0, period.from.length) < period.from) return false;
  if (period.to && d.slice(0, period.to.length) > period.to) return false;
  return true;
}

// 측정소 하나의 시간 행 준비 — 전체 P90·병합·짝/홀·연도별 P90. runValidationRows와 F-28c 조합 계산이 같이 쓴다
// F-28b 결정 K ①: 연도별 고농도 기준 = 그 해 그 측정소 P90
function prepareStation({ asos, ak, name, split, yearly }) {
  const p = p90(so2Values(ak, name));
  const merged = mergeRows(asos, ak, name);
  const rows = merged.rows.map((r) => ({ ...r, high: p != null && r.so2 >= p.threshold, even: isEvenPart(r.key, split) }));
  const yearP90 = {};
  if (yearly) {
    const byYear = {};
    for (const a of ak) {
      if (a[AK_COL.station] !== name) continue;
      const k = akTimeKey(a[AK_COL.time]);
      const v = toNum(a[AK_COL.so2]);
      if (k == null || v == null) continue;
      (byYear[periodYear(k)] ??= []).push(v);
    }
    for (const [y, vs] of Object.entries(byYear)) yearP90[y] = p90(vs);
  }
  return { p, merged, rows, yearP90 };
}

// 화면(tools/validate.js)과 Node 실행이 같은 함수를 쓴다. 입력은 1차 열 이름 행 배열(파서 결과)
// stations: [{ name, lat, lng }] — 좌표는 입력으로만 받는다(fixture에서 찾기는 stationsFromFixture). insideCircles는 여기서 계산
// tick: 브라우저가 멈추지 않게 가끔 양보하는 비동기 함수. akFlagged: { 측정소명: so2Flag 제외 수 }(R, 표시만)
export async function runValidationRows({
  asosRows, akRows, facilitiesJson, rulesCfg, stations, radiusKm, offsets,
  generatedAt, onProgress = () => {}, tick = async () => {},
  batch = 'final-7m', confirmed, split, period, yearly, akFlagged,
}) {
  const B = BATCHES[batch];
  if (!B) throw new Error(`알 수 없는 묶음: ${batch}`);
  const sp = split ?? B.split;
  const isConfirmed = confirmed ?? B.confirmed;
  const withYearly = yearly ?? B.yearly;
  const unit = splitUnit(sp);

  const asos = asosRows;
  const ak = period ? akRows.filter((a) => { const k = akTimeKey(a[AK_COL.time]); return k != null && inPeriod(k, period); }) : akRows;
  const fac = { a: buildFacilities(facilitiesJson, 'a'), b: buildFacilities(facilitiesJson, 'b') };
  const cfg = { sigmaYRatio: rulesCfg.sigmaYRatio, windUncertDeg: rulesCfg.windUncertDeg, phiMin: rulesCfg.phiMin };
  const runs = [
    { id: 'a-v0.4', shape: 'a', mode: 'v0.4', offset: 0 },
    { id: 'a-v0.6', shape: 'a', mode: 'v0.6', offset: 0 },
    { id: 'b-v0.4', shape: 'b', mode: 'v0.4', offset: 0 },
    { id: 'b-v0.6', shape: 'b', mode: 'v0.6', offset: 0 },
    ...offsets.map((o) => ({ id: `b-off${o}`, shape: 'b', mode: 'v0.6', offset: o })),
  ];

  // 기간: 고른 측정소 자료의 키(측정 구간 시작 기준 달), 실제 첫·마지막 키
  const names = new Set(stations.map((s) => s.name));
  const keys = ak.filter((a) => names.has(a[AK_COL.station])).map((a) => akTimeKey(a[AK_COL.time])).filter(Boolean).sort();
  const months = [...new Set(keys.map(periodMonth))].sort();

  const pooled = Object.fromEntries(runs.map((r) => [r.id, []])); // 측정소 합산 시간 목록
  const pooledYear = {}; // 연도 → 실행 id → 시간 목록(그 해 P90 기준 high)
  const out = [];
  const totalWork = stations.length * runs.length;
  let done = 0;

  for (const st of stations) {
    const home = { lat: st.lat, lng: st.lng };
    const { p, merged, rows, yearP90 } = prepareStation({ asos, ak, name: st.name, split: sp, yearly: withYearly });
    const bins = p ? cpf(rows.map((r) => ({ wd: r.wd, ws: r.ws, c: r.so2 })), { threshold: p.threshold }) : [];
    const sources = {};
    const classes = {};
    const stKeys = keys.length ? ak.filter((a) => a[AK_COL.station] === st.name).map((a) => akTimeKey(a[AK_COL.time])).filter(Boolean).sort() : [];

    const yearHours = {}; // 연도 → 실행 id → 시간 목록

    const tables = {};
    for (const run of runs) {
      onProgress({ station: st.name, run: run.id, fraction: done / totalWork });
      const hours = [];
      const keepYear = withYearly && BASE_RUN_IDS.includes(run.id);
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const res = reproduceHour({ home, row: r, facilities: fac[run.shape], cfg, mode: run.mode, offset: run.offset, radiusKm });
        hours.push({ grade: res.grade, high: r.high, even: r.even });
        if (keepYear) {
          const y = periodYear(r.key);
          const yp = yearP90[y];
          ((yearHours[y] ??= {})[run.id] ??= []).push({ grade: res.grade, high: yp != null && r.so2 >= yp.threshold });
        }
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

    const s = {
      name: st.name, lat: st.lat, lng: st.lng, insideCircles: countInsideCircles(home, facilitiesJson),
      so2: p && { p90Ppm: p.threshold, shareAtOrAbove: round(p.share), n: p.n },
      totalHours: merged.total, usedHours: rows.length, excluded: merged.excluded,
      phiSources: sources, stabilityClasses: classes,
      cpf: bins.map((b) => ({ centerDeg: b.centerDeg, n: b.n, cpf: round(b.cpf) })),
      peak: peakHalfWidth(bins),
      facilityBearingsDeg: facilityBearings(home, facilitiesJson, radiusKm)
        .map((f) => ({ deg: round(f.bearingDeg, 1), km: round(f.distanceKm, 2) })),
      tables,
    };
    if (stKeys.length) { s.firstKey = stKeys[0]; s.lastKey = stKeys.at(-1); }
    if (akFlagged && st.name in akFlagged) s.flaggedHours = akFlagged[st.name];
    if (withYearly) {
      s.yearly = {};
      for (const y of Object.keys(yearHours).sort()) {
        const yp = yearP90[y];
        s.yearly[y] = {
          so2: yp && { p90Ppm: yp.threshold, shareAtOrAbove: round(yp.share), n: yp.n },
          tables: Object.fromEntries(Object.entries(yearHours[y]).map(([id, h]) => {
            const t = gradeTable(h);
            ((pooledYear[y] ??= {})[id] ??= []).push(...h);
            return [id, { all: roundTable(t), orderHolds: orderHolds(t) }];
          })),
        };
      }
    }
    out.push(s);
  }

  // 보정 후보 — (나)·측정소 합산으로 고른다(F-28 결정 5 A). 채택은 하지 않는다(결정 E-2 — 사람이 config/rules.json에서)
  const tablesOf = (h) => ({ all: gradeTable(h), even: gradeTable(h.filter((x) => x.even)), odd: gradeTable(h.filter((x) => !x.even)) });
  const candidates = offsets.map((o) => {
    const t = tablesOf(pooled[`b-off${o}`]);
    return { offset: o, windUncertDeg: withOffset(cfg, o).windUncertDeg.map((b) => b.deg), even: t.even, odd: t.odd, oddOrderHolds: orderHolds(t.odd) };
  });
  const best = pickOffset(candidates);
  const pooledOut = Object.fromEntries(BASE_RUN_IDS.map((id) => {
    const t = tablesOf(pooled[id]);
    return [id, { all: roundTable(t.all), orderHolds: orderHolds(t.all), even: roundTable(t.even), odd: roundTable(t.odd) }];
  }));

  // PRD 8.9.5 · 결정 AA: 주 지표 (나)·v0.6의 측정소별·합산 표로 결론 문장
  const verdict = discriminationVerdict({
    stations: out.map((s) => ({ name: s.name, all: s.tables['b-v0.6'].all, orderHolds: s.tables['b-v0.6'].orderHolds })),
    pooled: { all: pooledOut['b-v0.6'].all, orderHolds: pooledOut['b-v0.6'].orderHolds },
  });

  // 결과 맨 위 표시 — R은 "최근 90일"이 아니라 실제 첫~마지막 시각(사람 결정)
  const firstKey = keys[0] ?? null, lastKey = keys.at(-1) ?? null;
  const periodLabel = sp === 'day'
    ? `${firstKey} ~ ${lastKey}`
    : `${months.length}개월(${months[0]}~${months.at(-1)}) 기준`;
  let periodText;
  if (sp === 'day') periodText = `${firstKey} ~ ${lastKey}`;
  else {
    const late = out.filter((s) => s.firstKey && periodMonth(s.firstKey) > months[0]).map((s) => `${s.name} ${periodMonth(s.firstKey)}~`);
    periodText = `${months[0]}~${months.at(-1)}${late.length ? `(${late.join(', ')})` : ''}`;
  }
  const headline = `${isConfirmed ? '확정자료' : '확정 전 자료(실시간 API)'} · ${periodText} · 측정소 ${stations.length}곳`;

  const limits = [
    ...B.limits, 'correlation', 'singleAsos', 'otherSources', 'noLevel', 'pointApprox',
    ...(out.some((s) => s.insideCircles > 0) ? ['insideA'] : []),
    'wdCode', 'pooledP90Mix', 'p90Basis',
  ];

  onProgress({ fraction: 1 });
  const result = {
    version: 2,
    generatedAt,
    batch: { id: batch, confirmed: isConfirmed, split: sp, headline },
    note: '상관관계이며 원인을 뜻하지 않음',
    period: { from: months[0], to: months.at(-1), months: months.length, label: periodLabel, firstKey, lastKey },
    method: {
      pollutant: B.pollutant, wind: '울산 ASOS(지점 152) 시간자료',
      binDeg: BIN_DEG_16, gradeMinHours: MIN_GRADE_HOURS,
      p90: '측정소별 유효 SO₂ 전체, 오름차순 v[floor(0.9n)], ≥ 처리',
      radiusKm, home: '측정소 좌표 = 집', levelPct: null, regionalBonus: 'none',
      shapes: { a: '원 r 1km(facilities.json 그대로)', b: '같은 중심, r 0(점) — 주 지표' },
      split: sp === 'day'
        ? '짝수 날로 선택, 홀수 날로 확인 (날 = 측정 구간 시작 시각 기준)'
        : '짝수 달로 선택, 홀수 달로 확인 (달 = 측정 구간 시작 시각 기준)',
      excludes: '정온(ws < 0.5)·결측·QC(빈칸·0 외)·풍향 코드 이상값',
      ...(period ? { periodFilter: { from: period.from ?? null, to: period.to ?? null } } : {}),
      ...(withYearly ? { yearly: '연도 = 측정 구간 시작 기준, 연도별 고농도 기준 = 그 해 그 측정소 P90(결정 K ①), 시간 판정은 전체 실행 결과를 연도로 거름' } : {}),
    },
    stations: out,
    pooled: pooledOut,
    calibration: {
      basis: `(나)·측정소 ${stations.length}곳 합산 구분력, 짝수 ${unit} 최대 → 홀수 ${unit} 확인. 동점이면 오프셋 0에 가까운 쪽`,
      role: B.role,
      initialWindUncertDeg: cfg.windUncertDeg.map((b) => b.deg),
      candidates: candidates.map((c) => ({
        offset: c.offset, windUncertDeg: c.windUncertDeg,
        even: roundTable(c.even), odd: roundTable(c.odd), oddOrderHolds: c.oddOrderHolds,
      })),
      chosenOffset: best ? best.offset : null, // 규칙상 선택(PRD 8.9.4) — 채택값이 아님
      adopted: null,                            // 채택값 — 항상 null. 채택은 사람이 config/rules.json에서 한다
      adoptedNote: B.adoptedNote,
      appliedToRules: false,
    },
    // 결정 Z ①: 비교 불가 묶음(R)은 결론을 비교 불가 문장으로 하고, 숫자 문장은 detail에 참고로 남긴다
    // reviewer 검토 2-2: 비교 불가면 "약함"을 판정하지 않는다(weak null·원인 후보 없음)
    conclusion: B.comparable
      ? { ...verdict, comparable: true, basis: '(나)·v0.6 측정소별 표와 합산 표의 순서' }
      // 결정 AE-1: 참고 숫자 문장에서도 "약함" 꼬리를 뺀다
      : { ...verdict, comparable: false, weak: null, causes: [], text: NOT_COMPARABLE_TEXT, detail: verdict.text.replace(` → ${WEAK_TEXT}`, ''), basis: '(나)·v0.6 측정소별 표와 합산 표의 순서 — 참고(비교 불가)' },
    limits,
  };
  if (withYearly) {
    result.pooledYearly = Object.fromEntries(Object.keys(pooledYear).sort().map((y) => [y, {
      tables: Object.fromEntries(Object.entries(pooledYear[y]).map(([id, h]) => {
        const t = gradeTable(h);
        return [id, { all: roundTable(t), orderHolds: orderHolds(t) }];
      })),
    }]));
  }
  result.limitTexts = limitLines(result);
  return result;
}

// 1차 화면 호출용 — CSV 두 개를 파싱해서 runValidationRows를 부르는 얇은 함수(계산은 같음)
export async function runValidation({ asosText, akText, ...rest }) {
  return runValidationRows({ asosRows: parseCsv(asosText), akRows: parseCsv(akText), ...rest });
}

// ---------- 보고서 (.md) ----------
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const fx = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
const phiLabel = (id) => (id.endsWith('v0.4') ? 'v0.4(폴백)' : 'v0.6(분해)');
const signed = (o) => `${o > 0 ? '+' : ''}${o}°`;

export function reportMarkdown(r) {
  const L = [];
  const batchId = r.batch?.id ?? 'final-7m';
  const unit = splitUnit(r.batch?.split ?? 'month');
  const nSt = r.stations.length;
  L.push(batchId === 'final-7m' ? '# 판정 규칙 실측 검증 결과 (F-28)' : `# 판정 규칙 실측 검증 결과 (F-28b · ${batchId})`, '');
  if (r.batch?.headline) L.push(`- **${r.batch.headline}**`);
  L.push(`- 기간: **${r.period.label}** · 생성 ${r.generatedAt}`);
  L.push(`- ${r.method.pollutant} × ${r.method.wind} · 측정소 좌표 = 집 · 반경 ${r.method.radiusKm}km · 배출 수준·지역 가산 없음`);
  L.push(`- **${r.note}**`);
  const C = r.conclusion;
  const causeText = (c) => c.causes.map((x, i) => `${'①②③④⑤⑥'[i] ?? `${i + 1})`} ${x}`).join(' ');
  if (C) {
    L.push(`- 결론: **${C.text}** (${C.basis})`);
    if (C.comparable === false) L.push('  - CPF·등급표·보정 후보는 아래 부록에 참고로만 둔다(결정 Z ①·AC ②)');
    else if (C.weak) L.push(`  - 원인 후보: ${causeText(C)}`);
  }
  L.push('');
  L.push('## 측정소별 입력', '');
  L.push('| 측정소 | 원 안 | 시간 | 사용 | SO₂결측 | ASOS없음 | 풍속결측 | QC | 정온 | 풍향결측 | 풍향이상 | P90 (ppm) | 실제 ≥P90 |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of r.stations) {
    const e = s.excluded;
    L.push(`| ${s.name} | ${s.insideCircles} | ${s.totalHours} | ${s.usedHours} | ${e.so2Missing} | ${e.noAsos} | ${e.wsMissing} | ${e.qc} | ${e.calm} | ${e.wdMissing} | ${e.wdBad} | ${s.so2?.p90Ppm ?? '—'} | ${pct(s.so2?.shareAtOrAbove)} |`);
  }
  const flagged = r.stations.filter((s) => s.flaggedHours != null);
  if (flagged.length) L.push('', `상태 표시(so2Flag)가 있어 미리 뺀 시간: ${flagged.map((s) => `${s.name} ${s.flaggedHours}`).join(', ')}`);
  // 결정 Z ① · AC ②: 비교 불가 묶음은 CPF·등급표·연도별·보정 후보를 부록으로(모두 P90으로 고농도를 정함). 한계는 끝에서 부록 앞에 끼운다
  let appendixAt = -1;
  if (C?.comparable === false) {
    appendixAt = L.length;
    L.push('', '## 부록 — CPF·등급표·보정 후보 (참고 · 비교 불가)', '', `${NOT_COMPARABLE_TEXT}. 아래 표는 참고로만 둔다.`);
    if (C.detail) L.push('', `참고 숫자: ${C.detail}`);
  }
  L.push('', '## CPF 봉우리 (16방위, 반값 폭)', '', '| 측정소 | 봉우리 방위 | 최대 CPF | 폭 | 범위 |', '|---|---|---|---|---|');
  for (const s of r.stations) {
    const p = s.peak;
    L.push(p ? `| ${s.name} | ${p.centerDeg}° | ${fx(p.maxCpf)} | ${p.widthDeg}° | ${p.fromDeg}° ~ ${p.toDeg}° |` : `| ${s.name} | — | — | — | — |`);
  }
  const gradeRow = (name, label, t, holds) => {
    const g = (k) => `${t.rows[k].n} | ${pct(t.rows[k].share)}`;
    return `| ${name} | ${label} | ${g('높음')} | ${g('보통')} | ${g('낮음')} | ${fx(t.discrimination)} | ${orderLabel(holds)} |`;
  };
  const gradeHead = (first) => [`| ${first} | 허용각 | 높음 시간 | 높음 비율 | 보통 시간 | 보통 비율 | 낮음 시간 | 낮음 비율 | 구분력 | 순서 |`, '|---|---|---|---|---|---|---|---|---|---|'];
  const blocks = [['(나) 점 — 주 지표', ['b-v0.4', 'b-v0.6']], ['(가) 원 r 1km — 앱과 같은 입력', ['a-v0.4', 'a-v0.6']]];
  for (const [label, ids] of blocks) {
    L.push('', `## 규칙 재현 ${label}`, '', ...gradeHead('측정소'));
    const list = [...r.stations.map((s) => [s.name, s.tables]), [`${nSt}곳 합산`, r.pooled]];
    for (const [name, tables] of list) {
      for (const id of ids) L.push(gradeRow(name, phiLabel(id), tables[id].all, tables[id].orderHolds));
    }
  }
  if (r.stations.some((s) => s.yearly)) {
    L.push('', '## 연도별 안정성 ((나)·v0.6, 그 해 P90 기준)', '', ...gradeHead('측정소 · 연도'));
    for (const s of r.stations) {
      for (const [y, v] of Object.entries(s.yearly ?? {})) {
        const t = v.tables['b-v0.6'];
        if (t) L.push(gradeRow(`${s.name} · ${y} (P90 ${v.so2?.p90Ppm ?? '—'})`, phiLabel('b-v0.6'), t.all, t.orderHolds));
      }
    }
    for (const [y, v] of Object.entries(r.pooledYearly ?? {})) {
      const t = v.tables['b-v0.6'];
      if (t) L.push(gradeRow(`${nSt}곳 합산 · ${y}`, phiLabel('b-v0.6'), t.all, t.orderHolds));
    }
  }
  const c = r.calibration;
  L.push('', `## 보정 후보 ((나)·${nSt}곳 합산)`, '', `기준: ${c.basis}`, '');
  if (c.role) L.push(`성격: ${c.role}`, '');
  L.push('구분력 = 높음 비율 ÷ 낮음 비율. 낮음 시간이 적으면 비율이 크게 흔들리므로 시간 수를 함께 본다.', '');
  L.push(`| 오프셋 | windUncertDeg | 짝수 ${unit} 높음 (시간·비율) | 짝수 ${unit} 낮음 (시간·비율) | 짝수 ${unit} 구분력 | 홀수 ${unit} 높음 (시간·비율) | 홀수 ${unit} 낮음 (시간·비율) | 홀수 ${unit} 구분력 | 홀수 ${unit} 순서 |`);
  L.push('|---|---|---|---|---|---|---|---|---|');
  const cell = (t, g) => `${t.rows[g].n} · ${pct(t.rows[g].share)}`;
  for (const k of c.candidates) {
    const mark = k.offset === c.chosenOffset ? ' ◀ 규칙상 선택' : '';
    L.push(`| ${signed(k.offset)}${mark} | ${k.windUncertDeg.join(' / ')} | ${cell(k.even, '높음')} | ${cell(k.even, '낮음')} | ${fx(k.even.discrimination)} | ${cell(k.odd, '높음')} | ${cell(k.odd, '낮음')} | ${fx(k.odd.discrimination)} | ${orderLabel(k.oddOrderHolds)} |`);
  }
  const chosen = c.chosenOffset == null ? '규칙상 선택 없음' : `규칙상 선택 ${signed(c.chosenOffset)}`;
  const adopted = c.adopted == null ? '채택 안 함' : `채택 ${signed(c.adopted)}`;
  L.push('', `**${chosen} — ${adopted}**${c.adoptedNote ? ` (${c.adoptedNote})` : ''}. config/rules.json 반영은 사람이 한다(이 도구는 결과만 보인다).`);
  const limitBlock = ['', '## 한계', '', ...limitLines(r).map((t) => `- ${t}`), ''];
  if (appendixAt >= 0) L.splice(appendixAt, 0, ...limitBlock); // 부록은 맨 끝
  else L.push(...limitBlock);
  return L.join('\n');
}
