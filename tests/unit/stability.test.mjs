// PRD 8.3 (6-1) — 태양고도·Pasquill 대기 안정도
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const solar = await load('js/core/solar.js');
const stab = await load('js/core/stability.js');
const S = solar.mod || {};
const P = stab.mod || {};
const ULSAN = [35.54, 129.31];

test('T28 울산 2026-06-21 12:00 KST 태양고도 ≈ 77° (허용 76.5~78)', need(solar, 'solarElevation'), () => {
  // PRD T28 기대값은 "77~78°". PRD 12.3 간이식으로 계산하면 약 76.9°이고,
  // 울산의 남중(약 12:25 KST) 최대 고도가 약 77.9°이므로 12:00 값은 77° 바로 아래다.
  // → 허용 범위를 76.5~78로 둔다. PRD T28 문구 수정 필요(사람이 결정).
  const alt = S.solarElevation(...ULSAN, new Date(2026, 5, 21, 12, 0));
  assert.ok(alt >= 76.5 && alt <= 78, `alt=${alt}`);
});

test('T28 울산 2026-06-21 00:00 KST 태양고도 < 0', need(solar, 'solarElevation'), () => {
  assert.ok(S.solarElevation(...ULSAN, new Date(2026, 5, 21, 0, 0)) < 0);
});

test('T29 낮 · WSD 1.5 · 고도 65° · 맑음 → A', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 1.5, solarElevDeg: 65, sky: 1 }).cls, 'A');
});

test('T30 밤 · WSD 2.5 · 맑음 → F / 구름많음 → E', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 2.5, solarElevDeg: -10, sky: 1 }).cls, 'F');
  assert.equal(P.pgClass({ wsd: 2.5, solarElevDeg: -10, sky: 3 }).cls, 'E');
});

test('T31 흐림(4) → 낮·밤, 풍속과 무관하게 D', need(stab, 'pgClass'), () => {
  for (const wsd of [0.6, 2.5, 4, 7]) {
    assert.equal(P.pgClass({ wsd, solarElevDeg: 50, sky: 4 }).cls, 'D');
    assert.equal(P.pgClass({ wsd, solarElevDeg: -20, sky: 4 }).cls, 'D');
  }
});

test('T32 하늘상태 없음(sky=null) → null (halfAngle이 v0.4로 폴백)', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 3, solarElevDeg: 30, sky: null }), null);
  assert.equal(P.pgClass({ wsd: 3, solarElevDeg: 30, sky: undefined }), null);
});

test('일사 구간: 고도 61 강 / 50 중 / 20 약 (WSD 4, 맑음 → B / B / C)', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 4, solarElevDeg: 61, sky: 1 }).cls, 'B');
  assert.equal(P.pgClass({ wsd: 4, solarElevDeg: 50, sky: 1 }).cls, 'B');
  assert.equal(P.pgClass({ wsd: 4, solarElevDeg: 20, sky: 1 }).cls, 'C');
});

test('낮 구름많음 → 일사 한 단계 약하게: WSD 2.5, 고도 65 맑음 A → 구름많음 B', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 2.5, solarElevDeg: 65, sky: 1 }).cls, 'A');
  assert.equal(P.pgClass({ wsd: 2.5, solarElevDeg: 65, sky: 3 }).cls, 'B');
});

test('풍속 ≥ 6 낮 강한 일사 → C, 밤 → D', need(stab, 'pgClass'), () => {
  assert.equal(P.pgClass({ wsd: 6.5, solarElevDeg: 70, sky: 1 }).cls, 'C');
  assert.equal(P.pgClass({ wsd: 6.5, solarElevDeg: -5, sky: 1 }).cls, 'D');
});
