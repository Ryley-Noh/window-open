// PRD 8.9 — 규칙 검증 도구의 순수 함수 (tools/lib/validate-core.js)
// 결정(F-28 보고서, 사람 승인 12/1): 풍향 16방위 복원(1 A), 풍향 0 = 정온 코드(1-1),
// QC 빈칸·0 = 정상(2 A-1), judge 사용(3 A), 달 = 키 − 1시간(4), 합산 구분력·(나)(5 A), 30시간·동점 0 쪽(6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need, CFG_V06 } from './_helpers.mjs';
import { destination } from '../../js/core/geo.js';

const vMod = await load('tools/lib/validate-core.js');
const V = vMod.mod || {};

const ASOS_HEAD = '지점,지점명,일시,풍속(m/s),풍속 QC플래그,풍향(16방위),풍향 QC플래그,전운량(10분위)';
const AK_HEAD = '날짜,시도,측정소명,측정소코드,아황산가스';

test('VAL-1 parseCsv: 헤더 → 객체, 빈칸 유지, CRLF·BOM 처리', need(vMod, 'parseCsv'), () => {
  const text = '﻿a,b,c\r\n1,,x\r\n2,3,\r\n';
  assert.deepEqual(V.parseCsv(text), [{ a: '1', b: '', c: 'x' }, { a: '2', b: '3', c: '' }]);
});

test('VAL-2 akTimeKey: 1~24시 → KST 정시 키(24시 = 다음 날 00:00)', need(vMod, 'akTimeKey'), () => {
  assert.equal(V.akTimeKey('2025-12-31 24'), '2026-01-01 00:00');
  assert.equal(V.akTimeKey('2026-02-28 24'), '2026-03-01 00:00');
  assert.equal(V.akTimeKey('2026-01-01 01'), '2026-01-01 01:00');
  assert.equal(V.akTimeKey('2026-01-01 00'), null);
  assert.equal(V.akTimeKey('2026-01-01 25'), null);
  assert.equal(V.akTimeKey('2026/01/01 01'), null);
});

test('VAL-3 asosTimeKey: 정시만 통과', need(vMod, 'asosTimeKey'), () => {
  assert.equal(V.asosTimeKey('2026-01-01 00:00'), '2026-01-01 00:00');
  assert.equal(V.asosTimeKey('2026-01-01 00:30'), null);
  assert.equal(V.asosTimeKey(''), null);
});

test('VAL-4 toNum: ".0031" → 0.0031, 빈칸·문자 → null', need(vMod, 'toNum'), () => {
  assert.equal(V.toNum('.0031'), 0.0031);
  assert.equal(V.toNum('0'), 0);
  assert.equal(V.toNum(''), null);
  assert.equal(V.toNum('점검중'), null);
  assert.equal(V.toNum(undefined), null);
});

test('VAL-5 decodeWd: 10° 반올림 16방위 → 중심각, 0 = 정온 코드, 목록 밖 → null', need(vMod, 'decodeWd'), () => {
  const pairs = [[20, 22.5], [50, 45], [70, 67.5], [90, 90], [110, 112.5], [140, 135], [160, 157.5], [180, 180],
    [200, 202.5], [230, 225], [250, 247.5], [270, 270], [290, 292.5], [320, 315], [340, 337.5], [360, 0]];
  for (const [raw, deg] of pairs) assert.equal(V.decodeWd(String(raw)), deg, `${raw}`);
  assert.equal(V.decodeWd('0'), 'calm');
  assert.equal(V.decodeWd('45'), null);
  assert.equal(V.decodeWd('230.5'), null);
  assert.equal(V.decodeWd(''), null);
});

test('VAL-5b qcOk: 빈칸·0 = 정상, 그 밖 = 제외', need(vMod, 'qcOk'), () => {
  assert.equal(V.qcOk(''), true);
  assert.equal(V.qcOk(undefined), true);
  assert.equal(V.qcOk('0'), true);
  assert.equal(V.qcOk('1'), false);
  assert.equal(V.qcOk('9'), false);
});

test('VAL-6 skyFromCloud: 0~5 → 1, 6~8 → 3, 9~10 → 4, 빈칸·범위 밖 → null (PRD 8.3 (6-1))', need(vMod, 'skyFromCloud'), () => {
  for (const [raw, sky] of [['0', 1], ['5', 1], ['6', 3], ['8', 3], ['9', 4], ['10', 4]]) assert.equal(V.skyFromCloud(raw), sky, raw);
  for (const raw of ['', '11', '-1', 'x', '5.5']) assert.equal(V.skyFromCloud(raw), null, raw);
});

test('VAL-7 mergeRows: 같은 KST 정시 결합, 제외 사유별 개수', need(vMod, 'parseCsv', 'mergeRows'), () => {
  const asos = V.parseCsv([ASOS_HEAD,
    '152,울산,2026-01-01 00:00,3.0,,230,,7',  // 정상(전날 24시와 결합)
    '152,울산,2026-01-01 01:00,0.3,,0,,0',    // 정온
    '152,울산,2026-01-01 02:00,2.0,1,230,,0', // 풍속 QC
    '152,울산,2026-01-01 03:00,2.0,,0,,0',    // 풍속 ≥ 0.5인데 풍향 0 → 이상값
    '152,울산,2026-01-01 04:00,,,230,,0',     // 풍속 결측
    '152,울산,2026-01-01 05:00,2.0,,,,',      // 풍향 결측, 전운량 빈칸
  ].join('\n'));
  const ak = V.parseCsv([AK_HEAD,
    '2025-12-31 24,울산 남구,부곡동(울산),1,.0031',
    '2026-01-01 01,울산 남구,부곡동(울산),1,.0040',
    '2026-01-01 02,울산 남구,부곡동(울산),1,.0040',
    '2026-01-01 03,울산 남구,부곡동(울산),1,.0040',
    '2026-01-01 04,울산 남구,부곡동(울산),1,.0040',
    '2026-01-01 05,울산 남구,부곡동(울산),1,.0040',
    '2026-01-01 06,울산 남구,부곡동(울산),1,.0040', // ASOS 없음
    '2026-01-01 07,울산 남구,부곡동(울산),1,',      // SO₂ 결측
    '2026-01-01 01,울산 남구,덕신리,1,.0050',        // 다른 측정소
  ].join('\n'));
  const r = V.mergeRows(asos, ak, '부곡동(울산)');
  assert.equal(r.total, 8);
  assert.deepEqual(r.rows, [{ key: '2026-01-01 00:00', wd: 225, ws: 3, sky: 3, so2: 0.0031 }]);
  assert.deepEqual(r.excluded, { timeBad: 0, noAsos: 1, so2Missing: 1, wsMissing: 1, qc: 1, calm: 1, wdBad: 1, wdMissing: 1 });
});

test('VAL-8 p90: 오름차순 v[floor(0.9n)], 동점은 ≥ 처리 + 실제 비율', need(vMod, 'p90'), () => {
  assert.deepEqual(V.p90([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]), { threshold: 10, share: 0.1, n: 10 });
  assert.deepEqual(V.p90([1, 1, 1, 1, 1, 1, 1, 1, 2, 2]), { threshold: 2, share: 0.2, n: 10 });
  assert.equal(V.p90([]), null);
});

