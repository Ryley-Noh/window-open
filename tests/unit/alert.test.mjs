// ALERT — 미세먼지 경보·오존 주의보 발령 중 판단 (F-12, PRD 8.4.1 W-1, 10.6, tasks/F-12-13.md)
// normalizePmAlarm(row, itemCode) / normalizeOzone(row) → { district, area, item, level, issuedMs, clearedMs } (응답 행 → 공통 모양)
// activeAlert(rows, now, region) → 발령 ≤ 지금 < 해제(해제가 빈칸·null·없음이면 해제 안 됨)인 region 행 중 하나, 없으면 null
// alertState(results, now, region) → { active:true, ... } | { active:false } | { active:false, unknown:true }  (ALERT-3)
// 사람 결정 12/6: 울산은 districtName "울산". 오존은 울산 어느 권역이든 발령 중이면 W-1(권역 이름 표시, 한계)
// fixture: airkorea_alarm_2026_pm10 / airkorea_alarm_empty / airkorea_ozone_2026 (2026-12-06)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('js/core/alert.js');
const A = m.mod || {};
const fx = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));
const PM10 = fx('airkorea_alarm_2026_pm10.sample.json').response.body.items;
const EMPTY = fx('airkorea_alarm_empty.sample.json').response.body.items;
const OZONE = fx('airkorea_ozone_2026.sample.json').response.body.items;
const kst = (s) => new Date(`${s}+09:00`);
const ms = (s) => kst(s).getTime();
const ULSAN_PM = PM10.find((r) => r.districtName === '울산'); // 2026-02-22 22:00 경보 → 02-23 00:00 해제
const pm = (rows) => rows.map((r) => A.normalizePmAlarm(r, 'PM10'));
const oz = (rows) => rows.map((r) => A.normalizeOzone(r));

// ---------- 행 → 공통 모양 ----------
const nn = need(m, 'normalizePmAlarm', 'normalizeOzone');
test('ALERT-N1 미세먼지 행: 날짜+시각 → KST, 단계 issueGbn, 권역 moveName', nn, () => {
  assert.deepEqual(A.normalizePmAlarm(ULSAN_PM, 'PM10'), {
    district: '울산', area: '울산권역', item: 'PM10', level: '경보',
    issuedMs: ms('2026-02-22T22:00'), clearedMs: ms('2026-02-23T00:00'),
  });
});
test('ALERT-N2 미세먼지 항목은 요청한 itemCode(PM25)를 쓴다', nn, () => {
  assert.equal(A.normalizePmAlarm(ULSAN_PM, 'PM25').item, 'PM25');
});
test('ALERT-N3 해제 날짜·시각이 빈칸·null·없음이면 clearedMs null(해제 안 됨)', nn, () => {
  for (const over of [{ clearDate: '', clearTime: '' }, { clearDate: null, clearTime: null }, { clearTime: '' }]) {
    assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, ...over }, 'PM10').clearedMs, null, JSON.stringify(over));
  }
  const { clearDate, clearTime, ...noClear } = ULSAN_PM;
  assert.equal(A.normalizePmAlarm(noClear, 'PM10').clearedMs, null);
});
test('ALERT-N4 오존 행: dataDate + 시(앞 0 없음), 단계 issueLvl "1" → 주의보, 항목 O3', nn, () => {
  const row = OZONE.find((r) => r.districtName === '울산' && r.moveName === '서부권' && r.dataDate === '2026-08-26');
  assert.deepEqual(A.normalizeOzone(row), {
    district: '울산', area: '서부권', item: 'O3', level: '주의보',
    issuedMs: ms('2026-08-26T13:00'), clearedMs: ms('2026-08-26T14:00'),
  });
});
test('ALERT-N5 오존 해제 시각 < 발령 시각이면 다음 날 해제(fixture 인천 17시 → 1시)', nn, () => {
  const row = OZONE.find((r) => r.issueTime === '17' && r.clearTime === '1');
  const n = A.normalizeOzone(row);
  assert.equal(n.issuedMs, ms(`${row.dataDate}T17:00`));
  assert.equal(n.clearedMs, n.issuedMs + 8 * 3600e3);
});
test('ALERT-N6 오존 해제 시각 빈칸·없음 → 해제 안 됨 / 단계 "1" 밖 값 → level null', nn, () => {
  const row = OZONE[0];
  assert.equal(A.normalizeOzone({ ...row, clearTime: '' }).clearedMs, null);
  const { clearTime, ...noClear } = row;
  assert.equal(A.normalizeOzone(noClear).clearedMs, null);
  assert.equal(A.normalizeOzone({ ...row, issueLvl: '2' }).level, null);
});
test('ALERT-N7 발령 날짜·시각 형식이 다르면 issuedMs null', nn, () => {
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, issueDate: '20260222' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizeOzone({ ...OZONE[0], issueTime: '' }).issuedMs, null);
});
test('ALERT-N8 해제 값이 있는데 형식이 다르면 행을 쓰지 않는다(issuedMs null — 계속 발령 중으로 남지 않게)', nn, () => {
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, clearTime: '24시' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizeOzone({ ...OZONE[0], clearTime: 'x' }).issuedMs, null);
});
// R2(사람 결정 12/6): 없는 날짜·시각 00~23 밖(24:00 포함) 값이 있는 행은 버린다(issuedMs null)
test('ALERT-N9 없는 날짜(2026-02-30)·24:00·25:00 → 행 버림, 해제 값도 같은 검사', nn, () => {
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, issueDate: '2026-02-30' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, issueTime: '24:00' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, clearTime: '24:00' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizePmAlarm({ ...ULSAN_PM, clearDate: '2026-13-01' }, 'PM10').issuedMs, null);
  assert.equal(A.normalizeOzone({ ...OZONE[0], dataDate: '2026-02-30' }).issuedMs, null);
  assert.equal(A.normalizeOzone({ ...OZONE[0], issueTime: '25' }).issuedMs, null);
  assert.equal(A.normalizePmAlarm(ULSAN_PM, 'PM10').issuedMs, ms('2026-02-22T22:00')); // 정상 행은 그대로
});

