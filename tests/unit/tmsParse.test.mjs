// PRD 10.1, 8.3 (5), F-05, Q-15 — TMS 측정값 파싱·P 계산·배출구 분포 요약 (T9, T24, T25)
// 함수(F-04 승인 2026-11-29): TMS_ITEMS, toNumber(raw), parseStack(item), parseTms(items) → Facility[]
// 결정: 이름은 원문 그대로(trim 안 함), 같은 배출구 키는 mesure_dt가 더 최근인 것을 남김,
//       문자열 전체가 숫자일 때만 숫자, "70% 이상"·"자료 없음"은 배출구 단위로 센다.
// fixture: tests/fixtures/tms_ulsan.sample.json (2026-12-10 23:30 울산, 배출구 494개·사업장 94곳)
// fixture 기대값은 앱 파서를 쓰지 않고 원본에서 따로 센 값(F-02d, 사람 결정 12/11).
// 새 응답에 없는 상황(시각 섞임, 전부 가동중지)은 이전 저장본(2026-11-23)의 실제 값을 아래 OLD_1123에 옮겨 시험한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const tmsMod = await load('js/core/tmsParse.js');
const T = tmsMod.mod || {};
const rulesMod = await load('js/core/rules.js');
const R = rulesMod.mod || {};

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/tms_ulsan.sample.json', import.meta.url), 'utf8'));
const ITEMS = FIXTURE.response.body.items;

// need() 여러 개를 합친다 — 하나라도 skip이면 skip (T9·T24는 rules.js levelScore도 쓴다)
const needAll = (...opts) => opts.find((o) => o.skip) ?? {};

const close = (a, b) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

// 테스트용 레코드: 7종 모두 null로 채우고 필요한 항목만 덮어쓴다
const KEYS = ['tsp', 'sox', 'nox', 'hcl', 'hf', 'nh3', 'co'];
function rec(name, code, values = {}, dt = '2026-11-23 23:30') {
  const r = { area_nm: '울산광역시', fact_manage_nm: name, stack_code: code, mesure_dt: dt };
  for (const k of KEYS) {
    r[`${k}_mesure_value`] = null;
    r[`${k}_exhst_perm_stdr_value`] = null;
  }
  for (const [k, [v, s]] of Object.entries(values)) {
    r[`${k}_mesure_value`] = v;
    r[`${k}_exhst_perm_stdr_value`] = s;
  }
  return r;
}
// 2026-11-23 실제 응답에서 옮긴 레코드(값·순서 그대로, git 이력의 이전 fixture)
const OFF = '측정자료확인중(가동중지)';
const CHECKING = '측정자료확인중';
const OLD_1123 = [
  rec('(주)에너지파크', '1', { tsp: [OFF, '8'], sox: [CHECKING, '20'], nox: [CHECKING, '50'], hcl: [CHECKING, '12'], co: [CHECKING, '45'] }),
  rec('NC울산㈜', '1', { tsp: [OFF, '15'], sox: [OFF, '20'], nox: [OFF, '50'], hcl: [OFF, '12'], co: [OFF, '40'] }),
  rec('NC울산㈜', '2', { tsp: ['0.56', '20'], sox: ['4.26', '30'], nox: ['51.69', '70'], hcl: ['2.80', '15'], co: ['1.31', '160'] }),
  rec('롯데이네오스화학㈜', '16', { nox: ['28.51', '70'] }, '2026-11-23 23:00'),
  rec('롯데이네오스화학㈜', '47', { nox: ['18.57', '70'], co: ['1.68', '200'] }),
  rec('롯데이네오스화학㈜', '9', { nox: ['40.69', '50'], co: ['1.21', '50'] }),
];
const byName = (list, name) => list.find((f) => f.name === name);
const fixtureFacility = (name) => byName(T.parseTms(ITEMS), name);
const oldFacility = (name) => byName(T.parseTms(OLD_1123), name);

test('항목 이름표 7종 = 응답 필드 접두어', need(tmsMod, 'parseTms'), () => {
  assert.deepEqual(T.TMS_ITEMS, KEYS);
});

