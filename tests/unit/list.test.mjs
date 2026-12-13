// LIST-1~3, SITE-M — 목록 밖 TMS 사업장 안전장치와 대형 단지 멤버 (tasks/F-02d.md, PRD 8.3 (11) v0.8.6, 10.2.5) — 네트워크 없이
// addUnlisted(facilities, tms) → { facilities, unlisted } : TMS 응답에만 있는 이름을 { tms_name, shapes: [] }로 덧붙임
// mergeRealNames(facilities, tmsNames) → 이름[] : AI 해설 실명 검사 목록(facilities.json + TMS 응답 이름)
// 두 함수는 js/main.js에 있다. main.js는 불러오는 순간 화면을 건드려 Node에서 import할 수 없어, 함수 원문만 떼어 실행한다(복사본 아님)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { judge } from '../../js/core/grade.js';
import { attachSites, facilityRings } from '../../js/core/siteShapes.js';
import { toZone } from '../../js/core/sites.js';
import { parseTms } from '../../js/core/tmsParse.js';
import { validateExplain } from '../../js/core/explain.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const readJson = (p) => JSON.parse(read(p));
const MAIN = read('js/main.js');

// main.js의 export 함수 하나를 원문 그대로 실행 가능한 함수로(바깥 변수를 쓰면 ReferenceError로 드러난다)
function fromMain(name) {
  const m = new RegExp(`^export (function ${name}\\([\\s\\S]*?^\\})`, 'm').exec(MAIN);
  assert.ok(m, `js/main.js에 export function ${name} 없음`);
  return new Function(`'use strict'; return (${m[1]});`)();
}
// 함수 본문 원문(연결 확인용)
function bodyOf(name) {
  const m = new RegExp(`^(?:export )?(?:async )?function ${name}\\([\\s\\S]*?^\\}`, 'm').exec(MAIN);
  assert.ok(m, `js/main.js에 ${name} 없음`);
  return m[0];
}

const FACILITIES = readJson('data/facilities.json').facilities;
const TMS = parseTms(readJson('tests/fixtures/tms_ulsan.sample.json').response.body.items);
const COMPLEXES = readJson('data/complexes.json').complexes;
const SOIL = 'S-OIL㈜ 온산공장';
const HOMES = [ // main.js EXAMPLES와 같은 3곳
  { lat: 35.5285, lng: 129.3345 }, { lat: 35.435116, lng: 129.313395 }, { lat: 35.565378, lng: 129.126114 },
];

const judgeWith = (facilities, home, vec, wsd = 2.3) => {
  const level = new Map(TMS.map((t) => [t.name, t.levelPct]));
  return judge({
    facilities: facilities.map((f) => ({ id: f.tms_name, name: f.tms_name, rings: facilityRings(f), levelPct: level.get(f.tms_name) ?? null })),
    home, wind: { vec, wsd }, phi: 45, stagnation: null, station: null, radiusKm: 10,
  });
};

// ---------- LIST-1 ----------
test('LIST-1 TMS 응답에만 있는 이름 → 위치 미확인으로 세고, 점수·등급·사업장별 결과는 그대로', () => {
  const addUnlisted = fromMain('addUnlisted');
  const old = FACILITIES.filter((f) => f.tms_name !== SOIL); // 목록에 에쓰오일이 없던 상황
  const out = addUnlisted(old, TMS);
  assert.deepEqual(out.unlisted, [SOIL]);
  assert.equal(out.facilities.length, old.length + 1);
  assert.deepEqual(out.facilities.at(-1), { tms_name: SOIL, shapes: [] });
  for (const home of HOMES) {
    for (const [vec, wsd] of [[0, 2.3], [90, 2.3], [180, 2.3], [270, 2.3], [0, 0.2]]) { // 마지막은 정온
      const { unlocated: before, ...restBefore } = judgeWith(old, home, vec, wsd);
      const { unlocated: after, ...restAfter } = judgeWith(out.facilities, home, vec, wsd);
      assert.equal(after, before + 1);
      assert.deepEqual(restAfter, restBefore);
    }
  }
});

test('LIST-1 같은 이름은 한 번만, 여러 곳이면 응답 순서대로, 입력은 바꾸지 않음', () => {
  const addUnlisted = fromMain('addUnlisted');
  const list = [{ tms_name: '가상A', shapes: [] }];
  const tms = [{ name: '가상C' }, { name: '가상A' }, { name: '가상B' }, { name: '가상C' }];
  const copy = JSON.stringify([list, tms]);
  const out = addUnlisted(list, tms);
  assert.deepEqual(out.unlisted, ['가상C', '가상B']);
  assert.deepEqual(out.facilities.map((f) => f.tms_name), ['가상A', '가상C', '가상B']);
  assert.equal(JSON.stringify([list, tms]), copy);
});