test('VAL-9 periodMonth: 측정 구간 시작(키 − 1시간)의 달, 짝수 달 판별', need(vMod, 'periodMonth', 'isEvenMonth'), () => {
  assert.equal(V.periodMonth('2026-07-01 00:00'), '2026-06');
  assert.equal(V.periodMonth('2026-01-01 00:00'), '2025-12');
  assert.equal(V.periodMonth('2026-01-01 01:00'), '2026-01');
  assert.equal(V.isEvenMonth('2025-12'), true);
  assert.equal(V.isEvenMonth('2026-05'), false);
});

// 합성 사업장: 집 북쪽 2km
const HOME = { lat: 35.5, lng: 129.3 };
const north2 = destination(HOME, 0, 2);
const facJson = (rKm, center = north2) => ({ facilities: [
  { tms_name: '가', grade: 'B', shapes: [{ type: 'circle', lat: center.lat, lng: center.lng, r_km: rKm }] },
  { tms_name: '나', grade: 'unknown', shapes: [] },
] });

test('VAL-10a buildFacilities: (가) r 그대로 16각형, (나) r 0 → 점 1개, 이름 없음, 도형 없음 제외', need(vMod, 'buildFacilities'), () => {
  const a = V.buildFacilities(facJson(1), 'a');
  const b = V.buildFacilities(facJson(1), 'b');
  assert.equal(a.length, 1);
  assert.equal(a[0].rings[0].length, 16);
  assert.equal(b[0].rings[0].length, 1);
  assert.equal(a[0].name, null);
  assert.equal(a[0].levelPct, null);
});

test('VAL-10b reproduceHour: 북풍이면 풍하 → 3+3 = 6 높음, 남풍이면 0 낮음 (judge 경유)', need(vMod, 'buildFacilities', 'reproduceHour'), () => {
  const facilities = V.buildFacilities(facJson(1), 'b');
  const base = { home: HOME, facilities, cfg: CFG_V06, radiusKm: 10 };
  const n = V.reproduceHour({ ...base, row: { key: '2026-01-15 12:00', wd: 0, ws: 4, sky: 1 }, mode: 'v0.6' });
  assert.equal(n.total, 6);
  assert.equal(n.grade, '높음');
  assert.equal(n.source, 'v0.6');
  const s = V.reproduceHour({ ...base, row: { key: '2026-01-15 12:00', wd: 180, ws: 4, sky: 1 }, mode: 'v0.6' });
  assert.equal(s.total, 0);
  assert.equal(s.grade, '낮음');
});

test('VAL-10c reproduceHour: v0.4 모드 φ = legacyHalfAngle, 하늘상태 없으면 v0.6도 폴백', need(vMod, 'buildFacilities', 'reproduceHour'), () => {
  const facilities = V.buildFacilities(facJson(0), 'b');
  const base = { home: HOME, facilities, cfg: CFG_V06, radiusKm: 10 };
  assert.equal(V.reproduceHour({ ...base, row: { key: '2026-01-15 12:00', wd: 0, ws: 4, sky: 1 }, mode: 'v0.4' }).phi, 30);
  assert.equal(V.reproduceHour({ ...base, row: { key: '2026-01-15 12:00', wd: 0, ws: 2, sky: 1 }, mode: 'v0.4' }).phi, 45);
  const nosky = V.reproduceHour({ ...base, row: { key: '2026-01-15 12:00', wd: 0, ws: 2, sky: null }, mode: 'v0.6' });
  assert.equal(nosky.source, 'v0.4');
  assert.equal(nosky.phi, 45);
});

test('VAL-10d reproduceHour: 측정소가 원 안이면(가) 풍향 무관 높음(Q-14), (나)는 점이라 풍향을 따른다', need(vMod, 'buildFacilities', 'reproduceHour'), () => {
  const near = destination(HOME, 0, 0.5); // 중심이 집에서 0.5km → r 1km 원 안
  const row = { key: '2026-01-15 12:00', wd: 180, ws: 4, sky: 1 }; // 남풍: 사업장 쪽 바람 아님
  const a = V.reproduceHour({ home: HOME, facilities: V.buildFacilities(facJson(1, near), 'a'), cfg: CFG_V06, radiusKm: 10, row, mode: 'v0.6' });
  const b = V.reproduceHour({ home: HOME, facilities: V.buildFacilities(facJson(1, near), 'b'), cfg: CFG_V06, radiusKm: 10, row, mode: 'v0.6' });
  assert.equal(a.grade, '높음');
  assert.equal(b.grade, '낮음');
});

test('VAL-10e withOffset: windUncertDeg 세 구간에 같은 오프셋, 원본 cfg는 그대로', need(vMod, 'withOffset'), () => {
  const c = V.withOffset(CFG_V06, -15);
  assert.deepEqual(c.windUncertDeg.map((b) => b.deg), [13, 29, 44]);
  assert.deepEqual(c.windUncertDeg.map((b) => b.minWs), [3, 1, 0.5]);
  assert.deepEqual(CFG_V06.windUncertDeg.map((b) => b.deg), [28, 44, 59]);
  assert.equal(c.phiMin, CFG_V06.phiMin);
});

test('VAL-11 gradeTable: 등급별 시간 수·고농도 비율, 30시간 미만 null, 구분력', need(vMod, 'gradeTable'), () => {
  const hours = [
    ...Array.from({ length: 40 }, (_, i) => ({ grade: '높음', high: i < 10 })),  // 25%
    ...Array.from({ length: 20 }, () => ({ grade: '보통', high: true })),        // 20시간 → null
    ...Array.from({ length: 100 }, (_, i) => ({ grade: '낮음', high: i < 5 })), // 5%
  ];
  const t = V.gradeTable(hours);
  assert.deepEqual(t.rows['높음'], { n: 40, high: 10, share: 0.25 });
  assert.deepEqual(t.rows['보통'], { n: 20, high: 20, share: null });
  assert.deepEqual(t.rows['낮음'], { n: 100, high: 5, share: 0.05 });
  assert.equal(t.n, 160);
  assert.ok(Math.abs(t.discrimination - 5) < 1e-9);
  const zeroLow = V.gradeTable([
    ...Array.from({ length: 30 }, () => ({ grade: '높음', high: true })),
    ...Array.from({ length: 30 }, () => ({ grade: '낮음', high: false })),
  ]);
  assert.equal(zeroLow.discrimination, null);
});

test('VAL-12 pickOffset: 짝수 달 구분력 최대, 동점이면 0에 가까운 쪽, 모두 null이면 null', need(vMod, 'pickOffset'), () => {
  const mk = (offset, d) => ({ offset, even: { discrimination: d } });
  assert.equal(V.pickOffset([mk(-5, 2), mk(0, 3), mk(5, 4), mk(10, null)]).offset, 5);
  assert.equal(V.pickOffset([mk(-10, 4), mk(-5, 3), mk(10, 4)]).offset, -10);
  assert.equal(V.pickOffset([mk(-5, 4), mk(5, 4), mk(15, 1)]).offset, -5); // |−5| = |5| → 목록에서 먼저 나온 후보
  assert.equal(V.pickOffset([mk(0, null)]), null);
});

test('VAL-13 peakHalfWidth: 최대 칸 + 양옆 CPF ≥ 최대/2 연속 칸, 360° 넘어 이어짐, null에서 끊김', need(vMod, 'peakHalfWidth'), () => {
  const bins = Array.from({ length: 16 }, (_, i) => ({ centerDeg: i * 22.5, n: 50, cpf: 0.05 }));
  bins[0].cpf = 0.4; bins[15].cpf = 0.3; bins[1].cpf = 0.2; bins[14].cpf = 0.1;
  assert.deepEqual(V.peakHalfWidth(bins), { centerDeg: 0, maxCpf: 0.4, widthDeg: 67.5, fromDeg: 337.5, toDeg: 22.5 });
  bins[15].cpf = null;
  assert.equal(V.peakHalfWidth(bins).widthDeg, 45);
  assert.equal(V.peakHalfWidth(bins.map((b) => ({ ...b, cpf: null }))), null);
});

