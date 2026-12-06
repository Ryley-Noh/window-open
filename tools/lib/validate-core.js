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
// F-28d(사람 12/3) 결과 맨 위 판정 규칙 표시. 거리 구간은 숫자를 다시 쓰지 않고 rules.js SCORE_DEFAULTS에서 만든다(5/10/10 → "5/10")
export const RULE_LABEL = `규칙 v0.8.2(거리 ${[...new Set(SCORE_DEFAULTS.distKm)].join('/')}km)`;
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
  coordSensitivity: '측정소 좌표를 옛 근사값에서 에어코리아 공식 좌표(airkorea_stations.sample.json)로 바꾸자 덕신리(725m 이동)의 (나)·v0.6 구분력이 1.95 → 1.78(v0.8.2 규칙), (나)·v0.4는 순서가 뒤집혔다. 결과가 측정소 위치 근사에 민감하다(PRD 8.9.5 원인 ④, F-28b 결정 U).',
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
  insideA: '(가)에서 측정소가 사업장 원(facilities.json 반경 — A 0.5km(대형 단지 1km)·B 1km) 안이면 풍향과 무관하게 높음이 된다(Q-14).',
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
  const headline = `${isConfirmed ? '확정자료' : '확정 전 자료(실시간 API)'} · ${periodText} · 측정소 ${stations.length}곳 · ${RULE_LABEL}`;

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
      shapes: { a: '원(facilities.json 반경 — A 0.5km(대형 단지 1km)·B 1km)', b: '같은 중심, r 0(점) — 주 지표' },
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
  const blocks = [['(나) 점 — 주 지표', ['b-v0.4', 'b-v0.6']], ['(가) 원(facilities.json 반경 — A 0.5km(대형 단지 1km)·B 1km) — 앱과 같은 입력', ['a-v0.4', 'a-v0.6']]];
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

// ======================================================================
// F-28c 판정 숫자 조합 시험 (L 3년, 조합 80개) — 앱이 쓰는 값은 바꾸지 않는다(채택은 사람이 정함)
// 계산 규칙의 구조는 그대로 두고 E(인접 여유각)·D(거리 구간)·G(등급 경계)만 scoreFacility·gradeOf 선택 인자로 넘긴다
// ======================================================================

// F-28c 카드 "시험할 숫자와 후보". 지금 값은 SCORE_DEFAULTS·GRADE_DEFAULTS에서 찾는다(목록에 반드시 있어야 함)
export const GRID_CANDIDATES = Object.freeze({
  E: [0, 15, 30, 45],
  D: [[2, 5, 10], [3, 7, 10], [4, 8, 10], [5, 10, 10]],
  G: [[5, 2], [5, 3], [6, 3], [6, 4], [7, 4]],
});
// F-28c 2차 시험 — 사람 결정(12/2): E·G만 범위를 한 번 확장하고 D 5/10/10은 유지
export const GRID_CANDIDATES_L2 = Object.freeze({
  E: [30, 45, 60, 75, 90],
  D: [[3, 7, 10], [4, 8, 10], [5, 10, 10]],
  G: [[5, 2], [5, 3], [6, 3], [6, 4], [7, 4]],
});
// F-28c 2차 끝값 규칙 — 카드 "E 90° 또는 G 5/2·7/4가 뽑히면 범위 끝". E 30°는 1차에서 0·15°를 시험했으므로 끝이 아님
// 값: 'both' = 첫 칸·마지막 칸, 'high' = 마지막 칸만, 'low' = 첫 칸만
export const GRID_ENDPOINTS_L2 = Object.freeze({ E: 'high', G: 'both' });
const GRID_MIN_GRADE_SHARE = 0.10; // F-28c 고르기 조건 ② 세 등급이 각각 사용 시간의 10% 이상
const GRID_ODD_GAIN = 1.10;        // F-28c 채택 제안 조건: 홀수 달 합산 구분력 ≥ 지금 값 × 1.10
const GRID_YEAR_FRACTION = 3 / 4;  // F-28c 채택 제안 조건: 연도 4개 중 3개 이상(연도 수 × 3/4 올림)
const GRID_TOP_N = 10;             // F-28c 보고서 상위 10개 조합 표

