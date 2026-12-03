// LIVE-1 기상청 기준 시각 — kmaBaseTimes(now) → { ncst: [먼저, 대체], fcst } (F-LIVE, PRD 10.3·10.3.1)
// 근거: PRD 10.3 "현재 시각 기준 이전 정시, 실패 시 1시간 전" / api-facts 3절 초단기예보 "1시간 전 HH30"(✅ 11-29·12-03 호출)
// 제공 시작 시각(정시 몇 분 뒤부터 조회 가능)은 api-facts ❓ → 실황은 "이전 정시 → 없으면 1시간 전" 두 후보로 다룬다
// 시각은 모두 KST로 읽는다. now는 Date(순간)이라 기기 시간대와 무관하다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const m = await load('js/core/kmaTime.js');
const K = m.mod || {};
const n = need(m, 'kmaBaseTimes');
const at = (iso) => new Date(iso);
const b = (baseDate, baseTime) => ({ baseDate, baseTime });

test('LIVE-1a 12/03 21:10 KST → 실황 2100 → 2000, 예보 2030 (1단계 실제 호출 시각)', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-03T21:10+09:00')), {
    ncst: [b('20261203', '2100'), b('20261203', '2000')],
    fcst: b('20261203', '2030'),
  });
});

test('LIVE-1b 정시 직전 20:59:59 → 실황 2000 → 1900, 예보 1930', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-03T20:59:59+09:00')), {
    ncst: [b('20261203', '2000'), b('20261203', '1900')],
    fcst: b('20261203', '1930'),
  });
});

test('LIVE-1c 정시 직후 21:00:00 → 실황 2100 → 2000, 예보 2030', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-03T21:00:00+09:00')), {
    ncst: [b('20261203', '2100'), b('20261203', '2000')],
    fcst: b('20261203', '2030'),
  });
});

test('LIVE-1d 00시대 00:10 → 실황 0000 → 전날 2300, 예보 전날 2330', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-04T00:10+09:00')), {
    ncst: [b('20261204', '0000'), b('20261203', '2300')],
    fcst: b('20261203', '2330'),
  });
});

test('LIVE-1e 1월 1일 00:30 → 전해 12월 31일로 넘어감', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2027-01-01T00:30+09:00')), {
    ncst: [b('20270101', '0000'), b('20261231', '2300')],
    fcst: b('20261231', '2330'),
  });
});

test('LIVE-1f 3월 1일 00:05 → 평년 2월 28일, 윤년 2월 29일', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2027-03-01T00:05+09:00')).fcst, b('20270228', '2330'));
  assert.deepEqual(K.kmaBaseTimes(at('2027-03-01T00:05+09:00')).ncst[1], b('20270228', '2300'));
  assert.deepEqual(K.kmaBaseTimes(at('2028-03-01T00:05+09:00')).fcst, b('20280229', '2330'));
});

test('LIVE-1g 월말 넘김 12/01 00:40 → 11/30', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-01T00:40+09:00')).ncst, [b('20261201', '0000'), b('20261130', '2300')]);
});

test('LIVE-1h 기기 시간대와 무관 — UTC로 적은 같은 순간이면 같은 결과', n, () => {
  assert.deepEqual(K.kmaBaseTimes(at('2026-12-03T12:10Z')), K.kmaBaseTimes(at('2026-12-03T21:10+09:00')));
});

test('LIVE-1i 잘못된 시각은 오류', n, () => {
  assert.throws(() => K.kmaBaseTimes(new Date('x')));
  assert.throws(() => K.kmaBaseTimes(null));
});
