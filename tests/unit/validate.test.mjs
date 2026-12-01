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

test('VAL-14 orderHolds: 비율 있는 칸끼리 높음 > 보통 > 낮음, 칸이 2개 미만이면 null(판단 불가)', need(vMod, 'orderHolds'), () => {
  const t = (h, m, l) => ({ rows: { '높음': { share: h }, '보통': { share: m }, '낮음': { share: l } } });
  assert.equal(V.orderHolds(t(0.2, 0.1, 0.05)), true);
  assert.equal(V.orderHolds(t(0.2, null, 0.05)), true);
  assert.equal(V.orderHolds(t(0.1, 0.05, 0.06)), false);
  assert.equal(V.orderHolds(t(0.1, 0.1, 0.05)), false);
  assert.equal(V.orderHolds(t(0.1, null, null)), null);
});
