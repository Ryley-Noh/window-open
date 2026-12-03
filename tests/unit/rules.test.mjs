// PRD 8.3 (6)(7), 8.7 — 허용각·풍향 관문·사업장 점수
// T1~T27의 φ는 v0.4 폴백 표(legacyHalfAngle) 기준이다(PRD 8.7 머리말).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need, CFG_V06 } from './_helpers.mjs';

const rules = await load('js/core/rules.js');
const R = rules.mod || {};

// 점수만 보는 도우미: φ는 v0.4 폴백
const score = (d, delta, wsd, p) =>
  R.scoreFacility({ distanceKm: d, deltaDeg: delta, phi: R.legacyHalfAngle(wsd), levelPct: p });

test('T2 d=2km Δ=10° WSD=3 P=20% → φ30 일치 3+3+0 = 6', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(2, 10, 3, 20);
  assert.equal(r.excluded, false);
  assert.equal(r.align, 3);
  assert.equal(r.dist, 3);
  assert.equal(r.level, 0);
  assert.equal(r.total, 6);
});

test('T3 d=2km Δ=150° WSD=3 → 관문 제외 S=0 (가까워도 바람 위쪽)', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(2, 150, 3, 20);
  assert.equal(r.excluded, true);
  assert.equal(r.total, 0);
});

test('T4 d=8km Δ=20° WSD=6 P=10% → 3+2+0 = 5 (v0.8.2)', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(score(8, 20, 6, 10).total, 5);
});

test('T5 d=9km Δ=90° WSD=2 P=80% → φ45, 90>75 제외 (배출 수준이 높아도 0)', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(9, 90, 2, 80);
  assert.equal(r.excluded, true);
  assert.equal(r.total, 0);
});

test('T9(부분) levelPct=null → 배출 수준 0', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(2, 10, 3, null);
  assert.equal(r.level, 0);
  assert.equal(r.total, 6);
});

test('배출 수준 경계: P 70 → 2, 69.9 → 1, 30 → 1, 29.9 → 0', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(score(2, 10, 3, 70).level, 2);
  assert.equal(score(2, 10, 3, 69.9).level, 1);
  assert.equal(score(2, 10, 3, 30).level, 1);
  assert.equal(score(2, 10, 3, 29.9).level, 0);
});

test('거리 경계(v0.8.2): 5→3, 5.01→2, 10→2, 10.01→0', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(score(5, 0, 3, 0).dist, 3);
  assert.equal(score(5.01, 0, 3, 0).dist, 2);
  assert.equal(score(10, 0, 3, 0).dist, 2);
  assert.equal(score(10.01, 0, 3, 0).dist, 0);
});

// ---------- F-28d 거리 구간 v0.8.2 (PRD 8.3 (7) ②: d ≤ 5km → 3, 5 < d ≤ 10km → 2) ----------

test('DIST-1 거리 구간 v0.8.2: 4.9·5.0 → 3, 5.1 → 2, 9.9·10.0 → 2', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(score(4.9, 0, 3, 0).dist, 3);
  assert.equal(score(5.0, 0, 3, 0).dist, 3);
  assert.equal(score(5.1, 0, 3, 0).dist, 2);
  assert.equal(score(9.9, 0, 3, 0).dist, 2);
  assert.equal(score(10.0, 0, 3, 0).dist, 2);
});

test('DIST-2 옛 경계(3·7km) 근처도 새 규칙 점수: 3.5 → 3, 7.5 → 2', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(score(3.5, 0, 3, 0).dist, 3);
  assert.equal(score(7.5, 0, 3, 0).dist, 2);
});

test('T16 d=5km Δ=40° WSD=2 P=10% → φ45 일치 3+3+0 = 6 (경계 5km 포함, v0.8.2)', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(5, 40, 2, 10);
  assert.equal(r.align, 3);
  assert.equal(r.total, 6);
});

test('T17 d=2km Δ=50° WSD=4 P=0% → φ30 인접 1+3+0 = 4', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  const r = score(2, 50, 4, 0);
  assert.equal(r.align, 1);
  assert.equal(r.total, 4);
});

test('T19 경계값: φ(3.0)=30, φ(2.99)=45 / Δ 30.0 일치, 60.0 인접, 60.1 제외', need(rules, 'scoreFacility', 'legacyHalfAngle'), () => {
  assert.equal(R.legacyHalfAngle(3.0), 30);
  assert.equal(R.legacyHalfAngle(2.99), 45);
  assert.equal(R.legacyHalfAngle(1.0), 45);
  assert.equal(R.legacyHalfAngle(0.99), 60);
  assert.equal(score(2, 30.0, 3, 0).align, 3);
  assert.equal(score(2, 60.0, 3, 0).align, 1);
  assert.equal(score(2, 60.1, 3, 0).excluded, true);
});

// ---------- v0.6 허용각 분해 ----------

test('T32 안정도 없음(pg=null) → v0.4 φ로 폴백, source "v0.4"', need(rules, 'halfAngle'), () => {
  for (const [wsd, phi] of [[3, 30], [2, 45], [0.8, 60]]) {
    const r = R.halfAngle(wsd, null, CFG_V06);
    assert.equal(r.phi, phi);
    assert.equal(r.source, 'v0.4');
  }
});

