// F-12·F-13 API 파서 — 네트워크 없이 fixture로 (PRD 10.4·10.6, api-facts 4·6.4·6.5절)
// airkorea.js: parseAlarmPage(json, itemCode) / parseOzonePage(json) → { total, rows(공통 모양) }, restPages(total, perPage)
// kmaLifeIndex.js: parseLifeIndex(json) → 응답 item 1개 (resultCode "00"이 아니거나 행이 없으면 오류)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const ak = await load('js/api/airkorea.js');
const AK = ak.mod || {};
const kl = await load('js/api/kmaLifeIndex.js');
const KL = kl.mod || {};
const fx = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));

// ---------- 경보·오존 ----------
const np = need(ak, 'parseAlarmPage', 'parseOzonePage');
test('AKA-1 경보 fixture(PM10 2026) → totalCount 156, 이 쪽 100행, 울산 행 공통 모양', np, () => {
  const r = AK.parseAlarmPage(fx('airkorea_alarm_2026_pm10.sample.json'), 'PM10');
  assert.equal(r.total, 156);
  assert.equal(r.rows.length, 100);
  const ul = r.rows.find((x) => x.district === '울산');
  assert.equal(ul.item, 'PM10');
  assert.equal(ul.level, '경보');
  assert.equal(ul.area, '울산권역');
});
test('AKA-PM25 경보 fixture(PM2.5 2026) → totalCount 127, 100행, 울산 1행(주의보·울산권역·PM25), 해제됨이라 지금(12/6) 발령 중 아님', np, async () => {
  const raw = fx('airkorea_alarm_2026_pm25.sample.json');
  const r = AK.parseAlarmPage(raw, 'PM25');
  assert.equal(r.total, 127);
  assert.equal(r.rows.length, 100);
  assert.ok(r.rows.every((x) => x.item === 'PM25'));
  const ul = r.rows.filter((x) => x.district === '울산');
  assert.equal(ul.length, 1);
  assert.equal(ul[0].level, '주의보');
  assert.equal(ul[0].area, '울산권역');
  assert.equal(raw.response.body.items.find((x) => x.districtName === '울산').itemCode, 'PM25', '응답 행 itemCode도 PM25');
  const { alertState } = await import(new URL('../../js/core/alert.js', import.meta.url).href);
  assert.deepEqual(alertState([{ ok: true, rows: r.rows }], new Date('2026-12-06T12:00+09:00'), '울산'), { active: false });
  assert.equal(alertState([{ ok: true, rows: r.rows }], new Date('2026-03-24T09:00+09:00'), '울산').active, true, '발령 중이던 시각');
});
test('AKA-2 경보 0건(2027) → total 0, rows [] (오류 아님)', np, () => {
  assert.deepEqual(AK.parseAlarmPage(fx('airkorea_alarm_empty.sample.json'), 'PM10'), { total: 0, rows: [] });
});
test('AKA-3 오존 fixture(2026) → totalCount 309, 100행, 항목 O3', np, () => {
  const r = AK.parseOzonePage(fx('airkorea_ozone_2026.sample.json'));
  assert.equal(r.total, 309);
  assert.equal(r.rows.length, 100);
  assert.ok(r.rows.every((x) => x.item === 'O3'));
  assert.equal(r.rows.filter((x) => x.district === '울산').length, 9);
});
test('AKA-4 resultCode가 "00"이 아니면 오류', np, () => {
  const bad = { response: { header: { resultCode: '22', resultMsg: 'LIMITED' } } };
  assert.throws(() => AK.parseAlarmPage(bad, 'PM10'));
  assert.throws(() => AK.parseOzonePage(bad));
});
test('AKA-5 restPages: 남은 쪽 번호(156건 → [2], 309건 → [2,3,4], 0·100건 → [])', need(ak, 'restPages'), () => {
  assert.deepEqual(AK.restPages(156, 100), [2]);
  assert.deepEqual(AK.restPages(309, 100), [2, 3, 4]);
  assert.deepEqual(AK.restPages(0, 100), []);
  assert.deepEqual(AK.restPages(100, 100), []);
  assert.deepEqual(AK.restPages(NaN, 100), []);
  assert.deepEqual(AK.restPages(1000, 100), [2, 3, 4, 5, 6, 7, 8, 9, 10]); // 상한 10쪽 딱 맞음
});
// R1(사람 결정 12/6): 상한 10쪽을 넘으면 잘라서 성공 처리하지 않고 오류 → 경보 전체 실패 → alertUnknown
test('AKA-6 상한(10쪽)을 넘는 totalCount → 오류(뒤쪽을 버리고 성공 처리하지 않음)', need(ak, 'restPages'), () => {
  assert.throws(() => AK.restPages(1001, 100), /쪽/);
  assert.throws(() => AK.restPages(1e6, 100));
});

// ---------- 대기정체지수 ----------
const nk = need(kl, 'parseLifeIndex');
test('KLI-1 대기정체 fixture(남구) → item 1개(areaNo·date·h3…)', nk, () => {
  const it = KL.parseLifeIndex(fx('kma_life_stag_namgu.sample.json'));
  assert.equal(it.areaNo, '3114000000');
  assert.equal(it.date, '2026120618');
  assert.equal(it.h78, '50');
});
test('KLI-2 없는 코드 응답(resultCode "01") → 오류(확인 불가)', nk, () => {
  assert.throws(() => KL.parseLifeIndex(fx('kma_life_stag_empty.sample.json')));
});
test('KLI-4 울주군 fixture → areaNo 3171000000, 2026120618 발표 (사람 12/6 추가)', nk, () => {
  const it = KL.parseLifeIndex(fx('kma_life_stag_ulju.sample.json'));
  assert.equal(it.areaNo, '3171000000');
  assert.equal(it.date, '2026120618');
  assert.ok(existsSync(new URL('../../data/stagnation_areas.json', import.meta.url)));
  const areas = JSON.parse(readFileSync(new URL('../../data/stagnation_areas.json', import.meta.url), 'utf8')).areas;
  assert.equal(areas['울주군'], it.areaNo, '지역 표의 울주군 코드 = fixture 코드');
  assert.equal(Object.keys(areas).length, 5);
});
test('KLI-3 나머지 구(중구·동구·북구) fixture도 같은 모양', nk, () => {
  for (const [f, code] of [['junggu', '3111000000'], ['donggu', '3117000000'], ['bukgu', '3120000000']]) {
    assert.equal(KL.parseLifeIndex(fx(`kma_life_stag_${f}.sample.json`)).areaNo, code);
  }
});
