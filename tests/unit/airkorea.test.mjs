// PRD 10.6, 8.4.1 에어코리아 시도별 실시간 파서 — parseSidoRealtime(json) (F-REAL, AK-1~10)
// 반환: 측정소 이름 → { ok: true, grades: { pm10, pm25, o3, no2, so2, co }, time }
// 등급 필드는 *Grade(PM은 24시간 기준)만 쓴다. *Grade1h는 쓰지 않는다(F-REAL 결정 2026-11-29)
// 코드 "1"~"4" → 좋음/보통/나쁨/매우나쁨, 그 밖의 값·빈칸·null·필드 없음 → null (V-11)
// fixture: tests/fixtures/airkorea_sido.sample.json (2026-11-29 09:00 울산 24곳, 등급 "1"·"2"만 있음)
// AK-5~7·9는 fixture의 실제 행을 복사해 값만 바꾼 입력이다(실제 응답에 결측·"3"·"4"가 없어서)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const akMod = await load('js/api/airkorea.js');
const A = akMod.mod || {};
const a = need(akMod, 'parseSidoRealtime');
const gradeMod = await load('js/core/grade.js');
const GR = gradeMod.mod || {};
const needAll = (...opts) => opts.find((o) => o.skip) ?? {};

const FIXTURE = JSON.parse(readFileSync(new URL('../fixtures/airkorea_sido.sample.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(FIXTURE);
const items = (j) => j.response.body.items;
// 화산리 행 하나만 남기고 필드를 바꾼 응답
function oneRow(patch) {
  const j = clone();
  const row = { ...items(j).find((r) => r.stationName === '화산리'), ...patch };
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete row[k];
  j.response.body.items = [row];
  return j;
}
const KEYS = ['pm10', 'pm25', 'o3', 'no2', 'so2', 'co'];

test('AK-1 fixture → 측정소 24곳, 이름 원문 그대로', a, () => {
  const r = A.parseSidoRealtime(FIXTURE);
  assert.equal(Object.keys(r).length, 24);
  for (const name of ['여천동(울산)', '부곡동(울산)', '덕신리', '삼남읍', '울산항']) assert.ok(name in r, name);
});

test('AK-2 화산리 → 6개 항목 한글 등급 + 측정 시각', a, () => {
  assert.deepEqual(A.parseSidoRealtime(FIXTURE)['화산리'], {
    ok: true,
    grades: { pm10: '좋음', pm25: '좋음', o3: '보통', no2: '좋음', so2: '좋음', co: '좋음' },
    time: '2026-11-29 09:00',
  });
});

test('AK-3 울산항 PM10·PM2.5 "2" → 보통', a, () => {
  const g = A.parseSidoRealtime(FIXTURE)['울산항'].grades;
  assert.equal(g.pm10, '보통');
  assert.equal(g.pm25, '보통');
});

test('AK-4 웅촌면 PM2.5 → 좋음 (pm25Grade "1"을 씀, pm25Grade1h "2"가 아님)', a, () => {
  assert.equal(A.parseSidoRealtime(FIXTURE)['웅촌면'].grades.pm25, '좋음');
});

test('AK-5 코드 "3"·"4" → 나쁨·매우나쁨', a, () => {
  const g = A.parseSidoRealtime(oneRow({ pm10Grade: '3', pm25Grade: '4', so2Grade: '3', coGrade: '4' }))['화산리'].grades;
  assert.equal(g.pm10, '나쁨');
  assert.equal(g.pm25, '매우나쁨');
  assert.equal(g.so2, '나쁨');
  assert.equal(g.co, '매우나쁨');
});

test('AK-6 그 밖의 값("", null, "-", "5", "0", 숫자 3) → null', a, () => {
  for (const v of ['', null, '-', '5', '0', 3]) {
    const g = A.parseSidoRealtime(oneRow({ pm25Grade: v, no2Grade: v }))['화산리'].grades;
    assert.equal(g.pm25, null, `pm25 ${JSON.stringify(v)}`);
    assert.equal(g.no2, null, `no2 ${JSON.stringify(v)}`);
    assert.equal(g.pm10, '좋음');
  }
});

test('AK-7 등급 필드가 없는 행 → 그 항목 null', a, () => {
  const g = A.parseSidoRealtime(oneRow({ pm10Grade: undefined, o3Grade: undefined }))['화산리'].grades;
  assert.equal(g.pm10, null);
  assert.equal(g.o3, null);
  assert.deepEqual(Object.keys(g).sort(), [...KEYS].sort());
});

test('AK-8 연결: stationConfirmed — 정상 true / PM2.5만 null → false(W-0 경로)', needAll(a, need(gradeMod, 'stationConfirmed')), () => {
  assert.equal(GR.stationConfirmed(A.parseSidoRealtime(FIXTURE)['화산리']), true);
  assert.equal(GR.stationConfirmed(A.parseSidoRealtime(oneRow({ pm25Grade: '' }))['화산리']), false);
});

test('AK-9 연결: so2Grade "3" → decideWindowAdvice W-1', needAll(a, need(gradeMod, 'decideWindowAdvice')), () => {
  const station = A.parseSidoRealtime(oneRow({ so2Grade: '3' }))['화산리'];
  const text = {
    w1: 'W1', w1Reason: () => 'r', w0Low: 'W0', noStation: 'n',
    '낮음': { headline: 'L', reason: 'l' }, '보통': { headline: 'M', reason: 'm' }, '높음': { headline: 'H', reason: 'h' },
  };
  const r = GR.decideWindowAdvice({ grade: '낮음', reasonKey: 'default', station, alert: null, text });
  assert.equal(r.rule, 'W-1');
});

test('AK-10 resultCode ≠ "00" → 오류', a, () => {
  const j = clone();
  j.response.header.resultCode = '30';
  assert.throws(() => A.parseSidoRealtime(j), /30/);
});
