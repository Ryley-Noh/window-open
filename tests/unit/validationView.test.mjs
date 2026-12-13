// F-28UI · PRD F-28, 9.2 S6 "규칙 검증 결과" — 화면용 값(buildValidationView)과 CPF 장미 도형(roseGeometry)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const vv = await load('js/core/validationView.js');
const V = vv.mod || {};

const readData = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const L = readData('data/validation-L.json');
const R = readData('data/validation-R.json');

test('VIEW-1 실제 validation-L → 결론 문장·합산 3행·구분력 4.8·순서 지켜짐', need(vv, 'buildValidationView'), () => {
  const v = V.buildValidationView(L);
  assert.equal(v.conclusion, L.conclusion.text);
  assert.equal(v.headline, L.batch.headline);
  assert.deepEqual(v.pooled.rows.map((r) => r.grade), ['높음', '보통', '낮음']);
  // F-28e(12/5): facilities 89곳으로 저장본 다시 저장 → 사본 값 갱신(사람 승인)
  assert.deepEqual(v.pooled.rows.map((r) => r.hours), ['174,648', '62,077', '61,859']);
  assert.deepEqual(v.pooled.rows.map((r) => r.share), ['14.0%', '5.7%', '2.9%']);
  assert.equal(v.pooled.discrimination, '4.8');
  assert.equal(v.pooled.orderHolds, true);
  // v0.4 / v0.6 비교 한 줄
  assert.deepEqual(v.compare, { v04: '4.6', v06: '4.8' });
});

test('VIEW-2 측정소 덕신리 표·구분력 / 판단 불가 부곡동 이유·빈 칸 "—"', need(vv, 'buildValidationView'), () => {
  const d = V.buildValidationView(L, { station: '덕신리' }).station;
  assert.equal(d.name, '덕신리');
  assert.equal(d.rows.length, 3);
  assert.deepEqual(d.rows.map((r) => r.hours), ['19,726', '3,825', '3,321']);
  assert.deepEqual(d.rows.map((r) => r.share), ['11.8%', '7.9%', '4.2%']);
  assert.equal(d.discrimination, '2.8');
  assert.equal(d.orderHolds, true);
  assert.equal(d.undetermined, null);

  const b = V.buildValidationView(L, { station: '부곡동(울산)' }).station;
  assert.equal(b.undetermined, "'낮음' 0시간");
  assert.equal(b.rows[2].hours, '0');
  assert.equal(b.rows[2].share, '—');
  assert.equal(b.discrimination, '—');
  assert.equal(b.orderHolds, null);
});

test('VIEW-2 측정소 목록은 파일 순서 그대로, 기본 선택은 첫 번째', need(vv, 'buildValidationView'), () => {
  const v = V.buildValidationView(L);
  assert.deepEqual(v.stations.map((s) => s.name), L.stations.map((s) => s.name));
  assert.equal(v.station.name, L.stations[0].name);
  // 장미 입력은 고른 측정소의 값을 그대로 넘긴다
  const d = V.buildValidationView(L, { station: '덕신리' }).station;
  const src = L.stations.find((s) => s.name === '덕신리');
  assert.deepEqual(d.rose.bins, src.cpf);
  assert.deepEqual(d.rose.peak, src.peak);
  assert.deepEqual(d.rose.bearings, src.facilityBearingsDeg.map((b) => b.deg));
  // 장미와 같은 내용의 표(<details>) — 방위·표본 수·CPF·봉우리 여부
  assert.equal(d.rose.table.length, 16);
  assert.deepEqual(d.rose.table[0], { deg: 0, n: '1,215', cpf: '3.1%', peak: false });
  assert.equal(d.rose.table.find((r) => r.deg === 90).peak, true);
  assert.equal(d.rose.table.find((r) => r.deg === 112.5).peak, true);
  assert.equal(d.rose.table.find((r) => r.deg === 135).peak, false);
});

test('VIEW-3 반올림·표기: 비율 소수 첫째 %, 구분력 소수 첫째, 시간 수 천 단위 쉼표', need(vv, 'formatShare', 'formatRatio', 'formatHours'), () => {
  assert.equal(V.formatShare(0.1574), '15.7%');
  assert.equal(V.formatShare(0.0596), '6.0%');
  assert.equal(V.formatShare(0), '0.0%');
  assert.equal(V.formatShare(null), '—');
  assert.equal(V.formatRatio(5.309), '5.3');
  assert.equal(V.formatRatio(10.525), '10.5');
  assert.equal(V.formatRatio(null), '—');
  assert.equal(V.formatHours(151475), '151,475');
  assert.equal(V.formatHours(1234567), '1,234,567');
  assert.equal(V.formatHours(999), '999');
  assert.equal(V.formatHours(0), '0');
});