test('측정값·기준값은 문자열 → 숫자 ("26.92" → 26.92), 숫자가 아니면 null', need(tmsMod, 'toNumber'), () => {
  assert.equal(T.toNumber('26.92'), 26.92);
  assert.equal(T.toNumber('34.06'), 34.06); // fixture (주)비아이티 #10 nox
  assert.equal(T.toNumber('0.00'), 0);      // 0은 값이다(제외하지 않음)
  assert.equal(T.toNumber(null), null);
  assert.equal(T.toNumber(''), null);
  assert.equal(T.toNumber('  '), null);
  assert.equal(T.toNumber('측정자료확인중'), null);
  assert.equal(T.toNumber('미수신'), null);
  assert.equal(T.toNumber('1.2(가동중지)'), null); // D-3: 문자열 전체가 숫자일 때만
  // 10진수 표기만 받는다(F-04 리뷰 반영): 앞뒤 공백·음수는 숫자, 16진수·지수·+부호·소수점으로 시작/끝은 null
  assert.equal(T.toNumber(' 26.92 '), 26.92);
  assert.equal(T.toNumber('-1.5'), -1.5);
  assert.equal(T.toNumber('0x10'), null);
  assert.equal(T.toNumber('1e2'), null);
  assert.equal(T.toNumber('+5'), null);
  assert.equal(T.toNumber('.5'), null);
  assert.equal(T.toNumber('5.'), null);
});

test('T9 기준값 공란(null·0) 항목만 있는 배출구 → P 계산 제외, P=null, 배출 수준 0', needAll(need(tmsMod, 'parseStack', 'parseTms'), need(rulesMod, 'levelScore')), () => {
  const only = rec('가상사업장', '1', { nox: ['10', null], sox: ['5', '0'] });
  const s = T.parseStack(only);
  assert.equal(s.levelPct, null);
  assert.equal(s.items.nox.pct, null);
  assert.equal(s.items.sox.pct, null);
  const [f] = T.parseTms([only]);
  assert.equal(f.levelPct, null);
  assert.deepEqual(f.summary, { n: 1, over70: 0, noData: 1 });
  assert.equal(R.levelScore(f.levelPct), 0);

  // 기준이 하나만 유효하면 그 항목만 계산
  const part = T.parseStack(rec('가상사업장', '2', { nox: ['20', '40'], sox: ['5', '0'] }));
  assert.equal(part.levelPct, 50);
});

test('T24 배출구 N개 중 1개만 P=75%, 나머지 10% 미만 → 사업장 P=75 (max), 분포 "70% 이상 1/N"', needAll(need(tmsMod, 'parseTms'), need(rulesMod, 'levelScore')), () => {
  const items = [
    rec('가상사업장', '1', { nox: ['75', '100'] }),
    rec('가상사업장', '2', { nox: ['5', '100'] }),
    rec('가상사업장', '3', { nox: ['5', '100'] }),
    rec('가상사업장', '4', { nox: ['5', '100'] }),
    rec('가상사업장', '5', { nox: ['5', '100'] }),
  ];
  const [f] = T.parseTms(items);
  assert.equal(f.levelPct, 75);
  assert.equal(R.levelScore(f.levelPct), 2);
  assert.deepEqual(f.summary, { n: 5, over70: 1, noData: 0 });

  // fixture 교차 확인 — PRD 9.2 S4 요약 형식(배출구 n개 · 70%↑ · 자료없음). S4의 2·5는 11/23 값, 아래는 12/10 값
  const sk = fixtureFacility('(주)에스케이에너지');
  assert.deepEqual(sk.summary, { n: 51, over70: 6, noData: 2 });
  close(sk.levelPct, 81.43 / 98.7 * 100); // #20 nox
  const lotte = fixtureFacility('롯데케미칼㈜ 울산1공장');
  assert.deepEqual(lotte.summary, { n: 7, over70: 1, noData: 6 });
  close(lotte.levelPct, 77.46 / 91 * 100); // #3 nox
});

test('T25 "측정자료확인중(가동중지)" 항목 → P 계산 제외·상태 보관, 전부 비숫자면 P=null', need(tmsMod, 'parseTms'), () => {
  const ep = oldFacility('(주)에너지파크');
  assert.equal(ep.levelPct, null);
  assert.deepEqual(ep.summary, { n: 1, over70: 0, noData: 1 });
  const [s] = ep.stacks;
  assert.equal(s.levelPct, null);
  assert.equal(s.items.tsp.status, '측정자료확인중(가동중지)');
  for (const k of ['sox', 'nox', 'hcl', 'co']) assert.equal(s.items[k].status, '측정자료확인중');
  assert.equal(s.items.hf.status, null); // null(측정 대상 아님)은 상태가 아니다
  assert.equal(s.items.tsp.std, 8);
  assert.deepEqual([...s.statuses].sort(), ['측정자료확인중', '측정자료확인중(가동중지)'].sort());

  // 섞인 경우: #1 전부 가동중지, #2 nox 51.69/70
  const nc = oldFacility('NC울산㈜');
  close(nc.levelPct, 51.69 / 70 * 100);
  assert.deepEqual(nc.summary, { n: 2, over70: 1, noData: 1 });
});