const AXES = ['E', 'D', 'G'];
const eqArr = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const idxOf = (list, v) => list.findIndex((x) => (Array.isArray(x) ? eqArr(x, v) : x === v));
const comboId = (E, D, G) => `E${E}·D${D.join('/')}·G${G.join('/')}`;
const idxDistance = (a, b) => AXES.reduce((s, k) => s + Math.abs(a[k] - b[k]), 0);

// 지금 값의 후보 목록 칸 번호 — 목록에 없으면 멈춘다
function currentIdx(cand) {
  const cur = { E: SCORE_DEFAULTS.adjacentExtraDeg, D: SCORE_DEFAULTS.distKm, G: [GRADE_DEFAULTS.high, GRADE_DEFAULTS.mid] };
  const idx = Object.fromEntries(AXES.map((k) => [k, idxOf(cand[k], cur[k])]));
  for (const k of AXES) if (idx[k] < 0) throw new Error(`후보 ${k}에 지금 값(${cur[k]})이 없음`);
  return idx;
}

// F-28c 방법 1 — 1단계 캐시. (나) 점 사업장만: 시간마다 φ(v0.6·오프셋 0, hourPhi), 점마다 거리·Δ를 한 번 구한다
// judge와 같은 순서: 반경 필터(shapeDistanceKm ≤ radiusKm) → 점 → 풍하 D = (VEC + 180) mod 360 → Δ. 점이 아닌 도형이면 멈춘다
export function buildGridCache({ home, rows, facilities, cfg, radiusKm }) {
  const dist = [], brg = [];
  for (const f of facilities) {
    if (f.rings.some((ring) => ring.length !== 1)) throw new Error('조합 계산은 (나) 점 사업장만 지원 — 점이 아닌 도형이 들어옴');
    if (shapeDistanceKm(home, f.rings) > radiusKm) continue;
    for (const ring of f.rings) { dist.push(haversineKm(ring[0], home)); brg.push(bearingDeg(ring[0], home)); }
  }
  const nH = rows.length, nP = dist.length;
  const phi = new Float64Array(nH);
  const delta = new Float64Array(nH * nP);
  for (let i = 0; i < nH; i++) {
    const row = rows[i];
    const { h } = hourPhi({ home, row, cfg, mode: 'v0.6' });
    if (!Number.isFinite(h.phi)) throw new Error(`허용각 없음(정온 시간이 섞임?) ${row.key}`);
    phi[i] = h.phi;
    const downwind = (row.wd + 180) % 360;
    for (let j = 0; j < nP; j++) delta[i * nP + j] = angleDiff(brg[j], downwind);
  }
  return { nH, nP, dist: Float64Array.from(dist), phi, delta };
}

// 2단계 — E·D 한 쌍으로 시간별 T = max(S) (judge: 대기정체·측정소 가산 없음, 합산 아님). 점수는 scoreFacility만 계산
function gridTotals(cache, opts) {
  const { nH, nP, dist, phi, delta } = cache;
  const out = new Uint8Array(nH);
  for (let i = 0; i < nH; i++) {
    let m = 0;
    for (let j = 0; j < nP; j++) {
      const t = scoreFacility({ distanceKm: dist[j], deltaDeg: delta[i * nP + j], phi: phi[i], levelPct: null }, opts).total;
      if (t > m) m = t;
    }
    out[i] = m;
  }
  return out;
}

// F-28c 고르기 조건 ①②③. combo/current = { even: 등급표, held: 짝수 달 측정소별 순서 지켜진 수 }
// ① 짝수 달 합산 순서 지켜짐(판단 불가도 탈락) ② 세 등급 시간이 각각 합산의 10% 이상 ③ held ≥ 지금 값
export function gridEligibility(combo, current, { minShare = GRID_MIN_GRADE_SHARE } = {}) {
  const failed = [];
  if (orderHolds(combo.even) !== true) failed.push('①');
  const n = combo.even.n;
  if (!(n > 0) || GRADES.some((g) => combo.even.rows[g].n / n < minShare)) failed.push('②');
  if (combo.held < current.held) failed.push('③');
  return { eligible: failed.length === 0, failed };
}