test('VAL-14 orderHolds: 비율 있는 칸끼리 높음 > 보통 > 낮음, 높음·낮음 중 하나라도 비율 없으면 null(판단 불가, 결정 X ②)', need(vMod, 'orderHolds'), () => {
  const t = (h, m, l) => ({ rows: { '높음': { share: h }, '보통': { share: m }, '낮음': { share: l } } });
  assert.equal(V.orderHolds(t(0.2, 0.1, 0.05)), true);
  assert.equal(V.orderHolds(t(0.2, null, 0.05)), true);
  assert.equal(V.orderHolds(t(0.1, 0.05, 0.06)), false);
  assert.equal(V.orderHolds(t(0.1, 0.1, 0.05)), false);
  assert.equal(V.orderHolds(t(0.1, null, null)), null);
});

// ======================================================================
// F-28b — 장기 검증 파서·옵션·연도별·결정 E (VAL-15~32)
// 결정(F-28b 보고서, 사람 승인 12/1): G ① so2Flag ≠ null 제외, H 나누기(L 달 / R 날), K ① 연도별 = 그 해 P90,
// M ① 보정 후보는 L로만, R 기간 표시 = 실제 첫~마지막 시각, Q 대기(1차 재현은 1차 상수 좌표)
// ======================================================================
import { readFileSync, existsSync } from 'node:fs';

const ROOT_URL = new URL('../../', import.meta.url);
const readText = (rel) => readFileSync(new URL(rel, ROOT_URL), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

// fixture: tests/fixtures/airkorea_final_ulsan.sample.csv (L 확정 연도별 파일, 96행)
const FINAL_CSV = readText('tests/fixtures/airkorea_final_ulsan.sample.csv');
// fixture: tests/fixtures/airkorea_rltm_3month.sample.json (R 덕신리 연속 24행, 최신 → 과거) + _empty (0건 응답)
const RLTM = readJson('tests/fixtures/airkorea_rltm_3month.sample.json');
const RLTM_EMPTY = readJson('tests/fixtures/airkorea_rltm_3month_empty.sample.json');
// fixture: tests/fixtures/asos_hourly.sample.json (ASOS API 24행, 2026-06-18 01:00 ~ 06-19 00:00, 정온 8행)
const ASOS_API = readJson('tests/fixtures/asos_hourly.sample.json');
// fixture: tests/fixtures/airkorea_stations.sample.json (getMsrstnList 울산 24곳, dmX = 위도, dmY = 경도)
const STATIONS_FX = readJson('tests/fixtures/airkorea_stations.sample.json');

const clone = (o) => JSON.parse(JSON.stringify(o));
const pad2 = (n) => String(n).padStart(2, '0');
// KST 정시 키 'YYYY-MM-DD HH:00' ↔ 에어코리아 1차 '날짜'('YYYY-MM-DD HH', 01~24). ms = KST 달력값을 UTC로 담은 것
const keyOf = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:00`; };
const akDateOf = (ms) => { // ms = 키(측정 구간 끝)
  const d = new Date(ms);
  if (d.getUTCHours() === 0) { const p = new Date(ms - 86400000); return `${p.getUTCFullYear()}-${pad2(p.getUTCMonth() + 1)}-${pad2(p.getUTCDate())} 24`; }
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}`;
};
// 1차 형식 ASOS 행
const asosRow = (key, ws, wd, cloud = '0', wsQc = '', wdQc = '') => ({
  '일시': key, '풍속(m/s)': ws, '풍속 QC플래그': wsQc, '풍향(16방위)': wd, '풍향 QC플래그': wdQc, '전운량(10분위)': cloud,
});

// 합성 입력: startMs(첫 키)부터 hours 시간. 짝수 번째 시간은 북풍(사업장 쪽 → 높음), 홀수 번째는 남풍(낮음)
function synth({ startMs, hours, station = '가상', so2 = (i) => (i % 10) / 1000 }) {
  const asosRows = [], akRows = [];
  for (let i = 0; i < hours; i++) {
    const ms = startMs + i * 3600000;
    asosRows.push(asosRow(keyOf(ms), '4', i % 2 === 0 ? '360' : '180'));
    akRows.push({ '날짜': akDateOf(ms), '측정소명': station, '아황산가스': String(so2(i)) });
  }
  return { asosRows, akRows };
}
const SYN_ST = [{ name: '가상', lat: HOME.lat, lng: HOME.lng }];
const SYN_RULES = { ...CFG_V06, version: 'test' };
const synRun = (input, opts = {}) => V.runValidationRows({
  ...input, facilitiesJson: facJson(1), rulesCfg: SYN_RULES, stations: SYN_ST,
  radiusKm: 10, offsets: [0, 5], generatedAt: 'test', ...opts,
});

// ---------- L 확정 연도별 파일 ----------
test('VAL-15 parseAkFinalYear: 확정 파일 → 1차 행 모양(날짜·측정소명·아황산가스), 측정일시 → YYYY-MM-DD HH', need(vMod, 'parseAkFinalYear'), () => {
  const rows = V.parseAkFinalYear(FINAL_CSV);
  assert.equal(rows.length, 96);
  assert.deepEqual(rows[0], { '날짜': '2023-11-30 01', '측정소명': '상남리', '아황산가스': '0.0012' });
  for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ['날짜', '아황산가스', '측정소명'].sort());
  assert.ok(rows.every((r) => V.akTimeKey(r['날짜']) != null), '모든 행이 1차 akTimeKey로 읽힘');
});

test('VAL-16 확정 파일 24시: 2023123124 → 키 2024-01-01 00:00, 달·연도는 측정 구간 시작(2023-12·2023)', need(vMod, 'parseAkFinalYear', 'periodYear'), () => {
  const r = V.parseAkFinalYear(FINAL_CSV).find((x) => x['측정소명'] === '야음동' && x['날짜'] === '2023-12-31 24');
  assert.ok(r, '야음동 2023-12-31 24 행');
  const key = V.akTimeKey(r['날짜']);
  assert.equal(key, '2024-01-01 00:00');
  assert.equal(V.periodMonth(key), '2023-12');
  assert.equal(V.periodYear(key), '2023');
  assert.equal(V.periodYear('2024-01-01 01:00'), '2024');
});

// 확정 fixture의 모든 키에 정상 ASOS 행(북풍 4m/s)을 붙인다
const asosForAk = (akRows) => [...new Set(akRows.map((a) => V.akTimeKey(a['날짜'])))].map((k) => asosRow(k, '4', '360'));

test('VAL-17 확정 파일 결측 빈 칸 → so2 null → "SO₂ 결측"으로 제외', need(vMod, 'parseAkFinalYear', 'mergeRows'), () => {
  const ak = V.parseAkFinalYear(FINAL_CSV);
  const blanks = ak.filter((r) => r['측정소명'] === '상남리' && r['아황산가스'] === '');
  assert.deepEqual(blanks.map((r) => r['날짜']), ['2023-11-30 19', '2023-12-01 15']);
  const m = V.mergeRows(asosForAk(ak), ak, '상남리');
  assert.equal(m.total, 48);
  assert.equal(m.excluded.so2Missing, 2);
  assert.equal(m.rows.length, 46);
});

