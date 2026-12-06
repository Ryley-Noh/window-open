// STAG — 대기정체지수 발표 시각·지금 칸 고르기·단계 (F-13, PRD 8.3 (8), 10.4 V5, tasks/F-12-13.md)
// stagIssueTimes(now) → ['YYYYMMDDHH'(가장 최근 06·18시), 그 앞 발표] — 늦게 올라오면 두 번째로(사람 결정 12/6)
// pickStagnation(item, now) → { value, level, slot, issuedAt } 또는 null
//   칸: 발표 뒤 경과 e시간 → N = max(3, ceil(e/3)·3), e > 78이면 null (A안, 사람 결정 12/6)
//   값: "25"/"50"/"75"/"100" → 낮음/보통/높음/매우높음 (클수록 정체, PRD 10.4·S9). 그 밖은 null(가산 0, PRD 10.4)
// fixture: tests/fixtures/kma_life_stag_namgu.sample.json (2026-12-06 18시 발표, 울산 남구)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('js/core/stagnation.js');
const S = m.mod || {};
const fx = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));
const NAMGU = fx('kma_life_stag_namgu.sample.json').response.body.items.item[0];
// KST 시각 → Date
const kst = (s) => new Date(`${s}+09:00`);

// ---------- 발표 시각 ----------
const ni = need(m, 'stagIssueTimes');
test('STAG-ISSUE-1 22시 → 오늘 18시, 앞 발표 오늘 06시', ni, () => {
  assert.deepEqual(S.stagIssueTimes(kst('2026-12-06T22:00')), ['2026120618', '2026120606']);
});
test('STAG-ISSUE-2 05시 → 어제 18시, 앞 발표 어제 06시', ni, () => {
  assert.deepEqual(S.stagIssueTimes(kst('2026-12-06T05:59')), ['2026120518', '2026120506']);
});
test('STAG-ISSUE-3 06시 정각 → 오늘 06시, 앞 발표 어제 18시 / 18시 정각 → 오늘 18시', ni, () => {
  assert.deepEqual(S.stagIssueTimes(kst('2026-12-06T06:00')), ['2026120606', '2026120518']);
  assert.deepEqual(S.stagIssueTimes(kst('2026-12-06T18:00')), ['2026120618', '2026120606']);
});
test('STAG-ISSUE-4 기기 시간대와 무관(KST 기준) — 1월 1일 03시 → 전년 12월 31일 18시', ni, () => {
  assert.deepEqual(S.stagIssueTimes(new Date('2026-12-31T18:00:00Z')), ['2026123118', '2026123106']);
});
test('STAG-ISSUE-5 올바른 시각이 아니면 오류', ni, () => {
  assert.throws(() => S.stagIssueTimes(new Date('x')));
  assert.throws(() => S.stagIssueTimes('2026-12-06'));
});

// ---------- 지금 칸 (A안) ----------
const np = need(m, 'pickStagnation');
const item = (over = {}) => ({ ...NAMGU, ...over });
test('STAG-SLOT-1 경과 0시간(발표 시각 그대로) → h3', np, () => {
  assert.equal(S.pickStagnation(item(), kst('2026-12-06T18:00')).slot, 'h3');
});
test('STAG-SLOT-2 경과 3시간 정각 → h3, 3시간 1분 → h6 (칸 (N−3, N])', np, () => {
  assert.equal(S.pickStagnation(item(), kst('2026-12-06T21:00')).slot, 'h3');
  assert.equal(S.pickStagnation(item(), kst('2026-12-06T21:01')).slot, 'h6');
});
test('STAG-SLOT-3 경과 78시간 정각 → h78, 넘으면 null(확인 불가)', np, () => {
  assert.equal(S.pickStagnation(item(), kst('2026-12-10T00:00')).slot, 'h78');
  assert.equal(S.pickStagnation(item(), kst('2026-12-10T00:01')), null);
});
test('STAG-SLOT-4 지금이 발표 시각보다 이르면 null', np, () => {
  assert.equal(S.pickStagnation(item(), kst('2026-12-06T17:59')), null);
});

// ---------- STAG-1 응답 → 단계 ----------
test('STAG-1a fixture(남구 18시 발표) 22시 → h6 "50" → 보통', np, () => {
  assert.deepEqual(S.pickStagnation(NAMGU, kst('2026-12-06T22:00')),
    { value: 50, level: '보통', slot: 'h6', issuedAt: '2026120618' });
});
test('STAG-1b fixture 12/8 15시(경과 45시간) → h45 "75" → 높음', np, () => {
  const r = S.pickStagnation(NAMGU, kst('2026-12-08T15:00'));
  assert.equal(r.slot, 'h45');
  assert.equal(r.value, 75);
  assert.equal(r.level, '높음');
});
test('STAG-1c 값 → 단계: 25 낮음 / 50 보통 / 75 높음 / 100 매우높음 (클수록 정체)', np, () => {
  const at = kst('2026-12-06T19:00');
  assert.equal(S.pickStagnation(item({ h3: '25' }), at).level, '낮음');
  assert.equal(S.pickStagnation(item({ h3: '75' }), at).level, '높음');
  const r = S.pickStagnation(item({ h3: '100' }), at);
  assert.equal(r.value, 100);
  assert.equal(r.level, '매우높음');
});

// ---------- STAG-2 결측·실패 → null(가산 0 + 확인 불가) ----------
test('STAG-2a 그 칸 값이 빈칸·없음·null·단계 밖 숫자·글자면 null', np, () => {
  const at = kst('2026-12-06T19:00');
  for (const v of ['', ' ', null, undefined, '30', '-', 'abc', 50]) {
    const it = item({ h3: v });
    if (v === undefined) delete it.h3;
    assert.equal(S.pickStagnation(it, at), null, `h3=${JSON.stringify(v)}`);
  }
});
test('STAG-2b 발표 시각(date)이 없거나 형식이 다르면 null', np, () => {
  const at = kst('2026-12-06T19:00');
  assert.equal(S.pickStagnation(item({ date: '' }), at), null);
  assert.equal(S.pickStagnation(item({ date: '20261206' }), at), null);
  assert.equal(S.pickStagnation(null, at), null);
});
// R2(사람 결정 12/6): 발표 시가 06·18이 아니거나 없는 날짜면 확인 불가(날짜 되돌려 맞추기 금지)
test('STAG-2d 발표 시 06·18 밖·없는 날짜(13월·2월 30일)면 null', np, () => {
  assert.equal(S.pickStagnation(item({ date: '2026120619' }), kst('2026-12-06T20:00')), null);
  assert.equal(S.pickStagnation(item({ date: '2026133018' }), kst('2027-01-30T19:00')), null);
  assert.equal(S.pickStagnation(item({ date: '2026023006' }), kst('2026-03-02T07:00')), null);
  assert.equal(S.pickStagnation(item({ date: '2026120606' }), kst('2026-12-06T07:00')).slot, 'h3'); // 06시는 그대로
});
test('STAG-2c null 결과는 judge 가산 0 (기존 규칙 그대로 — 대기정체 null)', need(m, 'pickStagnation'), async () => {
  const { judge } = await import('../../js/core/grade.js');
  const r = judge({ facilities: [], home: { lat: 35.5, lng: 129.3 }, wind: { vec: 0, wsd: 3 }, phi: 30, stagnation: null, station: null, radiusKm: 10 });
  assert.equal(r.bonus.stagnation, 0);
});