// F-28c 고르기 — 조건을 지킨 조합 중 짝수 달 합산 구분력 최대. 같으면 지금 값과 후보 칸 차이 합이 작은 쪽, 그것도 같으면 목록 앞
export function pickGrid(combos, current, opts) {
  const failed = {};
  let best = null, bestD = null, bestDist = null;
  for (const c of combos) {
    const e = gridEligibility(c, current, opts);
    failed[c.id] = e.failed;
    const d = c.even.discrimination;
    if (!e.eligible || !Number.isFinite(d)) continue;
    const dist = idxDistance(c.idx, current.idx);
    if (!best || d > bestD || (d === bestD && dist < bestDist)) { best = c; bestD = d; bestDist = dist; }
  }
  return { chosen: best, failed };
}

// F-28c 채택 제안 조건 — ⓐ 끝값이면 "범위 끝 — 유지" ⓑ 홀수 달 합산 구분력 ≥ 지금 값 × 1.10 + 홀수 달 순서 지켜짐
// ⓒ 연도별 합산 구분력(그 해 P90)이 지금 값보다 높은 해 ≥ 연도 수 × 3/4(올림). ⓑⓒ 모두 맞을 때만 "채택 제안"
// lens: 축별 후보 수 { E, D, G }. combo = { id, idx, odd, years: { 연도: 등급표 } }
export function adoptionDecision({ chosen, current, lens, endpointAxes = AXES }) {
  const keep = (reasons, extra = {}) => ({ adopt: false, verdict: '지금 값 유지', reasons, oddRatio: null, yearsHigher: null, yearsNeed: null, endpoints: [], ...extra });
  if (!chosen) return keep(['고르기 조건을 지킨 조합이 없음']);
  if (chosen.id === current.id) return keep(['고른 값이 지금 값']);

  const cd = chosen.odd?.discrimination, bd = current.odd?.discrimination;
  const oddRatio = Number.isFinite(cd) && Number.isFinite(bd) && bd > 0 ? cd / bd : null;
  const oddOk = oddRatio != null && cd >= bd * GRID_ODD_GAIN && orderHolds(chosen.odd) === true;
  const years = Object.keys(current.years ?? {}).sort();
  const higher = years.filter((y) => {
    const c = chosen.years?.[y]?.discrimination, b = current.years[y]?.discrimination;
    return Number.isFinite(c) && Number.isFinite(b) && c > b;
  });
  const yearsNeed = Math.ceil(years.length * GRID_YEAR_FRACTION);
  const yearsOk = years.length > 0 && higher.length >= yearsNeed;
  const info = { oddRatio, yearsHigher: higher.length, yearsNeed, years: years.length };

  // endpointAxes: 축 이름 배열(양쪽 끝) 또는 { 축: 'both'|'low'|'high' }
  const sides = Array.isArray(endpointAxes) ? Object.fromEntries(endpointAxes.map((k) => [k, 'both'])) : endpointAxes;
  const endpoints = Object.entries(sides).filter(([k, side]) =>
    (side !== 'high' && chosen.idx[k] === 0) || (side !== 'low' && chosen.idx[k] === lens[k] - 1)).map(([k]) => k);
  if (endpoints.length) {
    return { ...keep([`${endpoints.join('·')}가 후보 범위의 끝값 — 범위를 넓힐지는 사람이 정함(과적합 경계)`], info), verdict: '범위 끝 — 유지', endpoints };
  }
  const reasons = [];
  if (!oddOk) {
    reasons.push(oddRatio == null ? '홀수 달 구분력을 비교할 수 없음'
      : `홀수 달 구분력이 지금 값의 ${oddRatio.toFixed(2)}배${orderHolds(chosen.odd) === true ? '' : '·홀수 달 순서 안 지켜짐'} (기준 ${GRID_ODD_GAIN.toFixed(2)}배 이상 + 순서)`);
  }
  if (!yearsOk) reasons.push(`연도별로 지금 값보다 높은 해 ${higher.length}/${years.length} (기준 ${yearsNeed}개 이상)`);
  if (reasons.length) return keep(reasons, info);
  return { adopt: true, verdict: '채택 제안', reasons: [`홀수 달 구분력 ${oddRatio.toFixed(2)}배, 연도별 ${higher.length}/${years.length}해 높음`], endpoints: [], ...info };
}