test('VAL-18 측정소는 이름으로 고름: 코드 238124의 야음동(2023) 행은 선암동으로 들어가지 않음', need(vMod, 'parseAkFinalYear', 'mergeRows', 'so2Values'), () => {
  const ak = V.parseAkFinalYear(FINAL_CSV);
  const asos = asosForAk(ak);
  const s = V.mergeRows(asos, ak, '선암동');
  assert.equal(s.total, 24);
  assert.ok(s.rows.every((r) => r.key >= '2024-01-01 01:00'), '선암동은 2024-01-01 01시부터');
  assert.equal(V.so2Values(ak, '선암동').length, 24);
  assert.equal(V.mergeRows(asos, ak, '야음동').total, 24);
});

// ---------- R 측정소별 실시간 3MONTH ----------
test('VAL-19 parseAkHistory: fixture → 1차 행 모양, 자정 24:00 → 다음 날 00:00 키, "-" 값은 SO₂ 결측', need(vMod, 'parseAkHistory', 'mergeRows'), () => {
  const r = V.parseAkHistory(RLTM, '덕신리');
  assert.equal(r.rows.length, 22);
  assert.deepEqual(r.rows[0], { '날짜': '2026-11-25 14', '측정소명': '덕신리', '아황산가스': '0.002' });
  assert.equal(r.rows.at(-1)['날짜'], '2026-11-26 11');
  const midnight = r.rows.find((x) => x['날짜'] === '2026-11-25 24');
  assert.ok(midnight);
  assert.equal(V.akTimeKey(midnight['날짜']), '2026-11-26 00:00');
  // so2Flag가 null인데 값이 숫자가 아니면 행은 남고, 병합에서 SO₂ 결측으로 빠진다
  const j = clone(RLTM);
  j.response.body.items[0].so2Value = '-';
  const r2 = V.parseAkHistory(j, '덕신리');
  assert.equal(r2.rows.length, 22);
  const asos = r2.rows.map((x) => asosRow(V.akTimeKey(x['날짜']), '4', '360'));
  assert.equal(V.mergeRows(asos, r2.rows, '덕신리').excluded.so2Missing, 1);
});

test('VAL-20 parseAkHistory: so2Flag ≠ null 행은 제외하고 개수·값별 개수를 기록(결정 G ①)', need(vMod, 'parseAkHistory'), () => {
  const r = V.parseAkHistory(RLTM, '덕신리');
  assert.equal(r.flagged, 2);
  assert.deepEqual(r.flagCounts, { '통신장애': 2 });
  assert.ok(!r.rows.some((x) => x['날짜'] === '2026-11-25 12' || x['날짜'] === '2026-11-25 13'));
});

test('VAL-21 parseAkHistory: 요청 이름을 붙임, 여러 쪽 합침·같은 dataTime 중복 제거, 오래된 순', need(vMod, 'parseAkHistory'), () => {
  const p2 = clone(RLTM);
  const extra = { ...clone(RLTM.response.body.items[23]), dataTime: '2026-11-25 11:00', so2Value: '0.004', so2Flag: null };
  p2.response.body.items = [clone(RLTM.response.body.items[0]), clone(RLTM.response.body.items[5]), extra];
  const r = V.parseAkHistory([RLTM, p2], '덕신리');
  assert.equal(r.rows.length, 23);
  assert.equal(r.duplicates, 2);
  assert.deepEqual(r.rows[0], { '날짜': '2026-11-25 11', '측정소명': '덕신리', '아황산가스': '0.004' });
  const keys = r.rows.map((x) => V.akTimeKey(x['날짜']));
  assert.deepEqual(keys, [...keys].sort());
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(r.rows.every((x) => x['측정소명'] === '덕신리'));
});

