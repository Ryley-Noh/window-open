// LIVE-4 실시간 자료 대체 결정 — decideLiveSources({ live, snapshot }) (F-LIVE, PRD 13장·8.4.1 W-0)
// 규칙(카드 F-LIVE 2단계 4, 12/03 사람 결정으로 하늘상태는 PRD대로):
//  - 바람(ncst) 실패 → 판정하지 않음(스냅샷 바람으로 "지금" 판정 금지, renderWindError)
//  - 측정소(air) 실패 → 스냅샷 대체가 아니라 W-0(측정소 확인 불가)
//  - 굴뚝(tms) 실패 → 스냅샷 대체 + "저장 자료" 배지. 스냅샷도 없으면 'none'
//  - 하늘상태(fcst) 실패 → 스냅샷 대체 안 함, 'none' → sky null → v0.4 폴백 φ (PRD 6장·10.3.1·13장, reviewer R1)
// 배지 순서: tms, ncst, air, fcst. time = 실제 기준 시각(실시간이면 응답 시각, 대체면 저장 시각)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const m = await load('js/core/liveSources.js');
const L = m.mod || {};
const n = need(m, 'decideLiveSources');

const T = { tms: '2026-12-03T21:00+09:00', ncst: '2026-12-03T21:00+09:00', air: '2026-12-03T21:00+09:00', fcst: '2026-12-03T22:00+09:00' };
const SNAP = { tms: '2026-11-23T23:30+09:00', fcst: '2026-11-29T09:00+09:00' };
const ok = (k) => ({ ok: true, time: T[k] });
const fail = { ok: false, time: null };
const live = (over = {}) => ({ tms: ok('tms'), ncst: ok('ncst'), air: ok('air'), fcst: ok('fcst'), ...over });

test('LIVE-4a 4종 모두 성공 → 판정, 측정소 실시간, 배지 모두 live', n, () => {
  const r = L.decideLiveSources({ live: live(), snapshot: SNAP });
  assert.equal(r.judge, true);
  assert.equal(r.station, 'live');
  assert.deepEqual(r.use, { tms: 'live', ncst: 'live', air: 'live', fcst: 'live' });
  assert.deepEqual(r.badges, [
    { source: 'tms', kind: 'live', time: T.tms },
    { source: 'ncst', kind: 'live', time: T.ncst },
    { source: 'air', kind: 'live', time: T.air },
    { source: 'fcst', kind: 'live', time: T.fcst },
  ]);
});

test('LIVE-4b 바람 실패 → 판정 안 함(다른 자료가 성공해도)', n, () => {
  const r = L.decideLiveSources({ live: live({ ncst: fail }), snapshot: SNAP });
  assert.equal(r.judge, false);
  assert.equal(r.use.ncst, 'none');
  assert.deepEqual(r.badges[1], { source: 'ncst', kind: 'none', time: null });
});

test('LIVE-4c 측정소 실패 → W-0(unavailable), 스냅샷 대체 아님', n, () => {
  const r = L.decideLiveSources({ live: live({ air: fail }), snapshot: SNAP });
  assert.equal(r.judge, true);
  assert.equal(r.station, 'unavailable');
  assert.equal(r.use.air, 'none');
  assert.deepEqual(r.badges[2], { source: 'air', kind: 'none', time: null });
});

test('LIVE-4d 굴뚝 실패 → 스냅샷 대체 + 저장 시각 배지 / 하늘상태 실패 → 저장 SKY가 있어도 none(v0.4 폴백)', n, () => {
  const r = L.decideLiveSources({ live: live({ tms: fail, fcst: fail }), snapshot: SNAP });
  assert.equal(r.judge, true);
  assert.deepEqual(r.use, { tms: 'snapshot', ncst: 'live', air: 'live', fcst: 'none' });
  assert.deepEqual(r.badges[0], { source: 'tms', kind: 'snapshot', time: SNAP.tms });
  assert.deepEqual(r.badges[3], { source: 'fcst', kind: 'none', time: null });
});

test('LIVE-4e 굴뚝·하늘상태 실패 + 스냅샷도 없음 → none', n, () => {
  const r = L.decideLiveSources({ live: live({ tms: fail, fcst: fail }), snapshot: { tms: null, fcst: null } });
  assert.equal(r.use.tms, 'none');
  assert.equal(r.use.fcst, 'none');
  assert.equal(r.badges[0].kind, 'none');
  assert.equal(r.badges[3].kind, 'none');
  assert.equal(r.judge, true, '굴뚝·하늘상태가 없어도 바람이 있으면 판정은 한다(배출 수준 없음·φ 폴백)');
});

test('LIVE-4f 모두 실패 → 판정 안 함, W-0, 굴뚝만 스냅샷', n, () => {
  const r = L.decideLiveSources({ live: { tms: fail, ncst: fail, air: fail, fcst: fail }, snapshot: SNAP });
  assert.equal(r.judge, false);
  assert.equal(r.station, 'unavailable');
  assert.deepEqual(r.use, { tms: 'snapshot', ncst: 'none', air: 'none', fcst: 'none' });
});

test('LIVE-4g 16가지 조합 전부 — 판정 = 바람 성공, W-0 = 측정소 실패, 하늘상태는 live 아니면 none', n, () => {
  for (let mask = 0; mask < 16; mask++) {
    const pick = (bit, k) => (mask & bit ? ok(k) : fail);
    const lv = { tms: pick(1, 'tms'), ncst: pick(2, 'ncst'), air: pick(4, 'air'), fcst: pick(8, 'fcst') };
    const r = L.decideLiveSources({ live: lv, snapshot: SNAP });
    assert.equal(r.judge, Boolean(mask & 2), `mask ${mask}`);
    assert.equal(r.station, mask & 4 ? 'live' : 'unavailable', `mask ${mask}`);
    assert.equal(r.badges.length, 4);
    assert.equal(r.use.tms, mask & 1 ? 'live' : 'snapshot');
    assert.equal(r.use.fcst, mask & 8 ? 'live' : 'none');
  }
});

test('LIVE-4h 성공인데 시각이 없으면 배지 time null (지어내지 않음)', n, () => {
  const r = L.decideLiveSources({ live: live({ tms: { ok: true, time: null } }), snapshot: SNAP });
  assert.deepEqual(r.badges[0], { source: 'tms', kind: 'live', time: null });
});