test('LIST-1 연결: buildRealView가 판정 입력을 addUnlisted 결과로 만들고, 이름·수를 console.warn으로 한 번 남김', () => {
  const body = bodyOf('buildRealView');
  assert.match(body, /addUnlisted\(\s*snap\.facilities,\s*snap\.tms\s*\)/);
  assert.match(body, /attachSites\(\s*listed\.facilities,/);
  assert.match(body, /warnUnlisted\(\s*listed\.unlisted\s*\)/);
  const warn = bodyOf('warnUnlisted');
  // 같은 목록으로 다시 판정해도(구역이 늦게 온 경우 등) 한 번만
  const calls = [];
  const run = new Function('console', `let unlistedWarned = ''; ${warn}; return warnUnlisted;`)({ warn: (...a) => calls.push(a.join(' ')) });
  run([]);
  assert.equal(calls.length, 0);
  run([SOIL, '가상B']);
  run([SOIL, '가상B']);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('2곳') && calls[0].includes(SOIL) && calls[0].includes('가상B'), calls[0]);
});

// ---------- LIST-2 ----------
test('LIST-2 목록 밖 사업장이 없으면(응답 없음 포함) 사업장 목록을 그대로 돌려줌', () => {
  const addUnlisted = fromMain('addUnlisted');
  for (const tms of [TMS, [], null, undefined]) {
    const out = addUnlisted(FACILITIES, tms);
    assert.equal(out.facilities, FACILITIES); // 같은 배열 → 판정 입력이 이전과 같다
    assert.deepEqual(out.unlisted, []);
  }
});

// ---------- LIST-3 ----------
test('LIST-3 목록 밖 이름도 AI 해설 실명 검사에 걸림', () => {
  const mergeRealNames = fromMain('mergeRealNames');
  const old = FACILITIES.filter((f) => f.tms_name !== SOIL);
  const leak = { summary: `${SOIL} 쪽에서 바람이 불어요.`, measured_vs_estimated: '바람으로 추정했어요.', things_to_check: ['바람 방향을 다시 확인하세요.'] };
  const check = (realNames) => validateExplain(leak, { window_rule: 'W-2', window_advice: '' }, { realNames });
  assert.equal(check(old.map((f) => f.tms_name)).ok, true); // 예전 목록만으로는 못 잡던 상황
  const merged = mergeRealNames(old, TMS.map((t) => t.name));
  assert.equal(check(merged).reason, 'realName');
  assert.equal(new Set(merged).size, merged.length);
  for (const f of old) assert.ok(merged.includes(f.tms_name));
  // 한쪽을 읽지 못해도 나머지로 검사한다
  assert.deepEqual(mergeRealNames(null, ['가상A']), ['가상A']);
  assert.deepEqual(mergeRealNames([{ tms_name: '가상B' }], undefined), ['가상B']);
});

test('LIST-3 연결: 판정 결과의 TMS 이름이 해설 실명 목록으로 들어가고, LLM 입력 만들기(buildExplainInput)는 그 이름을 쓰지 않음', () => {
  assert.match(bodyOf('buildRealView'), /tms_names:/);
  assert.match(bodyOf('runExplain'), /mergeRealNames\([^;]*vm\.tms_names\)/);
  assert.ok(!read('js/core/explain.js').includes('tms_names'));
});

// ---------- SITE-M ----------
test('SITE-M SK 구역 멤버 4곳은 구역 도형 하나를 함께 쓰고, NC울산·어프로티움 2공장은 원 그대로', () => {
  const sk = COMPLEXES.find((c) => c.site_id === 'complex-sk-ulsan');
  const members = ['(주)에스케이에너지', 'SK지오센트릭(주)', '에스케이온㈜SK엔무브울산CLX', 'SK picglobal㈜'];
  assert.deepEqual([...sk.members].sort(), [...members].sort());
  const { lat, lng } = sk.center;
  const ring = [{ lat, lng }, { lat: lat + 0.01, lng }, { lat: lat + 0.01, lng: lng + 0.01 }]; // 가짜 구역
  const out = attachSites(FACILITIES, [toZone(sk, { ring, precisionM: 5 })]);
  const by = new Map(out.map((f) => [f.tms_name, f]));
  for (const n of members) {
    assert.deepEqual(by.get(n).shapes.map((s) => [s.type, s.site_id]), [['site', 'complex-sk-ulsan']], n);
    assert.deepEqual(facilityRings(by.get(n)), [ring], n);
  }
  for (const n of ['NC울산㈜', '어프로티움(주) 울산 제2공장']) {
    assert.deepEqual(by.get(n), FACILITIES.find((f) => f.tms_name === n), n);
    assert.deepEqual(by.get(n).shapes.map((s) => s.type), ['circle'], n);
  }
});

test('SITE-M 에쓰오일 단지 — 확정값(사람 결정 12/11)과 facilities.json 원 중심 일치, 구역이 없으면 원 r 1km', () => {
  const c = COMPLEXES.find((x) => x.site_id === 'complex-soil-onsan');
  assert.deepEqual(c.members, [SOIL]);
  assert.equal(c.grid, 2);
  assert.equal(c.max_area_km2, 1.9);
  const [s] = FACILITIES.find((f) => f.tms_name === SOIL).shapes;
  assert.deepEqual([s.type, s.lat, s.lng, s.r_km], ['circle', c.center.lat, c.center.lng, 1]);
});