// ---------- kstYear (R3) ----------
test('ALERT-Y kstYear: KST 연도 — 1월 1일 03시(UTC 12/31 18시)는 새해, 12월 31일 23시는 그해', need(m, 'kstYear'), () => {
  assert.equal(A.kstYear(new Date('2026-12-31T18:00:00Z')), '2027');
  assert.equal(A.kstYear(kst('2026-12-31T23:00')), '2026');
  assert.throws(() => A.kstYear(new Date('x')));
});

// ---------- ALERT-1 발령·해제 구분 ----------
const na = need(m, 'activeAlert', 'normalizePmAlarm');
test('ALERT-1a 발령 ≤ 지금 < 해제 → 발령 중 (fixture 울산 2026-02-22 23시)', na, () => {
  const r = A.activeAlert(pm(PM10), kst('2026-02-22T23:00'), '울산');
  assert.equal(r.item, 'PM10');
  assert.equal(r.level, '경보');
  assert.equal(r.area, '울산권역');
  assert.equal(r.issuedAt, '2026-02-22T22:00+09:00');
});
test('ALERT-1b 발령 시각 정각은 발령 중, 해제 시각 정각은 아님, 발령 전도 아님', na, () => {
  const rows = pm([ULSAN_PM]);
  assert.ok(A.activeAlert(rows, kst('2026-02-22T22:00'), '울산'));
  assert.equal(A.activeAlert(rows, kst('2026-02-23T00:00'), '울산'), null);
  assert.equal(A.activeAlert(rows, kst('2026-02-22T21:59'), '울산'), null);
});
test('ALERT-1c 해제된 건(지금 12/6)은 발령 중이 아님', na, () => {
  assert.equal(A.activeAlert(pm(PM10), kst('2026-12-06T22:00'), '울산'), null);
});
test('ALERT-1d 해제 빈칸이면 발령 뒤 계속 발령 중', na, () => {
  const rows = pm([{ ...ULSAN_PM, clearDate: '', clearTime: '' }]);
  assert.ok(A.activeAlert(rows, kst('2026-12-06T22:00'), '울산'));
});
test('ALERT-1e 발령 시각을 읽지 못한 행은 쓰지 않는다', na, () => {
  assert.equal(A.activeAlert(pm([{ ...ULSAN_PM, issueTime: '' }]), kst('2026-02-22T23:00'), '울산'), null);
});
test('ALERT-1f 여러 건이면 경보가 주의보보다 먼저, 같은 단계면 늦게 발령된 것', na, () => {
  const rows = pm([
    { ...ULSAN_PM, issueGbn: '주의보', issueTime: '23:00' },
    { ...ULSAN_PM, issueGbn: '경보', issueTime: '22:00' },
  ]);
  assert.equal(A.activeAlert(rows, kst('2026-02-22T23:30'), '울산').level, '경보');
  const oz2 = oz(OZONE.filter((r) => r.districtName === '울산' && r.dataDate === '2026-08-26'));
  // 13:30 발령 중: 중북부권(11→14), 서부권(13→14). 연안권은 13시 해제 → 늦게 발령된 서부권
  assert.equal(A.activeAlert(oz2, kst('2026-08-26T13:30'), '울산').area, '서부권');
});

