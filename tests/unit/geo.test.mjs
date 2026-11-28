// PRD 8.3 (1)~(4) — 거리·방위각·풍하 방향·각도 차이
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const geo = await load('js/core/geo.js');
const G = geo.mod || {};
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≈ ${b} (±${tol})`);

test('T8 VEC=350, θ=175 → D=170, Δ=5° (360° 경계 처리)', need(geo, 'angleDiff'), () => {
  const D = (350 + 180) % 360;
  assert.equal(D, 170);
  assert.equal(G.angleDiff(175, D), 5);
});

test('angleDiff는 0~180°로 정규화: (350,10)=20, (10,350)=20, (0,180)=180, (90,90)=0', need(geo, 'angleDiff'), () => {
  assert.equal(G.angleDiff(350, 10), 20);
  assert.equal(G.angleDiff(10, 350), 20);
  assert.equal(G.angleDiff(0, 180), 180);
  assert.equal(G.angleDiff(90, 90), 0);
  assert.equal(G.angleDiff(-10, 10), 20);
});

test('haversineKm: 위도 1° ≈ 111.2km, 같은 점 0', need(geo, 'haversineKm'), () => {
  near(G.haversineKm({ lat: 35, lng: 129 }, { lat: 36, lng: 129 }), 111.2, 0.3);
  assert.equal(G.haversineKm({ lat: 35.5, lng: 129.3 }, { lat: 35.5, lng: 129.3 }), 0);
});

test('bearingDeg: 정북 0°, 정동 ≈90°, 정남 180°, 정서 ≈270°', need(geo, 'bearingDeg'), () => {
  const o = { lat: 35.5, lng: 129.3 };
  near(G.bearingDeg(o, { lat: 35.6, lng: 129.3 }), 0, 0.01);
  near(G.bearingDeg(o, { lat: 35.5, lng: 129.4 }), 90, 0.1);
  near(G.bearingDeg(o, { lat: 35.4, lng: 129.3 }), 180, 0.01);
  near(G.bearingDeg(o, { lat: 35.5, lng: 129.2 }), 270, 0.1);
});

test('destination ↔ haversine·bearing 왕복: 2km, 방위 37°', need(geo, 'destination', 'haversineKm', 'bearingDeg'), () => {
  const o = { lat: 35.54, lng: 129.31 };
  const p = G.destination(o, 37, 2);
  near(G.haversineKm(o, p), 2, 0.001, '거리');
  near(G.bearingDeg(o, p), 37, 0.05, '방위');
});

test('interpolate: t=0 시작점, t=1 끝점, t=0.5는 양 끝에서 같은 거리', need(geo, 'interpolate', 'haversineKm'), () => {
  const a = { lat: 35.5, lng: 129.3 }, b = { lat: 35.52, lng: 129.33 };
  near(G.haversineKm(G.interpolate(a, b, 0), a), 0, 1e-6);
  near(G.haversineKm(G.interpolate(a, b, 1), b), 0, 1e-6);
  const m = G.interpolate(a, b, 0.5);
  near(G.haversineKm(a, m), G.haversineKm(m, b), 0.001);
});

// (v0.7) 점-다각형 포함 — 집이 구역 안인지 판단(Q-14). 링은 [{lat,lng}, ...] (닫는 점 반복 없음)
const SQUARE = [
  { lat: 35.50, lng: 129.30 }, { lat: 35.50, lng: 129.34 },
  { lat: 35.53, lng: 129.34 }, { lat: 35.53, lng: 129.30 },
];

test('pointInPolygon: 사각형 안 true / 밖 true 아님', need(geo, 'pointInPolygon'), () => {
  assert.equal(G.pointInPolygon({ lat: 35.515, lng: 129.32 }, SQUARE), true);
  assert.equal(G.pointInPolygon({ lat: 35.54, lng: 129.32 }, SQUARE), false);
  assert.equal(G.pointInPolygon({ lat: 35.515, lng: 129.35 }, SQUARE), false);
});

test('pointInPolygon: 오목 다각형(ㄱ자) 안쪽 빈 곳은 밖', need(geo, 'pointInPolygon'), () => {
  const L = [
    { lat: 35.50, lng: 129.30 }, { lat: 35.50, lng: 129.34 }, { lat: 35.51, lng: 129.34 },
    { lat: 35.51, lng: 129.31 }, { lat: 35.53, lng: 129.31 }, { lat: 35.53, lng: 129.30 },
  ];
  assert.equal(G.pointInPolygon({ lat: 35.505, lng: 129.33 }, L), true);
  assert.equal(G.pointInPolygon({ lat: 35.52, lng: 129.33 }, L), false);
});

// (보조, 번호 없음) 승인된 추가 테스트 — 반환 범위와 링 꼭짓점 수
test('bearingDeg 반환은 항상 [0, 360)', need(geo, 'bearingDeg', 'destination'), () => {
  const o = { lat: 35.54, lng: 129.31 };
  for (let b = 0; b < 360; b += 15) {
    const v = G.bearingDeg(o, G.destination(o, b, 3));
    assert.ok(v >= 0 && v < 360, `bearing ${b} → ${v}`);
  }
  const w = G.bearingDeg(o, { lat: 35.54001, lng: 129.30 }); // 거의 정서(약 270°), 음수가 아니어야 함
  assert.ok(w >= 0 && w < 360, `${w}`);
});

test('pointInPolygon: destination으로 만든 16각형 링(r=1km) 안쪽 점은 true, 밖은 false', need(geo, 'pointInPolygon', 'destination'), () => {
  const c = { lat: 35.54, lng: 129.31 };
  const ring = Array.from({ length: 16 }, (_, i) => G.destination(c, (360 / 16) * i, 1));
  assert.equal(G.pointInPolygon(c, ring), true);
  assert.equal(G.pointInPolygon(G.destination(c, 37, 0.5), ring), true);
  assert.equal(G.pointInPolygon(G.destination(c, 37, 1.5), ring), false);
});

test('pointInPolygon: 꼭짓점 1~2개 링은 false', need(geo, 'pointInPolygon'), () => {
  const p = { lat: 35.5, lng: 129.3 };
  assert.equal(G.pointInPolygon(p, [p]), false);
  assert.equal(G.pointInPolygon(p, [p, { lat: 35.51, lng: 129.31 }]), false);
  assert.equal(G.pointInPolygon(p, []), false);
});
