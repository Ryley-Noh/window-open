// PRD 8.3 (10) — 도형 사업장 처리 (v0.5). 규칙은 v0.4 그대로, 도형 경계 대표점의 최댓값
// 기하는 geo.destination으로 만든다. 바람은 모두 VEC=0(북풍) → 풍하 D=180°.
// "사업장 → 집 방위 θ"가 180±Δ가 되도록, 집에서 (Δ 방향)으로 사업장을 놓는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const zone = await load('js/core/zone.js');
const geo = await load('js/core/geo.js');
const rules = await load('js/core/rules.js');
const Z = zone.mod || {}, G = geo.mod || {}, R = rules.mod || {};
const HOME = { lat: 35.54, lng: 129.31 };
const VEC = 0;
const ready = (...fns) => {
  const a = need(zone, 'scoreShapes', 'circleRing', 'sampleRing');
  const b = need(geo, 'destination', 'haversineKm', 'bearingDeg', 'angleDiff');
  return a.skip ? a : b.skip ? b : need(rules, ...fns);
};
// 집에서 bearingFromHome 방향 km 지점 (그 점 → 집 방위 ≈ bearingFromHome + 180)
const at = (bearingFromHome, km) => G.destination(HOME, bearingFromHome, km);

test('T20 점 도형(r=0) + T2 입력 → 6 (도형 처리가 v0.4의 일반화)', ready('legacyHalfAngle'), () => {
  const p = at(10, 2); // Δ≈10°, d=2km
  assert.equal(Z.circleRing(p, 0).length, 1);
  const r = Z.scoreShapes({ home: HOME, rings: [Z.circleRing(p, 0)], vec: VEC, phi: R.legacyHalfAngle(3), levelPct: 20 });
  assert.equal(r.total, 6);
});

test('T21 큰 구역: 중심은 d=9·Δ=100(제외), 경계 일부 d=2·Δ=20 → 경계 기준 3+3 = 6', ready('legacyHalfAngle', 'scoreFacility'), () => {
  const center = at(100, 9);
  const ring = [at(20, 2), at(60, 10), at(110, 12), at(140, 6)];
  const phi = R.legacyHalfAngle(3);
  const c = R.scoreFacility({
    distanceKm: G.haversineKm(center, HOME),
    deltaDeg: G.angleDiff(G.bearingDeg(center, HOME), (VEC + 180) % 360),
    phi, levelPct: 0,
  });
  assert.equal(c.excluded, true, '중심점 방식이면 제외');
  const r = Z.scoreShapes({ home: HOME, rings: [ring], vec: VEC, phi, levelPct: 0 });
  assert.equal(r.total, 6);
  assert.ok(r.point, '점수가 가장 높은 대표점을 돌려줘야 함(근거 표·지도 표시용)');
});

test('T22 원 도형: 중심 d=2.5·Δ=40, r=1km, WSD=4 → 중심만이면 4, 원 경계 기준 6', ready('legacyHalfAngle', 'scoreFacility'), () => {
  const center = at(40, 2.5);
  const phi = R.legacyHalfAngle(4);
  const c = R.scoreFacility({
    distanceKm: G.haversineKm(center, HOME),
    deltaDeg: G.angleDiff(G.bearingDeg(center, HOME), (VEC + 180) % 360),
    phi, levelPct: 0,
  });
  assert.equal(c.total, 4, '중심점: 인접 1 + 거리 3');
  const r = Z.scoreShapes({ home: HOME, rings: [Z.circleRing(center, 1)], vec: VEC, phi, levelPct: 0 });
  assert.equal(r.total, 6);
});

test('T23 다중 부지: A는 Δ=150, B는 d=2·Δ=10, P=40% → B 기준 3+3+1 = 7', ready('legacyHalfAngle'), () => {
  const rings = [[at(150, 2)], [at(10, 2)]];
  const r = Z.scoreShapes({ home: HOME, rings, vec: VEC, phi: R.legacyHalfAngle(3), levelPct: 40 });
  assert.equal(r.total, 7);
});

test('모든 도형이 바람 방향 밖이면 excluded=true, total=0', ready('legacyHalfAngle'), () => {
  const r = Z.scoreShapes({ home: HOME, rings: [[at(150, 2)], Z.circleRing(at(200, 3), 0.5)], vec: VEC, phi: 30, levelPct: 90 });
  assert.equal(r.total, 0);
  assert.equal(r.excluded, true);
});