// ---------- ALERT-2 0건 → null ----------
test('ALERT-2 0건 응답(2027) → null', na, () => {
  assert.equal(EMPTY.length, 0);
  assert.equal(A.activeAlert(pm(EMPTY), kst('2026-12-06T22:00'), '울산'), null);
  assert.equal(A.activeAlert([], kst('2026-12-06T22:00'), '울산'), null);
});

// ---------- ALERT-4 울산 아닌 지역 무시 ----------
test('ALERT-4 다른 지역이 발령 중이어도 울산 결과는 null (fixture 2026-04-21 10시 충북 등 발령 중)', na, () => {
  const at = kst('2026-04-21T10:00');
  assert.ok(A.activeAlert(pm(PM10), at, '충북'), '충북은 발령 중이어야 함(시험 전제)');
  assert.equal(A.activeAlert(pm(PM10), at, '울산'), null);
  // 이름 일부 일치(예: "전남광주")는 같은 지역으로 보지 않는다
  assert.equal(A.activeAlert(pm([{ ...ULSAN_PM, districtName: '울산권' }]), kst('2026-02-22T23:00'), '울산'), null);
});

// ---------- ALERT-3 실패 → alertUnknown ----------
const ns = need(m, 'alertState', 'normalizePmAlarm');
const ok = (rows) => ({ ok: true, rows });
const FAILED = { ok: false, rows: [] };
test('ALERT-3a 모두 성공 + 발령 없음 → { active:false } (확인 불가 아님)', ns, () => {
  assert.deepEqual(A.alertState([ok(pm(PM10)), ok([])], kst('2026-12-06T22:00'), '울산'), { active: false });
});
test('ALERT-3b 하나라도 실패 + 발령 없음 → { active:false, unknown:true }', ns, () => {
  assert.deepEqual(A.alertState([ok(pm(PM10)), FAILED], kst('2026-12-06T22:00'), '울산'), { active: false, unknown: true });
  assert.deepEqual(A.alertState([], kst('2026-12-06T22:00'), '울산'), { active: false, unknown: true });
});
test('ALERT-3c 일부 실패해도 받은 쪽에 발령 중이 있으면 active(W-1)', ns, () => {
  const r = A.alertState([ok(pm(PM10)), FAILED], kst('2026-02-22T23:00'), '울산');
  assert.equal(r.active, true);
  assert.equal(r.level, '경보');
});
test('ALERT-3d 미세먼지·오존을 함께 본다 — 오존만 발령 중이어도 active', ns, () => {
  const r = A.alertState([ok(pm(PM10)), ok(oz(OZONE))], kst('2026-08-26T12:00'), '울산');
  assert.equal(r.active, true);
  assert.equal(r.item, 'O3');
});

// ---------- 경보 배너 문구 (F-12, 사람 결정 12/6: area가 district로 시작하면 지역 이름 생략) ----------
const cards = await load('js/ui/cards.js');
const RULES_TEXT = JSON.parse(readFileSync(new URL('../../config/rules.json', import.meta.url), 'utf8')).text;
const nb = need(cards, 'alertBannerText');
test('ALERT-B1 미세먼지 "울산권역"은 "울산 울산권역" 대신 "울산권역에 …"', nb, () => {
  const a = { active: true, item: 'PM25', level: '주의보', district: '울산', area: '울산권역', issuedAt: '2026-02-22T22:00+09:00', name: '초미세먼지(PM2.5) 주의보' };
  const t = cards.mod.alertBannerText(a, RULES_TEXT.alert);
  assert.equal(t.main, '울산권역에 초미세먼지(PM2.5) 주의보 발령 중이에요');
  assert.match(t.detail, /2\/22 22시 발령/);
});
test('ALERT-B2 오존 "연안권"처럼 지역 이름으로 시작하지 않으면 "울산 연안권에 …"', nb, () => {
  const a = { active: true, item: 'O3', level: '주의보', district: '울산', area: '연안권', issuedAt: '2026-08-26T11:00+09:00', name: '오존 주의보' };
  assert.equal(cards.mod.alertBannerText(a, RULES_TEXT.alert).main, '울산 연안권에 오존 주의보 발령 중이에요');
});
// F-POLISH: 권역 이름(moveName)이 비면 "울산 에 …" 빈칸 대신 지역 이름만으로(문구 키 text.alert.banner 그대로)
test('ALERT-B3 권역 이름이 비거나 없으면 "울산에 …"', nb, () => {
  for (const area of ['', null, undefined]) {
    const a = { active: true, item: 'PM10', level: '경보', district: '울산', area, issuedAt: '2026-03-01T10:00+09:00', name: '미세먼지(PM10) 경보' };
    assert.equal(cards.mod.alertBannerText(a, RULES_TEXT.alert).main, '울산에 미세먼지(PM10) 경보 발령 중이에요', String(area));
  }
});