test('VIEW-4 roseGeometry: 0°=위(북), 90°=오른쪽(동), CPF 0·null, 최대 CPF = 반지름 끝, 바늘 각도', need(vv, 'roseGeometry'), () => {
  const bins = [
    { centerDeg: 0, n: 40, cpf: 0.25 },
    { centerDeg: 90, n: 40, cpf: 0.5 },
    { centerDeg: 180, n: 40, cpf: 0 },
    { centerDeg: 270, n: 3, cpf: null },
  ];
  const g = V.roseGeometry(bins, { fromDeg: 90, toDeg: 90 }, [90, 225], 200);
  assert.deepEqual(g.center, { x: 100, y: 100 });
  assert.equal(g.radius, 100);
  const [n, e, s, w] = g.sectors;
  // 0° 부채꼴 끝은 중심의 위쪽, 반지름 = 0.25/0.5 × 100
  assert.deepEqual(n.tip, { x: 100, y: 50 });
  // 90°(최대 CPF)는 오른쪽 반지름 끝
  assert.deepEqual(e.tip, { x: 200, y: 100 });
  assert.equal(e.peak, true);
  assert.equal(n.peak, false);
  // CPF 0 → 그리지 않음(빈 부채꼴 아님), null → 표본 부족(회색 테두리용 전체 반지름 경로)
  assert.equal(s.r, 0);
  assert.equal(s.path, null);
  assert.equal(s.empty, false);
  assert.equal(w.empty, true);
  assert.equal(w.r, 100);
  assert.ok(w.path.startsWith('M'));
  // 바늘: 길이 일정(반지름), 90° → 오른쪽, 225° → 왼쪽 아래
  assert.deepEqual(g.needles[0], { deg: 90, x1: 100, y1: 100, x2: 200, y2: 100 });
  assert.deepEqual(g.needles[1], { deg: 225, x1: 100, y1: 100, x2: 29.29, y2: 170.71 });
});

test('VIEW-4 roseGeometry: 봉우리가 북쪽을 넘어가면(337.5°~22.5°) 양쪽 모두 강조', need(vv, 'roseGeometry'), () => {
  const bins = Array.from({ length: 16 }, (_, i) => ({ centerDeg: i * 22.5, n: 40, cpf: 0.1 }));
  const g = V.roseGeometry(bins, { fromDeg: 337.5, toDeg: 22.5 }, [], 100);
  const peaks = g.sectors.filter((x) => x.peak).map((x) => x.centerDeg);
  assert.deepEqual(peaks, [0, 22.5, 337.5]);
  assert.equal(g.binDeg, 22.5);
});

test('VIEW-5 연도별 합산 구분력 4개 (0단계: 저장값 그대로, 2026은 상반기)', need(vv, 'buildValidationView'), () => {
  const y = V.buildValidationView(L).yearly;
  assert.deepEqual(y.map((x) => x.year), ['2023', '2024', '2025', '2026']);
  assert.deepEqual(y.map((x) => x.discrimination), ['4.8', '5.2', '4.4', '5.9']); // F-28e(12/5) 저장본 다시 저장 → 사본 값 갱신(사람 승인)
  assert.deepEqual(y.map((x) => x.partial), [false, false, false, true]);
  assert.ok(y.every((x) => x.orderHolds === true));
});

test('VIEW-6 보조 자료(R) 결론 = "비교 불가", 약함 판단 없음', need(vv, 'buildValidationView'), () => {
  const v = V.buildValidationView(L, { reference: R });
  assert.equal(v.reference.text, R.conclusion.text);
  assert.match(v.reference.text, /비교 불가/);
  assert.doesNotMatch(v.reference.text, /약함/);
  assert.equal(v.reference.comparable, false);
  assert.equal(V.buildValidationView(L).reference, null);
});

test('출처·시각: generatedAt을 KST로, 반경은 method.radiusKm', need(vv, 'buildValidationView'), () => {
  const v = V.buildValidationView(L);
  assert.equal(v.generatedAtKst, '2026-12-11 01:27'); // F-02d(12/11) 저장본 다시 저장(사람 승인 12/13 — L --write에 따른 시각)
  assert.equal(v.radiusKm, L.method.radiusKm);
});

// 12/4 사람 결정(검토 G2·R2): 화면 한계 목록은 limitTexts(내부 기호 포함)가 아니라 rules.json text.validation.limits(사람 승인 7개)
test('한계 목록: 화면 값에 limitTexts를 싣지 않고, rules.json text.validation.limits 7개(첫 줄 상관관계·PRD 8.6 한계 15 포함)', need(vv, 'buildValidationView'), () => {
  const v = V.buildValidationView(L);
  assert.equal('limits' in v, false, 'limitTexts를 화면 값으로 넘기지 않는다');
  const t = readData('config/rules.json').text.validation;
  assert.equal(t.limits.length, 7);
  assert.equal(t.limits[0], '상관관계이며 원인을 뜻하지 않습니다.');
  assert.ok(t.limits.some((x) => x.includes('725m')), '한계 15: 측정소 위치 근사');
  assert.ok(t.limits.some((x) => x.includes('결과를 본 뒤') && x.includes('다른 지역')), '한계 15: 사후 선택·외부 검증 없음');
  assert.equal('limitsFirst' in t, false, '1번과 겹치는 limitsFirst는 정리');
});