test('배출구 키 = fact_manage_nm + stack_code (사업장끼리 stack_code가 겹침)', need(tmsMod, 'parseTms'), () => {
  const list = T.parseTms([
    rec('가상A', '1', { nox: ['10', '100'] }),
    rec('가상B', '1', { nox: ['80', '100'] }),
  ]);
  assert.equal(list.length, 2);
  assert.equal(byName(list, '가상A').summary.n, 1);
  assert.equal(byName(list, '가상A').levelPct, 10);
  assert.equal(byName(list, '가상B').levelPct, 80);
  assert.notEqual(byName(list, '가상A').stacks[0].key, byName(list, '가상B').stacks[0].key);

  // D-2: 같은 키가 두 번 나오면 mesure_dt가 더 최근인 레코드를 남기고 n은 고유 키 수
  const [dup] = T.parseTms([
    rec('가상C', '1', { nox: ['90', '100'] }, '2026-11-23 23:30'),
    rec('가상C', '1', { nox: ['20', '100'] }, '2026-11-23 23:00'),
  ]);
  assert.equal(dup.summary.n, 1);
  assert.equal(dup.levelPct, 90);

  // D-2 보강(F-04 리뷰 반영): mesure_dt가 null인 레코드는 가장 오래된 것으로 본다 — 순서와 상관없이 시각 있는 쪽이 남음
  const [nullLater] = T.parseTms([
    rec('가상D', '1', { nox: ['90', '100'] }, '2026-11-23 23:30'),
    rec('가상D', '1', { nox: ['20', '100'] }, null),
  ]);
  assert.equal(nullLater.levelPct, 90);
  const [nullFirst] = T.parseTms([
    rec('가상E', '1', { nox: ['20', '100'] }, null),
    rec('가상E', '1', { nox: ['90', '100'] }, '2026-11-23 23:30'),
  ]);
  assert.equal(nullFirst.levelPct, 90);
  assert.equal(nullFirst.latestTime, '2026-11-23 23:30');

  // 같은 시각이면 먼저 나온 레코드를 남긴다(사람 결정 2026-11-29)
  const [tie] = T.parseTms([
    rec('가상F', '1', { nox: ['40', '100'] }, '2026-11-23 23:30'),
    rec('가상F', '1', { nox: ['60', '100'] }, '2026-11-23 23:30'),
  ]);
  assert.equal(tie.summary.n, 1);
  assert.equal(tie.levelPct, 40);

  // D-1: 이름은 원문 그대로(끝 공백 포함)
  assert.ok(byName(T.parseTms(ITEMS), '(주)한림토건 울산공장 '));
});

test('사업장 측정 시각 = 배출구 mesure_dt 중 가장 최근, 배출구별 시각은 보관', need(tmsMod, 'parseTms'), () => {
  const f = oldFacility('롯데이네오스화학㈜'); // #16이 23:00으로 먼저 나온다
  assert.equal(f.latestTime, '2026-11-23 23:30');
  const s16 = f.stacks.find((s) => s.stackCode === '16');
  assert.equal(s16.time, '2026-11-23 23:00');
});

test('items가 빈 배열이거나 없으면 빈 배열 (0건 응답·누락, PRD 13장 독립 실패)', need(tmsMod, 'parseTms'), () => {
  assert.deepEqual(T.parseTms([]), []);
  assert.deepEqual(T.parseTms(undefined), []);
  assert.deepEqual(T.parseTms(null), []);
});

test('fixture 전체 494건 → 사업장 94곳, P 분포', need(tmsMod, 'parseTms'), () => {
  const list = T.parseTms(ITEMS);
  assert.equal(list.length, 94);
  const stacks = list.flatMap((f) => f.stacks);
  assert.equal(stacks.length, 494);
  assert.equal(list.reduce((a, f) => a + f.summary.n, 0), 494);

  const ps = list.map((f) => f.levelPct);
  assert.equal(ps.filter((p) => p == null).length, 4);
  assert.equal(ps.filter((p) => p != null && p < 30).length, 37);
  assert.equal(ps.filter((p) => p != null && p >= 30 && p < 70).length, 37);
  assert.equal(ps.filter((p) => p != null && p >= 70 && p < 100).length, 15);
  assert.equal(ps.filter((p) => p != null && p >= 100).length, 1);
  assert.equal(list.reduce((a, f) => a + f.summary.over70, 0), 28);
  assert.equal(list.reduce((a, f) => a + f.summary.noData, 0), 87);
});