test('VAL-22 오류·0건 응답 → 빈 배열 + 경고(던지지 않음) — parseAkHistory·parseAsosApi', need(vMod, 'parseAkHistory', 'parseAsosApi'), () => {
  const e1 = V.parseAkHistory(RLTM_EMPTY, '없는측정소');
  assert.deepEqual(e1.rows, []);
  assert.ok(e1.warnings.length >= 1);
  const bad = { response: { header: { resultCode: '30', resultMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' } } };
  const e2 = V.parseAkHistory(bad, '덕신리');
  assert.deepEqual(e2.rows, []);
  assert.ok(e2.warnings.some((w) => w.includes('30')));
  assert.deepEqual(V.parseAkHistory(null, '덕신리').rows, []);
  // 한 쪽만 오류면 나머지 쪽은 쓴다
  const mixed = V.parseAkHistory([bad, RLTM], '덕신리');
  assert.equal(mixed.rows.length, 22);
  assert.ok(mixed.warnings.length >= 1);

  const a1 = V.parseAsosApi(bad);
  assert.deepEqual(a1.rows, []);
  assert.ok(a1.warnings.length >= 1);
  const zero = { response: { header: { resultCode: '00', resultMsg: 'NORMAL_SERVICE' }, body: { totalCount: 0, items: { item: [] } } } };
  const a2 = V.parseAsosApi(zero);
  assert.deepEqual(a2.rows, []);
  assert.ok(a2.warnings.length >= 1);
  assert.deepEqual(V.parseAsosApi(undefined).rows, []);
});

// ---------- ASOS API ----------
test('VAL-23 parseAsosApi: fixture → 1차 ASOS 행(ASOS_COL 이름), tm = 정시 키, 여러 쪽 합침', need(vMod, 'parseAsosApi'), () => {
  const r = V.parseAsosApi(ASOS_API);
  assert.equal(r.rows.length, 24);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.rows[0], asosRow('2026-06-18 01:00', '0.4', '0', '4'));
  assert.equal(r.rows.at(-1)['일시'], '2026-06-19 00:00');
  assert.ok(r.rows.every((x) => V.asosTimeKey(x['일시']) != null));
  // 두 쪽으로 나눠도(겹치는 행 포함, 순서 뒤바뀜) 같은 결과
  const p1 = clone(ASOS_API), p2 = clone(ASOS_API);
  p1.response.body.items.item = ASOS_API.response.body.items.item.slice(0, 13);
  p2.response.body.items.item = ASOS_API.response.body.items.item.slice(12);
  assert.deepEqual(V.parseAsosApi([p2, p1]).rows, r.rows);
});

test('VAL-24 풍향 복원: API wd → decodeWd가 1차 CSV 규칙과 같음(정온 0 = 8행)', need(vMod, 'parseAsosApi', 'decodeWd'), () => {
  const rows = V.parseAsosApi(ASOS_API).rows;
  const dec = rows.map((x) => V.decodeWd(x['풍향(16방위)']));
  assert.equal(dec.filter((d) => d === 'calm').length, 8);
  assert.deepEqual(dec.filter((d) => d !== 'calm'),
    [315, 45, 157.5, 180, 202.5, 157.5, 157.5, 180, 135, 135, 135, 112.5, 157.5, 157.5, 157.5, 337.5]);
  // 정온 코드 행은 모두 풍속 < 0.5
  rows.forEach((x, i) => { if (dec[i] === 'calm') assert.ok(Number(x['풍속(m/s)']) < 0.5); });
});

// F-28b 카드 2번 "풍향 값 형식이 다르면 멈춘다"(reviewer 반드시 고침 3): 코드표 밖 행 수를 badWd로 돌려준다 → 실행 파일이 멈춤
test('VAL-24b parseAsosApi: 코드표 밖 풍향 행 수 badWd (fixture는 0, 바꾼 값은 셈, 빈 칸은 결측이라 세지 않음)', need(vMod, 'parseAsosApi'), () => {
  assert.equal(V.parseAsosApi(ASOS_API).badWd, 0);
  const page = JSON.parse(JSON.stringify(ASOS_API));
  const items = page.response.body.items.item;
  items[0].wd = '225';   // 16방위 중심각 원값(10° 반올림 전) — 형식이 다른 경우
  items[1].wd = '45';
  items[2].wd = '';      // 결측(빈 칸)은 형식 문제가 아님
  assert.equal(V.parseAsosApi(page).badWd, 2);
});

test('VAL-25 QC(wdQcflg·wsQcflg) → qcOk와 같은 판정, dc10Tca → skyFromCloud, null 값 → 빈 칸', need(vMod, 'parseAsosApi', 'qcOk', 'skyFromCloud'), () => {
  const rows = V.parseAsosApi(ASOS_API).rows;
  assert.ok(rows.every((x) => V.qcOk(x['풍향 QC플래그']) && V.qcOk(x['풍속 QC플래그'])));
  const j = clone(ASOS_API);
  const it = j.response.body.items.item;
  it[0].wdQcflg = '1'; it[1].wsQcflg = '9'; it[2].dc10Tca = null; it[3].wd = null;
  const r = V.parseAsosApi(j).rows;
  assert.equal(V.qcOk(r[0]['풍향 QC플래그']), false);
  assert.equal(V.qcOk(r[1]['풍속 QC플래그']), false);
  assert.equal(r[2]['전운량(10분위)'], '');
  assert.equal(r[3]['풍향(16방위)'], '');
  assert.equal(V.skyFromCloud(rows[0]['전운량(10분위)']), 1); // 4
  assert.equal(V.skyFromCloud(rows[4]['전운량(10분위)']), 4); // 10
  assert.equal(V.skyFromCloud(rows[2]['전운량(10분위)']), 3); // 8
});

test('VAL-26 같은 시각 ASOS API 행과 1차 CSV 행의 mergeRows 결과가 완전히 같음', need(vMod, 'parseAsosApi', 'parseCsv', 'mergeRows'), () => {
  const api = V.parseAsosApi(ASOS_API).rows;
  // 1차 포털 CSV 형식(풍속 '.4'처럼 앞 0 없음, QC 빈 칸) — fixture와 같은 값으로 테스트 안에서 만든 문자열
  const csv = V.parseCsv([ASOS_HEAD,
    '152,울산,2026-06-18 01:00,.4,,0,,4',
    '152,울산,2026-06-18 04:00,.6,,320,,7',
    '152,울산,2026-06-18 07:00,.9,,50,,9',
    '152,울산,2026-06-18 09:00,1.3,,160,,8',
    '152,울산,2026-06-18 13:00,3.1,,160,,5',
    '152,울산,2026-06-18 23:00,0,,0,,7',
    '152,울산,2026-06-19 00:00,1.1,,340,,9',
  ].join('\n'));
  const ak = V.parseCsv([AK_HEAD,
    '2026-06-18 01,울산 울주군,덕신리,1,.0031',
    '2026-06-18 04,울산 울주군,덕신리,1,.0040',
    '2026-06-18 07,울산 울주군,덕신리,1,.0041',
    '2026-06-18 09,울산 울주군,덕신리,1,.0042',
    '2026-06-18 13,울산 울주군,덕신리,1,.0043',
    '2026-06-18 23,울산 울주군,덕신리,1,.0044',
    '2026-06-18 24,울산 울주군,덕신리,1,.0045',
  ].join('\n'));
  const fromCsv = V.mergeRows(csv, ak, '덕신리');
  const fromApi = V.mergeRows(api, ak, '덕신리');
  assert.deepEqual(fromApi, fromCsv);
  assert.equal(fromCsv.rows.length, 5);
  assert.equal(fromCsv.excluded.calm, 2);
});

// ---------- 옵션·나누기·연도별 ----------
test('VAL-27 split: day = 측정 구간 시작(키 − 1시간)의 날짜 짝/홀, month는 1차와 같음', need(vMod, 'periodDay', 'isEvenPart', 'runValidationRows'), async () => {
  assert.equal(V.periodDay('2026-11-26 00:00'), '2026-11-25');
  assert.equal(V.periodDay('2026-11-26 01:00'), '2026-11-26');
  assert.equal(V.isEvenPart('2026-11-26 00:00', 'day'), false); // 25일
  assert.equal(V.isEvenPart('2026-11-26 01:00', 'day'), true);
  assert.equal(V.isEvenPart('2026-07-01 00:00', 'month'), true); // 6월(1차 periodMonth 규칙)
  // 2024-01-01 01:00 ~ 01-03 00:00 (48시간): 시작 날짜 1일 24시간(홀), 2일 24시간(짝)
  const input = synth({ startMs: Date.UTC(2024, 0, 1, 1), hours: 48 });
  const d = await synRun(input, { split: 'day', batch: 'R-90d' });
  const t = d.stations[0].tables['b-v0.6'];
  assert.equal(t.even.n, 24);
  assert.equal(t.odd.n, 24);
  assert.match(d.method.split, /날/);
  assert.match(d.calibration.basis, /짝수 날/);
  const m = await synRun(input, { split: 'month' });
  assert.equal(m.stations[0].tables['b-v0.6'].even.n, 0);
  assert.equal(m.stations[0].tables['b-v0.6'].odd.n, 48);
});

test('VAL-28 연도별 표: 시간 판정을 다시 하지 않고 연도로 거름, 그 해 P90 기준(결정 K ①), 연도 합 = 전체', need(vMod, 'runValidationRows', 'p90'), async () => {
  // 2023-12-31 01:00 ~ 2024-01-02 00:00 (48시간): 키 2024-01-01 00:00은 2023년. 2024년 농도가 10배 높다
  const so2 = (i) => (i < 24 ? 1 : 10) * ((i % 10) + 1) / 10000;
  const input = synth({ startMs: Date.UTC(2023, 11, 31, 1), hours: 48, so2 });
  const calls = [];
  const r = await synRun(input, { batch: 'L-3y', onProgress: (p) => calls.push(p) });
  const y = r.stations[0].yearly;
  assert.deepEqual(Object.keys(y).sort(), ['2023', '2024']);
  const vals = (lo, hi) => Array.from({ length: hi - lo }, (_, k) => so2(lo + k));
  assert.equal(y['2023'].so2.p90Ppm, V.p90(vals(0, 24)).threshold);
  assert.equal(y['2024'].so2.p90Ppm, V.p90(vals(24, 48)).threshold);
  for (const id of ['a-v0.4', 'a-v0.6', 'b-v0.4', 'b-v0.6']) {
    const all = r.stations[0].tables[id].all;
    for (const g of ['높음', '보통', '낮음']) {
      assert.equal(y['2023'].tables[id].all.rows[g].n + y['2024'].tables[id].all.rows[g].n, all.rows[g].n, `${id} ${g}`);
    }
    assert.equal(y['2023'].tables[id].all.n + y['2024'].tables[id].all.n, all.n);
  }
  // 그 해 P90 기준이라 2023년에도 고농도 시간이 있다(전체 P90이면 2023년은 0)
  const hi2023 = ['높음', '보통', '낮음'].reduce((s, g) => s + y['2023'].tables['b-v0.6'].all.rows[g].high, 0);
  assert.ok(hi2023 > 0);
  // 합산 연도별 표도 있음
  assert.ok(r.pooledYearly['2023'] && r.pooledYearly['2024']);
  // 진행 호출 수 = 측정소 × 계산 수(기본 4 + 오프셋 2) + 완료 1 → 연도별로 다시 돌지 않음
  assert.equal(calls.length, 1 * (4 + 2) + 1);
  // 1차 묶음(기본)에는 연도별 표를 붙이지 않는다
  const f = await synRun(input);
  assert.equal(f.stations[0].yearly, undefined);
});

const P1_ASOS = 'tools/data/asos_ulsan152_2025-12_2026-11.csv';
const P1_AK = 'tools/data/airkorea_final_2025-12_2026-06.csv';
const p1Ready = existsSync(new URL(P1_ASOS, ROOT_URL)) && existsSync(new URL(P1_AK, ROOT_URL));

// 결정 S(사람 12/2): 1차 저장본(data/validation.json)을 공식 좌표 결과로 다시 저장함 → 회귀 기준도 공식 좌표(fixture).
// 옛 상수 좌표 재현(다른 값 0)은 저장 전에 세 입력 경로(1차 CSV·확정 연도 파일·ASOS API)로 확인하고 tasks/F-28b.report.md에 기록했다.
test('VAL-29 회귀: 1차 입력 + 공식 좌표(fixture)로 runValidationRows → data/validation.json과 같은 수치',
  p1Ready ? need(vMod, 'runValidationRows', 'parseCsv', 'stationsFromFixture') : { skip: `1차 원본 CSV 없음(${P1_ASOS}, ${P1_AK}) — 저장소 제외 자료라 로컬에서만 실행` },
  async () => {
    const expected = readJson('data/validation.json');
    const stations = V.stationsFromFixture(STATIONS_FX, ['부곡동(울산)', '여천동(울산)', '덕신리']);
    const r = await V.runValidationRows({
      asosRows: V.parseCsv(readText(P1_ASOS)), akRows: V.parseCsv(readText(P1_AK)),
      facilitiesJson: readJson('data/facilities.json'), rulesCfg: readJson('config/rules.json'),
      stations, radiusKm: 10, offsets: [-15, -10, -5, 0, 5, 10, 15], generatedAt: 'test', batch: 'final-7m',
    });
    // 저장본은 지금 코드가 만든 것이라 생성 시각만 빼고 모두 같아야 한다
    const { generatedAt: _g1, ...got } = r;
    const { generatedAt: _g2, ...want } = expected;
    assert.deepEqual(JSON.parse(JSON.stringify(got)), want);
    // 결정 T ② 16각형 기준, 공식 좌표: 6/8/0(F-02b 뒤). 보정은 규칙상 0°, 채택 없음(결정 A②)
    assert.deepEqual(r.stations.map((s) => s.insideCircles), [2, 0, 0]); // F-02b(12/5) 5 → 6, F-02c(12/6): A 등급 r 0.5km로 원이 작아져 부곡동 6 → 2·여천동 8 → 0 (저장본 다시 저장, 사람 승인)
    assert.equal(r.calibration.chosenOffset, 0);
    assert.equal(r.calibration.adopted, null);
  });

test('VAL-30 측정소 좌표는 fixture에서 이름으로(dmX = 위도), 없는 이름은 오류, insideCircles는 facilities로 계산, insideA에 이름 상수 없음',
  need(vMod, 'stationsFromFixture', 'countInsideCircles', 'runValidationRows', 'limitLines'), async () => {
    const st = V.stationsFromFixture(STATIONS_FX, ['덕신리', '부곡동(울산)']);
    assert.deepEqual(st.map((s) => [s.name, s.lat, s.lng]), [['덕신리', 35.43445, 129.30651], ['부곡동(울산)', 35.497129, 129.338806]]);
    assert.throws(() => V.stationsFromFixture(STATIONS_FX, ['덕신리', '없는측정소']), /없는측정소/);
    const near = destination(HOME, 0, 0.5);
    assert.equal(V.countInsideCircles(HOME, facJson(1, near)), 1);
    assert.equal(V.countInsideCircles(HOME, facJson(1)), 0); // 중심 2km, r 1km → 밖
    for (const name of ['부곡동', '여천동', '덕신리']) assert.ok(!V.LIMIT_TEXT.insideA.includes(name), `insideA에 ${name}`);
    const input = synth({ startMs: Date.UTC(2024, 0, 1, 1), hours: 24 });
    const inside = await synRun(input, { facilitiesJson: facJson(1, near), stations: [{ name: '가상', lat: HOME.lat, lng: HOME.lng, insideCircles: 99 }] });
    assert.equal(inside.stations[0].insideCircles, 1); // 입력 상수는 쓰지 않음
    assert.ok(inside.limits.includes('insideA'));
    assert.ok(V.limitLines(inside).some((t) => t.includes('가상')));
    const outside = await synRun(input);
    assert.equal(outside.stations[0].insideCircles, 0);
    assert.ok(!outside.limits.includes('insideA'));
  });

test('VAL-31 결정 E: 낮음 칸 없으면 판단 불가, chosenOffset·adopted 분리, "구분력이 약함" 조건, 보고서 열·문구',
  need(vMod, 'orderHolds', 'discriminationVerdict', 'runValidationRows', 'reportMarkdown'), async () => {
    const t = (h, m, l) => ({ rows: { '높음': { share: h }, '보통': { share: m }, '낮음': { share: l } } });
    assert.equal(V.orderHolds(t(0.2, 0.1, null)), null);
    assert.equal(V.orderHolds(t(0.2, 0.1, 0.05)), true);
    // 결정 AA로 입력이 측정소 표 목록으로 바뀜 — "구분력이 약함" 조건은 VAL-34에서 본다
    const tt = (h, m, l, d = null) => ({ n: 0, discrimination: d, rows: { '높음': { n: 100, share: h }, '보통': { n: 100, share: m }, '낮음': { n: 100, share: l } } });
    const weakOne = V.discriminationVerdict({ stations: [{ name: 'A', all: tt(0.1, 0.2, 0.05) }], pooled: { all: tt(0.1, 0.2, 0.05) } });
    assert.ok(weakOne.causes.length >= 4); // PRD 8.9.5 원인 후보 ①~④
    const input = synth({ startMs: Date.UTC(2024, 0, 1, 1), hours: 24 });
    const r = await synRun(input);
    assert.equal(r.calibration.adopted, null);
    assert.ok('chosenOffset' in r.calibration);
    assert.equal(typeof r.calibration.adoptedNote, 'string');
    assert.ok(r.limits.includes('pooledP90Mix'));
    assert.ok(r.limits.includes('p90Basis'));
    assert.equal(typeof r.conclusion.weak, 'boolean');
    const md = V.reportMarkdown(r);
    assert.ok(md.includes('짝수 달 높음') && md.includes('홀수 달 높음'));
    assert.ok(!md.includes('◀ 제안'));
    // 24시간뿐이라 비율이 없음 → 판단 불가 → 약함
    assert.equal(r.conclusion.weak, true);
    assert.ok(md.includes('검증 결과 구분력이 약함'));
    // 규칙상 선택이 있으면 "채택 안 함"으로 적는다
    const md2 = V.reportMarkdown({ ...r, calibration: { ...r.calibration, chosenOffset: 10 } });
    assert.ok(md2.includes('규칙상 선택 +10°') && md2.includes('채택 안 함'));
    const rd = await synRun(input, { split: 'day', batch: 'R-90d' });
    const mdDay = V.reportMarkdown(rd);
    assert.ok(mdDay.includes('짝수 날 높음') && mdDay.includes('홀수 날 높음'));
  });

test('VAL-32 결과 맨 위 표시: batch·confirmed·split·기간 문구, period로 입력 자르기, R은 실제 첫~마지막 시각·보정 근거 아님',
  need(vMod, 'runValidationRows', 'reportMarkdown'), async () => {
    const input = synth({ startMs: Date.UTC(2026, 8, 2, 1), hours: 72 }); // 2026-09-02 01:00 ~ 09-05 00:00
    const r = await synRun(input, { batch: 'R-90d', split: 'day' });
    assert.deepEqual(r.batch, { id: 'R-90d', confirmed: false, split: 'day', headline: r.batch.headline });
    assert.equal(r.period.firstKey, '2026-09-02 01:00');
    assert.equal(r.period.lastKey, '2026-09-05 00:00');
    assert.ok(r.batch.headline.includes('확정 전'));
    assert.ok(r.batch.headline.includes('2026-09-02 01:00') && r.batch.headline.includes('2026-09-05 00:00'));
    assert.ok(!r.batch.headline.includes('90일'));
    assert.match(r.calibration.adoptedNote, /보정 근거 아님/);
    assert.ok(V.reportMarkdown(r).includes(r.batch.headline));
    const L = await synRun(input, { batch: 'L-3y' });
    assert.equal(L.batch.confirmed, true);
    assert.equal(L.batch.split, 'month');
    assert.ok(L.batch.headline.startsWith('확정자료'));
    // period: 측정 구간 시작 날짜로 입력 행을 자른다(9/3 하루 = 24시간)
    const cut = await synRun(input, { batch: 'R-90d', split: 'day', period: { from: '2026-09-03', to: '2026-09-03' } });
    assert.equal(cut.stations[0].totalHours, 24);
    assert.equal(cut.period.firstKey, '2026-09-03 01:00');
    assert.equal(cut.period.lastKey, '2026-09-04 00:00');
    // 기본 묶음은 1차(final-7m, 확정)
    const f = await synRun(input);
    assert.equal(f.batch.id, 'final-7m');
    assert.equal(f.batch.confirmed, true);
  });

// ======================================================================
// F-28b 결정 X·AA·Z·한계(2026-12-02 사람 승인) — VAL-33~35
// X ②: '높음'·'낮음' 둘 다 비율이 있을 때만 순서를 판정한다(PRD 8.9.3 기대 "높음 > 보통 > 낮음")
// AA: 결론을 숫자 문장으로. 합산 순서가 지켜지지 않거나(판단 불가 포함) 판단 가능한 곳의 과반이 안 지켜질 때만 "구분력이 약함"
// Z ①: R은 "확정 전 자료는 SO₂ 분해능 때문에 이 방법으로 비교 불가"로 보고하고 등급표는 부록
// ======================================================================
const T3 = (h, m, l, { n = [100, 100, 100], d = null } = {}) => ({
  n: n[0] + n[1] + n[2], discrimination: d,
  rows: { '높음': { n: n[0], high: 0, share: h }, '보통': { n: n[1], high: 0, share: m }, '낮음': { n: n[2], high: 0, share: l } },
});

test('VAL-33 결정 X: 높음 칸에 비율이 없으면 보통·낮음만으로 "지켜짐"을 내지 않고 판단 불가(null)', need(vMod, 'orderHolds'), () => {
  assert.equal(V.orderHolds(T3(null, 0.15, 0.03)), null);  // L 신정동 모양: 높음 0시간
  assert.equal(V.orderHolds(T3(null, 0.03, 0.15)), null);
  assert.equal(V.orderHolds(T3(0.1, null, null)), null);   // 여천동 모양: 높음만
  assert.equal(V.orderHolds(T3(0.2, null, 0.05)), true);   // 보통 없음은 높음·낮음으로 판정
  assert.equal(V.orderHolds(T3(0.08, 0.14, 0.05)), false); // 대송동 모양: 보통 > 높음
});

test('VAL-34 결정 AA: 결론 문장 = 판단 가능 수·지켜진 수·예외·합산 구분력·판단 불가와 이유, 약함 조건', need(vMod, 'discriminationVerdict'), () => {
  const ok = (name) => ({ name, all: T3(0.2, 0.1, 0.03) });
  const stations = [
    { name: '부곡동(울산)', all: T3(0.1, 0.007, null, { n: [27309, 758, 0] }) },
    { name: '여천동(울산)', all: T3(0.1, null, null, { n: [28000, 0, 0] }) },
    ok('덕신리'), ok('선암동'), ok('상남리'), ok('삼산동'), ok('효문동'),
    { name: '대송동', all: T3(0.084, 0.144, 0.047) },
    { name: '신정동', all: T3(null, 0.156, 0.033, { n: [0, 16291, 11821] }) },
    { name: '약사동', all: T3(null, 0.184, 0.036, { n: [12, 11943, 16084] }) },
  ];
  const v = V.discriminationVerdict({ stations, pooled: { all: T3(0.2, 0.1, 0.044, { d: 4.54 }) } });
  assert.deepEqual(v.counts, { stations: 10, judgeable: 6, held: 5, notHeld: 1, undetermined: 4 });
  assert.deepEqual(v.exceptions, [{ name: '대송동', pair: '보통 ≥ 높음' }]);
  assert.deepEqual(v.undetermined, [
    { name: '부곡동(울산)', reason: "'낮음' 0시간" },
    { name: '여천동(울산)', reason: "'낮음' 0시간" },
    { name: '신정동', reason: "'높음' 0시간" },
    { name: '약사동', reason: "'높음' 12시간(30시간 미만)" },
  ]);
  assert.equal(v.pooled.discrimination, 4.54);
  assert.equal(v.pooled.orderHolds, true);
  assert.equal(v.weak, false); // 합산 지켜짐 + 예외 1/6 → 약함 아님
  for (const s of ['판단 가능 6곳', '지켜짐 5곳', '대송동(보통 ≥ 높음)', '합산 구분력 4.54', '판단 불가 4곳',
    "부곡동(울산)·여천동(울산)('낮음' 0시간)", "신정동('높음' 0시간)", "약사동('높음' 12시간(30시간 미만))"]) {
    assert.ok(v.text.includes(s), `문장에 "${s}" 없음: ${v.text}`);
  }
  assert.ok(!v.text.includes('구분력이 약함'));
  assert.deepEqual(v.causes, []);

  // 합산 순서 안 지켜짐 → 약함
  const w1 = V.discriminationVerdict({ stations, pooled: { all: T3(0.1, 0.2, 0.05, { d: 2 }) } });
  assert.equal(w1.weak, true);
  assert.ok(w1.text.endsWith('검증 결과 구분력이 약함'));
  assert.ok(w1.causes.length >= 4);
  // 합산 판단 불가 → 확인하지 못했으므로 약함
  assert.equal(V.discriminationVerdict({ stations, pooled: { all: T3(null, 0.2, 0.05) } }).weak, true);
  // 판단 가능 4곳 중 2곳 안 지켜짐 = 과반 아님 → 약함 아님 / 3곳 중 2곳 = 과반 → 약함
  const bad = (name) => ({ name, all: T3(0.05, 0.1, 0.2) });
  const P = { all: T3(0.2, 0.1, 0.05, { d: 4 }) };
  assert.equal(V.discriminationVerdict({ stations: [ok('a'), ok('b'), bad('c'), bad('d')], pooled: P }).weak, false);
  assert.equal(V.discriminationVerdict({ stations: [ok('a'), bad('c'), bad('d')], pooled: P }).weak, true);
  // 판단 가능 0곳 → 약함
  assert.equal(V.discriminationVerdict({ stations: [stations[1]], pooled: P }).weak, true);
});

test('VAL-35 결정 Z·AC·AD-2: R은 비교 불가 문장(weak null·원인 후보 없음) + CPF·등급표·보정 후보는 부록, 한계는 부록 앞, L 한계에 남남동 봉우리 계절 영향',
  need(vMod, 'runValidationRows', 'reportMarkdown', 'limitLines'), async () => {
    const NC = '확정 전 자료는 SO₂ 분해능 때문에 이 방법으로 비교 불가';
    const input = synth({ startMs: Date.UTC(2026, 8, 2, 1), hours: 72 });
    const r = await synRun(input, { batch: 'R-90d', split: 'day' });
    assert.equal(r.conclusion.comparable, false);
    assert.equal(r.conclusion.text, NC);
    assert.equal(typeof r.conclusion.detail, 'string'); // 참고용 숫자 문장은 남긴다
    // AE-1(reviewer 검토 3-1): 참고 숫자 문장에도 "구분력이 약함" 꼬리를 붙이지 않는다(AD-2 취지)
    assert.ok(!r.conclusion.detail.includes('구분력이 약함'), `detail에 약함 꼬리: ${r.conclusion.detail}`);
    assert.ok(!r.conclusion.detail.includes('→'));
    // AD-2: 비교 불가 묶음은 "약함"을 판정하지 않는다 — weak만 읽는 화면이 R에 "구분력이 약함"을 보이지 않게
    assert.equal(r.conclusion.weak, null);
    assert.deepEqual(r.conclusion.causes, []);
    const md = V.reportMarkdown(r);
    const appendix = md.indexOf('## 부록');
    assert.ok(appendix > 0);
    assert.ok(md.indexOf(NC) < appendix);
    // AC ②: CPF 봉우리도 P90을 쓰므로 부록으로
    for (const h of ['## CPF 봉우리', '## 규칙 재현', '## 보정 후보']) assert.ok(md.indexOf(h) > appendix, `${h}가 부록 앞에 있음`);
    // 한계는 부록 앞(본문 끝), 입력 요약은 본문
    assert.ok(md.indexOf('## 한계') > 0 && md.indexOf('## 한계') < appendix);
    assert.ok(md.indexOf('## 측정소별 입력') < appendix);
    assert.ok(!md.includes('원인 후보'));
    // 확정자료 묶음은 비교 가능, 부록 없음
    const f = await synRun(input);
    assert.equal(f.conclusion.comparable, true);
    assert.equal(typeof f.conclusion.weak, 'boolean');
    assert.ok(V.reportMarkdown(f).indexOf('## CPF 봉우리') < V.reportMarkdown(f).indexOf('## 한계'));
    assert.equal(f.conclusion.text.includes(NC), false);
    assert.ok(!V.reportMarkdown(f).includes('## 부록'));
    assert.ok(V.reportMarkdown(f).includes(f.conclusion.text)); // 약하지 않아도 결론 문장을 적는다
    // 한계: L에만 남남동 봉우리 계절 영향
    const L = await synRun(input, { batch: 'L-3y' });
    assert.ok(L.limits.includes('peakSeason'));
    assert.ok(V.limitLines(L).some((t) => t.includes('남남동') && t.includes('상관관계') && t.includes('계절')));
    assert.ok(!f.limits.includes('peakSeason'));
  });

test('VAL-36 reviewer 검토 2-1: 결론의 순서 판정은 표의 "순서" 열(반올림 전 표로 계산)과 같다', need(vMod, 'discriminationVerdict', 'runValidationRows'), async () => {
  // [앞부분 — AD-1 회귀 검사] discriminationVerdict가 넘겨받은 orderHolds를 그대로 쓰는지 본다.
  // 반올림하면 같아지는 두 칸(0.10004 vs 0.1) — 표 순서는 지켜짐(true)으로 이미 계산됨
  const near = T3(0.1, 0.1, 0.03);
  const v = V.discriminationVerdict({
    stations: [{ name: 'A', all: near, orderHolds: true }],
    pooled: { all: T3(0.2, 0.1, 0.05, { d: 4 }), orderHolds: true },
  });
  assert.deepEqual(v.counts, { stations: 1, judgeable: 1, held: 1, notHeld: 0, undetermined: 0 });
  assert.equal(v.weak, false);
  // 합산도 넘겨준 orderHolds를 쓴다
  assert.equal(V.discriminationVerdict({ stations: [{ name: 'A', all: near, orderHolds: true }], pooled: { all: near, orderHolds: false } }).weak, true);
  // [뒷부분 — 연결 확인만] 실제 실행: 결론 수 = 측정소 표 (나)·v0.6 순서 열에서 센 수.
  // 합성 자료는 반올림 차이가 나지 않아 AD-1 회귀(반올림 뒤 표로 다시 계산)를 여기서는 잡지 못한다 — 회귀 검사는 앞부분(결정 AE-2)
  const input = synth({ startMs: Date.UTC(2024, 0, 1, 1), hours: 24 * 60 });
  const r = await synRun(input);
  const hs = r.stations.map((s) => s.tables['b-v0.6'].orderHolds);
  assert.equal(r.conclusion.counts.held, hs.filter((h) => h === true).length);
  assert.equal(r.conclusion.counts.notHeld, hs.filter((h) => h === false).length);
  assert.equal(r.conclusion.pooled.orderHolds, r.pooled['b-v0.6'].orderHolds);
});

// F-28d 결정(사람 12/3): 결과 맨 위에 판정 규칙 버전 표시, coordSensitivity 숫자를 v0.8.2 규칙 재계산값으로
test('VAL-37 결과 맨 위 "규칙 v0.8.2(거리 5/10km)" (1차·L·R 모두, md 맨 위 표시 줄) · coordSensitivity 1.95 → 1.78',
  need(vMod, 'runValidationRows', 'reportMarkdown', 'limitLines'), async () => {
    const RULE = '규칙 v0.8.2(거리 5/10km)';
    const input = synth({ startMs: Date.UTC(2026, 8, 2, 1), hours: 72 });
    for (const opts of [{}, { batch: 'L-3y' }, { batch: 'R-90d', split: 'day' }]) {
      const r = await synRun(input, opts);
      assert.ok(r.batch.headline.endsWith(` · ${RULE}`), `${r.batch.id} headline: ${r.batch.headline}`);
      // md: 제목 다음 첫 표시 줄(headline 줄)에 규칙 버전
      const lines = V.reportMarkdown(r).split('\n');
      assert.ok(lines.slice(0, 4).some((l) => l.includes(RULE)), `${r.batch.id} md 맨 위`);
    }
    // 기존 표시는 그대로(앞부분)
    const L = await synRun(input, { batch: 'L-3y' });
    assert.ok(L.batch.headline.startsWith('확정자료'));
    // coordSensitivity: 1차 묶음 한계 문구
    const f = await synRun(input);
    const cs = V.limitLines(f).find((t) => t.includes('725m'));
    assert.ok(cs.includes('1.95 → 1.78(v0.8.2 규칙)'), cs);
    assert.ok(!cs.includes('2.12') && !cs.includes('1.89'), cs);
    assert.ok(cs.includes('(나)·v0.4는 순서가 뒤집혔다'), cs);
  });