// F-28c 전체 실행 — L 묶음만. 측정소마다 캐시를 만들고 E·D 16쌍 × G 5개를 다시 매겨 합산·측정소별·연도별 표를 만든다
// 지금 값 조합은 runValidationRows의 (나)·v0.6 결과와 같아야 한다(GRID-3)
export async function runGridRows({
  asosRows, akRows, facilitiesJson, rulesCfg, stations, radiusKm, generatedAt, period,
  batch = 'L-3y', candidates = GRID_CANDIDATES, endpointAxes = AXES, onProgress = () => {}, tick = async () => {},
}) {
  if (batch !== 'L-3y') throw new Error(`조합 시험은 L 묶음(L-3y)만 — 받은 묶음: ${batch}`);
  const B = BATCHES[batch];
  const sp = B.split;
  const cand = candidates;
  const curIdx = currentIdx(cand);
  const lens = Object.fromEntries(AXES.map((k) => [k, cand[k].length]));
  const ak = period ? akRows.filter((a) => { const k = akTimeKey(a[AK_COL.time]); return k != null && inPeriod(k, period); }) : akRows;
  const fac = buildFacilities(facilitiesJson, 'b');
  const cfg = { sigmaYRatio: rulesCfg.sigmaYRatio, windUncertDeg: rulesCfg.windUncertDeg, phiMin: rulesCfg.phiMin };

  const names = new Set(stations.map((s) => s.name));
  const keys = ak.filter((a) => names.has(a[AK_COL.station])).map((a) => akTimeKey(a[AK_COL.time])).filter(Boolean).sort();
  const months = [...new Set(keys.map(periodMonth))].sort();

  const combos = [];
  cand.E.forEach((E, ei) => cand.D.forEach((D, di) => cand.G.forEach((G, gi) => combos.push({
    id: comboId(E, D, G), E, D, G, idx: { E: ei, D: di, G: gi },
    acc: { all: newCounts(), even: newCounts(), odd: newCounts(), years: {}, stations: {} },
  }))));
  const at = (ei, di, gi) => combos[(ei * lens.D + di) * lens.G + gi];

  const stOut = [];
  for (const [si, st] of stations.entries()) {
    onProgress({ station: st.name, fraction: si / stations.length });
    const home = { lat: st.lat, lng: st.lng };
    const { rows, yearP90 } = prepareStation({ asos: asosRows, ak, name: st.name, split: sp, yearly: true });
    const years = rows.map((r) => periodYear(r.key));
    const yearHigh = rows.map((r, i) => { const yp = yearP90[years[i]]; return yp != null && r.so2 >= yp.threshold; });
    const cache = buildGridCache({ home, rows, facilities: fac, cfg, radiusKm });
    for (let ei = 0; ei < lens.E; ei++) {
      for (let di = 0; di < lens.D; di++) {
        const totals = gridTotals(cache, { adjacentExtraDeg: cand.E[ei], distKm: cand.D[di] });
        for (let gi = 0; gi < lens.G; gi++) {
          const c = at(ei, di, gi);
          const bounds = { high: cand.G[gi][0], mid: cand.G[gi][1] };
          const s = { all: newCounts(), even: newCounts(), odd: newCounts() };
          for (let i = 0; i < rows.length; i++) {
            const grade = cache.nP === 0 ? '낮음' : gradeOf(totals[i], bounds); // 반경 안 0곳 = noFacility → 낮음
            const r = rows[i];
            const part = r.even ? 'even' : 'odd';
            addCount(c.acc.all, grade, r.high); addCount(c.acc[part], grade, r.high);
            addCount(s.all, grade, r.high); addCount(s[part], grade, r.high);
            addCount((c.acc.years[years[i]] ??= newCounts()), grade, yearHigh[i]);
          }
          c.acc.stations[st.name] = s;
        }
        await tick();
      }
    }
    stOut.push({ name: st.name, usedHours: rows.length });
  }
  onProgress({ fraction: 1 });

  // 개수 → 표. 고르기·채택 판단은 반올림 전 표로 한다(runValidationRows와 같음)
  for (const c of combos) {
    c.all = finishTable(c.acc.all); c.even = finishTable(c.acc.even); c.odd = finishTable(c.acc.odd);
    c.years = Object.fromEntries(Object.keys(c.acc.years).sort().map((y) => [y, finishTable(c.acc.years[y])]));
    c.stationTables = Object.fromEntries(Object.entries(c.acc.stations).map(([n, s]) => [n, {
      all: finishTable(s.all), even: finishTable(s.even), odd: finishTable(s.odd),
    }]));
    const evenHolds = Object.values(c.stationTables).map((t) => orderHolds(t.even));
    c.held = evenHolds.filter((v) => v === true).length;
    c.judgeable = evenHolds.filter((v) => v != null).length;
    delete c.acc;
  }
  const current = at(curIdx.E, curIdx.D, curIdx.G);
  const baselineFailed = gridEligibility(current, current).failed;
  const pick = pickGrid(combos, current);
  const decision = baselineFailed.length
    ? { adopt: false, verdict: '멈춤 — 사람 결정 필요', reasons: [`지금 값 조합이 고르기 조건 ${baselineFailed.join('')}에서 탈락(카드 "확인이 필요한 것")`], endpoints: [] }
    : adoptionDecision({ chosen: pick.chosen, current, lens, endpointAxes });

  // 순위: 조건 통과 → 짝수 달 구분력 내림차순 → 지금 값에 가까운 쪽 → 목록 순서
  const disc = (c) => (Number.isFinite(c.even.discrimination) ? c.even.discrimination : -Infinity);
  const passRank = (c) => (pick.failed[c.id].length === 0 ? 0 : 1);
  const ranking = combos.map((c, i) => ({ c, i }))
    .sort((a, b) => passRank(a.c) - passRank(b.c) || disc(b.c) - disc(a.c)
      || idxDistance(a.c.idx, curIdx) - idxDistance(b.c.idx, curIdx) || a.i - b.i)
    .map(({ c }) => c.id);

  const tableOut = (t) => ({ all: roundTable(t.all), even: roundTable(t.even), odd: roundTable(t.odd), orderHolds: orderHolds(t.all) });
  const shown = [...new Set([current.id, pick.chosen?.id].filter(Boolean))];
  const byId = new Map(combos.map((c) => [c.id, c]));
  const stationsOut = stOut.map((s) => ({
    ...s, tables: Object.fromEntries(shown.map((id) => [id, tableOut(byId.get(id).stationTables[s.name])])),
  }));
  const undetermined = stationsOut
    .filter((s) => orderHolds(current.stationTables[s.name].all) == null)
    .map((s) => `${s.name}(${undeterminedReason(current.stationTables[s.name].all)})`);

  const headline = `L 확정자료 · ${months[0]}~${months.at(-1)} · 측정소 ${stations.length}곳 · 짝수 달로 고름 · 홀수 달·연도별로 확인 · 조합 ${combos.length}개`;
  const pickOut = (c) => (c ? { id: c.id, E: c.E, D: c.D, G: c.G, idx: c.idx } : null);
  return {
    version: 1,
    kind: 'grid',
    generatedAt,
    headline,
    batch: { id: batch, confirmed: true, split: sp },
    note: '상관관계이며 원인을 뜻하지 않음',
    period: { from: months[0] ?? null, to: months.at(-1) ?? null, months: months.length },
    method: {
      shapes: '(나) 사업장 = 같은 중심 점(r 0) — 주 지표',
      phi: 'v0.6 분해(halfAngle), 오프셋 0 고정(F-28b 결정 Y ①)',
      radiusKm, levelPct: null, regionalBonus: 'none', home: '측정소 좌표 = 집',
      cache: '시간 × 측정소 × 사업장 점마다 φ·Δ·거리를 한 번 구하고 E·D마다 scoreFacility, G마다 gradeOf로 다시 매김',
      split: '짝수 달로 고름, 홀수 달로 확인 (달 = 측정 구간 시작 시각 기준)',
      yearly: '연도 = 측정 구간 시작 기준, 고농도 기준 = 그 해 그 측정소 P90(F-28b 결정 K ①)',
      select: `조건 ① 짝수 달 합산 순서 지켜짐 ② 세 등급이 각각 짝수 달 합산 시간의 ${Math.round(GRID_MIN_GRADE_SHARE * 100)}% 이상 ③ 짝수 달 측정소별 순서 지켜진 수 ≥ 지금 값 → 짝수 달 합산 구분력 최대, 같으면 지금 값에 가까운 쪽(후보 칸 차이 합)`,
      adopt: `끝값이 아니고, 홀수 달 합산 구분력 ≥ 지금 값 × ${GRID_ODD_GAIN.toFixed(2)}(순서 지켜짐), 연도별로 지금 값보다 높은 해 ≥ 연도 수 × 3/4`,
    },
    candidates: { E: cand.E, D: cand.D, G: cand.G },
    current: pickOut(current),
    chosen: pickOut(pick.chosen),
    endpointAxes,
    baselineFailed,
    decision,
    adopted: null,          // 채택값 — 항상 null. 채택은 사람이 정한다(카드 "AGENTS.md 3.2와의 관계")
    appliedToRules: false,
    combos: combos.map((c) => ({
      id: c.id, E: c.E, D: c.D, G: c.G, idx: c.idx,
      pooled: { all: roundTable(c.all), even: roundTable(c.even), odd: roundTable(c.odd) },
      orderHolds: { all: orderHolds(c.all), even: orderHolds(c.even), odd: orderHolds(c.odd) },
      years: Object.fromEntries(Object.entries(c.years).map(([y, t]) => [y, { all: roundTable(t), orderHolds: orderHolds(t) }])),
      held: c.held, judgeable: c.judgeable,
      failed: pick.failed[c.id], eligible: pick.failed[c.id].length === 0,
      distance: idxDistance(c.idx, curIdx),
    })),
    ranking,
    oneAtATime: Object.fromEntries(AXES.map((k) => [k, cand[k].map((_, i) => {
      const idx = { ...curIdx, [k]: i };
      return at(idx.E, idx.D, idx.G).id;
    })])),
    stations: stationsOut,
    limits: [
      `같은 L 자료(${months[0]}~${months.at(-1)}, 측정소 ${stations.length}곳) 안에서 짝수 달로 고르고 홀수 달·연도별로 확인한 것이다. 다른 지역·다른 해로 검증한 것이 아니다.`,
      `후보 ${combos.length}개 중 가장 좋은 것을 고르면 우연히 좋아 보이는 조합이 뽑힐 수 있다(과적합). 그래서 홀수 달·연도별 확인과 끝값 규칙을 둔다(PRD 8.9.4).`,
      LIMIT_TEXT.correlation, LIMIT_TEXT.facilityList2026, LIMIT_TEXT.noLevel, LIMIT_TEXT.pointApprox, LIMIT_TEXT.singleAsos,
      ...(undetermined.length ? [`지금 값 기준 판단 불가 측정소: ${undetermined.join(', ')} — 순서를 볼 수 없어 조건 ③에서 세지 않는다.`] : []),
    ],
  };
}