test('T33 등급 D, φ_풍향=0, φ_min=0 → φ = φ_연기 ≈ 9.8°', need(rules, 'halfAngle'), () => {
  const cfg = { ...CFG_V06, windUncertDeg: [{ minWs: 0, deg: 0 }], phiMin: 0 };
  const r = R.halfAngle(3, { cls: 'D' }, cfg);
  assert.ok(Math.abs(r.phi - 9.8) < 0.1, `phi=${r.phi}`);
  assert.equal(r.source, 'v0.6');
});

test('T33 등급 D, WSD 3, 초기 windUncertDeg → φ ≈ 29.7° (v0.4의 30°와 거의 같음)', need(rules, 'halfAngle'), () => {
  const r = R.halfAngle(3, { cls: 'D' }, CFG_V06);
  assert.ok(Math.abs(r.phi - 29.7) < 0.1, `phi=${r.phi}`);
  assert.ok(Math.abs(r.plume - 9.8) < 0.1, `plume=${r.plume}`);
  assert.equal(r.wind, 28);
  assert.equal(r.cls, 'D');
});

test('φ_min 하한: 등급 F + φ_풍향 0이면 φ = 22.5°', need(rules, 'halfAngle'), () => {
  const cfg = { ...CFG_V06, windUncertDeg: [{ minWs: 0, deg: 0 }] };
  assert.equal(R.halfAngle(3, { cls: 'F' }, cfg).phi, 22.5);
});

test('연기 퍼짐 각도 표: A≈25 B≈19 C≈13 D≈9.8 E≈7.4 F≈4.9 (PRD 8.3 (6))', need(rules, 'halfAngle'), () => {
  const cfg = { ...CFG_V06, windUncertDeg: [{ minWs: 0, deg: 0 }], phiMin: 0 };
  const expect = { A: 25.3, B: 19.0, C: 13.3, D: 9.8, E: 7.4, F: 4.9 };
  for (const [cls, deg] of Object.entries(expect)) {
    const { plume } = R.halfAngle(3, { cls }, cfg);
    assert.ok(Math.abs(plume - deg) < 0.6, `${cls}: ${plume}`);
  }
});

test('levelScore: null→0, 29.9→0, 30→1, 69.9→1, 70→2, 150→2 (scoreFacility와 같은 함수)', need(rules, 'levelScore'), () => {
  assert.equal(R.levelScore(null), 0);
  assert.equal(R.levelScore(29.9), 0);
  assert.equal(R.levelScore(30), 1);
  assert.equal(R.levelScore(69.9), 1);
  assert.equal(R.levelScore(70), 2);
  assert.equal(R.levelScore(150), 2);
});

// ---------- halfAngle 보조 테스트 (F-07 4단계 Q-b·Q-e, 사람 승인 12/1) ----------

test('정온 WSD 0.3 → φ 없음, calm true (안정도가 있어도 정온 규칙이 먼저)', need(rules, 'halfAngle'), () => {
  for (const pg of [{ cls: 'D' }, null]) {
    const r = R.halfAngle(0.3, pg, CFG_V06);
    assert.equal(r.phi, null);
    assert.equal(r.calm, true);
    assert.equal(r.source, 'v0.4');
  }
});

test('정온 경계 WSD 0.5 → 정온 아님, 등급 D면 φ ≈ 59.8° (0.5~1 구간 59°)', need(rules, 'halfAngle'), () => {
  const r = R.halfAngle(0.5, { cls: 'D' }, CFG_V06);
  assert.ok(!r.calm);
  assert.equal(r.wind, 59);
  assert.ok(Math.abs(r.phi - 59.8) < 0.1, `phi=${r.phi}`);
  assert.equal(R.halfAngle(0.5, null, CFG_V06).phi, 60);
});

test('WSD null·숫자 아님 → 오류 (판정 종합 결정 B와 같음)', need(rules, 'halfAngle'), () => {
  assert.throws(() => R.halfAngle(null, { cls: 'D' }, CFG_V06));
  assert.throws(() => R.halfAngle(undefined, null, CFG_V06));
  assert.throws(() => R.halfAngle(NaN, null, CFG_V06));
});

test('cfg 없음 → v0.4 폴백', need(rules, 'halfAngle'), () => {
  const r = R.halfAngle(3, { cls: 'D' }, undefined);
  assert.equal(r.phi, 30);
  assert.equal(r.source, 'v0.4');
});

test('windUncertDeg 순서를 뒤집어도 같은 φ (minWs 내림차순으로 찾음)', need(rules, 'halfAngle'), () => {
  const reversed = { ...CFG_V06, windUncertDeg: [...CFG_V06.windUncertDeg].reverse() };
  for (const wsd of [0.7, 2, 3, 6]) {
    assert.equal(R.halfAngle(wsd, { cls: 'D' }, reversed).phi, R.halfAngle(wsd, { cls: 'D' }, CFG_V06).phi);
  }
  assert.equal(R.halfAngle(2, { cls: 'D' }, reversed).wind, 44);
});

test('알 수 없는 등급(G) → v0.4 폴백', need(rules, 'halfAngle'), () => {
  const r = R.halfAngle(3, { cls: 'G' }, CFG_V06);
  assert.equal(r.phi, 30);
  assert.equal(r.source, 'v0.4');
});