test('sampleRing: 대표점 간격 ≤ 0.5km(+여유), 점 하나는 그대로', ready(), () => {
  const ring = [at(0, 3), at(90, 3), at(180, 3), at(270, 3)];
  const pts = Z.sampleRing(ring, 0.5);
  for (let i = 0; i < pts.length; i++) {
    const d = G.haversineKm(pts[i], pts[(i + 1) % pts.length]);
    assert.ok(d <= 0.5 + 1e-6, `간격 ${d}`);
  }
  assert.deepEqual(Z.sampleRing([HOME]), [HOME]);
});

// (v0.7 Q-14, v0.8.1 권장안 ②) 집이 도형(원·다각형) 안이면 풍향과 무관하게 일치 3 + 거리 3 + 배출 수준
// 정온 우선 규칙은 호출부(판정 종합)에서 처리하므로 여기서는 시험하지 않는다
test('T27 집이 구역 다각형 안, P=20% → VEC 0° / 180° 모두 6, inside=true', ready('legacyHalfAngle'), () => {
  const ring = [at(45, 1.5), at(135, 1.5), at(225, 1.5), at(315, 1.5)]; // 집을 둘러싼 사각형
  for (const vec of [0, 180]) {
    const r = Z.scoreShapes({ home: HOME, rings: [ring], vec, phi: 30, levelPct: 20 });
    assert.equal(r.total, 6, `VEC ${vec}`);
    assert.equal(r.inside, true);
  }
});

test('T27 구역 안 + P=75% → 3+3+2 = 8', ready('legacyHalfAngle'), () => {
  const ring = [at(45, 1.5), at(135, 1.5), at(225, 1.5), at(315, 1.5)];
  assert.equal(Z.scoreShapes({ home: HOME, rings: [ring], vec: 0, phi: 30, levelPct: 75 }).total, 8);
});

test('권장안 ② 원 도형(r=1km) 안에 집 → 구역 안 규칙 적용(바람 반대여도 6)', ready('legacyHalfAngle'), () => {
  const center = at(0, 0.3); // 집에서 300m 떨어진 중심, 반경 1km → 집이 원 안
  const r = Z.scoreShapes({ home: HOME, rings: [Z.circleRing(center, 1)], vec: 180, phi: 30, levelPct: 0 });
  assert.equal(r.inside, true);
  assert.equal(r.total, 6);
});

test('원 밖 가까운 곳은 구역 안 규칙을 쓰지 않음', ready('legacyHalfAngle'), () => {
  const center = at(0, 2); // 2km 떨어진 중심, 반경 1km → 집은 원 밖
  const r = Z.scoreShapes({ home: HOME, rings: [Z.circleRing(center, 1)], vec: 180, phi: 30, levelPct: 0 });
  assert.notEqual(r.inside, true);
});

// ---------- shapeDistanceKm (PRD 8.3 (10) 반경 필터·정온 3km — Q-22 결정 F) ----------
const dist = () => need(zone, 'shapeDistanceKm', 'circleRing');

test('shapeDistanceKm: 집이 도형(원) 안이면 0', dist(), () => {
  assert.equal(Z.shapeDistanceKm(HOME, [Z.circleRing(at(0, 0.3), 1)]), 0);
});

test('shapeDistanceKm: 점 도형(r=0)은 그 점까지 거리', dist(), () => {
  const d = Z.shapeDistanceKm(HOME, [Z.circleRing(at(45, 4), 0)]);
  assert.ok(Math.abs(d - 4) < 0.001, `d=${d}`);
});

test('shapeDistanceKm: 원 도형(중심 2km, r=1km)은 경계까지 ≈ 1km (중심 거리 아님)', dist(), () => {
  const d = Z.shapeDistanceKm(HOME, [Z.circleRing(at(0, 2), 1)]);
  assert.ok(d >= 0.99 && d <= 1.05, `d=${d}`);
});

test('shapeDistanceKm: 여러 부지면 가장 가까운 도형 기준', dist(), () => {
  const d = Z.shapeDistanceKm(HOME, [Z.circleRing(at(90, 8), 0), Z.circleRing(at(270, 3), 0)]);
  assert.ok(Math.abs(d - 3) < 0.001, `d=${d}`);
});