// F-28c 보고서 md (docs/F-28c.grid-L.md). 맨 위에 headline과 결론
export function gridMarkdown(r) {
  const byId = new Map(r.combos.map((c) => [c.id, c]));
  const cur = byId.get(r.current.id);
  const chosen = r.chosen ? byId.get(r.chosen.id) : null;
  const years = Object.keys(cur.years).sort();
  const lab = (c) => `E ${c.E}° · D ${c.D.join('/')}km · G ${c.G.join('/')}`;
  const ord = (v) => (v == null ? '판단 불가' : v ? '지켜짐' : '안 지켜짐');
  const shares = (t) => GRADES.map((g) => pct(t.n ? t.rows[g].n / t.n : null)).join(' / ');
  const cond = (c) => (c.eligible ? '통과' : `탈락 ${c.failed.join('')}`);
  const tag = (c) => [c.id === r.current.id ? '지금 값' : '', chosen && c.id === chosen.id ? '고른 값' : ''].filter(Boolean).join('·');
  const comboRow = (c, first) => `| ${first} | ${lab(c)}${tag(c) ? ` (${tag(c)})` : ''} | ${fx(c.pooled.even.discrimination)} | ${fx(c.pooled.odd.discrimination)} | ${ord(c.orderHolds.even)} / ${ord(c.orderHolds.odd)} | ${shares(c.pooled.even)} | ${years.map((y) => fx(c.years[y]?.all.discrimination)).join(' | ')} | ${c.held}/${c.judgeable} | ${cond(c)} |`;
  const head = `| 순위 | 조합 | 짝수 달 구분력 | 홀수 달 구분력 | 순서(짝/홀) | 높음/보통/낮음 시간 비율(짝) | ${years.join(' | ')} | 지켜진 측정소(짝) | 조건 |`;
  const sep = `|${'---|'.repeat(8 + years.length)}`;
  const D = r.decision;

  const trial = r.combos.length === 75 ? 'L2' : 'L';
  const L = [`# 판정 숫자 조합 시험 결과 (F-28c · ${trial})`, '', `- **${r.headline}**`];
  L.push(`- 결론: **${D.verdict}${chosen && D.adopt ? `: ${lab(chosen)}` : ''}** — ${D.reasons.join('; ')}`);
  L.push(`- 지금 값: ${lab(cur)} · 규칙상 고른 값: ${chosen ? lab(chosen) : '없음'} (채택 아님 — 채택은 사람이 정함)`);
  L.push(`- 생성 ${r.generatedAt} · **${r.note}**`, '');

  L.push('## 방법', '');
  for (const [k, v] of Object.entries(r.method)) L.push(`- ${k}: ${v}`);
  L.push(`- 후보: E ${r.candidates.E.join(', ')}° · D ${r.candidates.D.map((d) => d.join('/')).join(', ')}km · G ${r.candidates.G.map((g) => g.join('/')).join(', ')}`, '');

  L.push(`## 상위 ${GRID_TOP_N}개 조합 (조건 통과, 짝수 달 합산 구분력 순)`, '');
  L.push('연도 열은 그 해 P90 기준 합산 구분력(전체 달).', '', head, sep);
  const top = r.ranking.map((id) => byId.get(id)).filter((c) => c.eligible).slice(0, GRID_TOP_N);
  top.forEach((c, i) => L.push(comboRow(c, i + 1)));
  if (!top.some((c) => c.id === cur.id)) L.push(comboRow(cur, `${r.ranking.indexOf(cur.id) + 1}`));
  const failCount = (m) => r.combos.filter((c) => c.failed.includes(m)).length;
  L.push('', `조건 통과 ${r.combos.filter((c) => c.eligible).length}개 / ${r.combos.length}개 · 탈락(겹침 있음): ① ${failCount('①')}개 · ② ${failCount('②')}개 · ③ ${failCount('③')}개`, '');

  L.push('## 한 가지씩 바꾼 표 (나머지는 지금 값)', '', head.replace('순위', '축'), sep);
  for (const k of AXES) for (const id of r.oneAtATime[k]) L.push(comboRow(byId.get(id), k));
  L.push('');

  L.push('## 측정소별 등급표 — 지금 값 vs 고른 값 (전체 기간, 전체 P90)', '');
  L.push('| 측정소 | | 높음 | 보통 | 낮음 | 구분력 | 순서 |', '|---|---|---|---|---|---|---|');
  const cell = (t, g) => `${t.rows[g].n}h · ${pct(t.rows[g].share)}`;
  for (const s of r.stations) {
    const ids = [[r.current.id, '지금'], ...(chosen && chosen.id !== cur.id ? [[chosen.id, '고른']] : [])];
    for (const [id, t] of ids) {
      const x = s.tables[id];
      L.push(`| ${s.name} | ${t} | ${cell(x.all, '높음')} | ${cell(x.all, '보통')} | ${cell(x.all, '낮음')} | ${fx(x.all.discrimination)} | ${ord(x.orderHolds)} |`);
    }
  }
  L.push('');

  L.push('## 채택 판단', '');
  L.push(`- 판정: **${D.verdict}**`);
  if (D.oddRatio != null) L.push(`- 홀수 달 합산 구분력: 고른 값 ÷ 지금 값 = ${D.oddRatio.toFixed(2)}배 (기준 ${GRID_ODD_GAIN.toFixed(2)}배 이상)`);
  if (D.yearsHigher != null) L.push(`- 연도별로 지금 값보다 높은 해: ${D.yearsHigher}/${D.years} (기준 ${D.yearsNeed}개 이상)`);
  if (D.endpoints?.length) L.push(`- 끝값 축: ${D.endpoints.join('·')}`);
  if (trial === 'L2') L.push('- 2차 끝값 규칙: E·G만 적용(D 5/10/10은 끝값으로 보지 않음)');
  if (r.baselineFailed.length) L.push(`- 지금 값 조합 탈락 조건: ${r.baselineFailed.join('')}`);
  L.push('- 채택값: 없음(adopted null) — 숫자를 실제로 바꾸는 일은 이 카드 밖이며 사람이 정한다', '');

  L.push('## 한계', '', ...r.limits.map((t) => `- ${t}`), '');
  return L.join('\n');
}
