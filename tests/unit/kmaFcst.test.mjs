// PRD 10.3.1 기상청 초단기예보 하늘상태 파서 — parseFcstSky(json) → { sky, fcstDate, fcstTime, baseDate, baseTime, nx, ny } (F-07 SKY 묶음, FCST-1~7)
// fixture: tests/fixtures/kma_fcst.sample.json (2026-11-29 08:00 발표, 울산 남구 nx 102, ny 84, SKY 6행 09:00~14:00 모두 "1")
// 결정(12/1): S-1 A — SKY 값은 숫자로만 바꾸고 2→1 같은 변환은 하지 않는다(1·3·4 밖은 pgClass가 null → v0.4 폴백)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const fcstMod = await load('js/api/kmaFcst.js');
const F = fcstMod.mod || {};
const n = need(fcstMod, 'parseFcstSky');
const ncstMod = await load('js/api/kmaNcst.js');
const N = ncstMod.mod || {};
const solarMod = await load('js/core/solar.js');
const S = solarMod.mod || {};
const stabMod = await load('js/core/stability.js');
const P = stabMod.mod || {};
const rulesMod = await load('js/core/rules.js');
const RL = rulesMod.mod || {};
const needAll = (...opts) => opts.find((o) => o.skip) ?? {};

const read = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const FIXTURE = read('kma_fcst.sample.json');
const clone = () => structuredClone(FIXTURE);
const rows = (j) => j.response.body.items.item;
const skyRows = (j) => rows(j).filter((r) => r.category === 'SKY');

test('FCST-1 fixture → sky 1, 첫 예보 20261129 0900, 발표 0800, nx 102, ny 84', n, () => {
  assert.deepEqual(F.parseFcstSky(FIXTURE), {
    sky: 1, fcstDate: '20261129', fcstTime: '0900', baseDate: '20261129', baseTime: '0800', nx: 102, ny: 84,
  });
});

test('FCST-2 fcstValue 문자열 → 숫자', n, () => {
  assert.equal(typeof F.parseFcstSky(FIXTURE).sky, 'number');
});

test('FCST-3 행 순서를 뒤집어도 가장 이른 예보 시각(0900) 값을 고른다', n, () => {
  const j = clone();
  // 0900 행만 3(구름많음)으로 바꾸고 배열을 뒤집는다 → 순서가 아니라 시각으로 골라야 3
  skyRows(j).find((r) => r.fcstTime === '0900').fcstValue = '3';
  j.response.body.items.item = rows(j).reverse();
  const r = F.parseFcstSky(j);
  assert.equal(r.sky, 3);
  assert.equal(r.fcstTime, '0900');
});

test('FCST-3b 날짜가 바뀌는 경우: 20261129 2300이 20261130 0000보다 먼저', n, () => {
  const j = clone();
  const sky = skyRows(j);
  sky[0].fcstDate = '20261130'; sky[0].fcstTime = '0000'; sky[0].fcstValue = '4';
  sky[1].fcstDate = '20261129'; sky[1].fcstTime = '2300'; sky[1].fcstValue = '3';
  for (const r of sky.slice(2)) { r.fcstDate = '20261130'; r.fcstTime = '0100'; }
  const r = F.parseFcstSky(j);
  assert.equal(r.sky, 3);
  assert.equal(r.fcstDate, '20261129');
  assert.equal(r.fcstTime, '2300');
});

test('FCST-4 SKY 행 없음 → sky·예보 시각 null, 발표 시각은 다른 행에서', n, () => {
  const j = clone();
  j.response.body.items.item = rows(j).filter((r) => r.category !== 'SKY');
  assert.deepEqual(F.parseFcstSky(j), {
    sky: null, fcstDate: null, fcstTime: null, baseDate: '20261129', baseTime: '0800', nx: 102, ny: 84,
  });
});

test('FCST-5 첫 예보 시각 값이 숫자가 아님("", "-", null, "맑음") → sky null', n, () => {
  for (const v of ['', '-', null, '맑음']) {
    const j = clone();
    skyRows(j).find((r) => r.fcstTime === '0900').fcstValue = v;
    assert.equal(F.parseFcstSky(j).sky, null, JSON.stringify(v));
  }
});

test('FCST-5b SKY 2(구름조금)는 2 그대로 — 변환하지 않음(S-1 A)', n, () => {
  const j = clone();
  skyRows(j).find((r) => r.fcstTime === '0900').fcstValue = '2';
  assert.equal(F.parseFcstSky(j).sky, 2);
});

test('FCST-6 resultCode ≠ "00" → 오류', n, () => {
  const j = clone();
  j.response.header.resultCode = '03';
  j.response.header.resultMsg = 'NO_DATA';
  assert.throws(() => F.parseFcstSky(j), /03/);
});

test('FCST-6b items 없음 → 모두 null(오류 아님)', n, () => {
  const j = clone();
  j.response.body.items = '';
  assert.deepEqual(F.parseFcstSky(j), {
    sky: null, fcstDate: null, fcstTime: null, baseDate: null, baseTime: null, nx: null, ny: null,
  });
});

// 연결 확인: 저장 바람(WSD 2.3, 11/29 08:00) + fixture SKY 1 + 야음 좌표 → C등급 → v0.6 φ
// 기대값은 PRD 8.3 (6) 공식을 손으로 계산한 값: φ_연기 = atan(2.15 × 0.11) ≈ 13.31°, φ_풍향(1 ≤ WSD < 3) = 44 → hypot ≈ 45.97°
test('FCST-7 fixture SKY + 저장 바람 → pgClass C → halfAngle v0.6 ≈ 45.97°', needAll(
  n, need(ncstMod, 'parseNcst'), need(solarMod, 'solarElevation'), need(stabMod, 'pgClass'), need(rulesMod, 'halfAngle'),
), () => {
  const rules = JSON.parse(readFileSync(new URL('../../config/rules.json', import.meta.url), 'utf8'));
  const cfg = { sigmaYRatio: rules.sigmaYRatio, windUncertDeg: rules.windUncertDeg, phiMin: rules.phiMin };
  const wind = N.parseNcst(read('kma_ncst.sample.json'));
  const { sky } = F.parseFcstSky(FIXTURE);
  const ref = new Date('2026-11-29T08:00+09:00');
  const solarElevDeg = S.solarElevation(35.5285, 129.3345, ref);
  const pg = P.pgClass({ wsd: wind.wsd, solarElevDeg, sky });
  assert.deepEqual(pg, { cls: 'C' });
  const h = RL.halfAngle(wind.wsd, pg, cfg);
  assert.equal(h.source, 'v0.6');
  assert.equal(h.cls, 'C');
  assert.equal(h.wind, 44);
  assert.ok(Math.abs(h.plume - 13.31) < 0.05, `plume=${h.plume}`);
  assert.ok(Math.abs(h.phi - 45.97) < 0.05, `phi=${h.phi}`);
});
