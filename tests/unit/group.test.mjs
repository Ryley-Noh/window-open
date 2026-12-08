// F-UI2 3단계 지도 겹침 정리 (사람 결정 12/6 D-1 A·D-2 A, PRD 9.4·9.4.1·8.5·13장)
// planLabels(facilities, focusedId) — 순수 함수(DOM·카카오 없음). 화면 배치만 정하고 판정과 무관
// GROUP-1 같은 좌표(0m) 이름표 묶기 / GROUP-2 이름 글자는 상위 3곳·고른 사업장만, 나머지는 모양 아이콘
// GROUP-3 묶음 대표 이름 / GROUP-4 대표점 ◦는 상위 3곳 + 고른 사업장만 / GROUP-5 묶는 거리 0 / GROUP-6 도형 없는 사업장
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const mapMod = await load('js/ui/map.js');
const N = need(mapMod, 'planLabels');
// UI-5 B2: "외 {n}곳"은 rules.json text.ui.map.labelMore — 화면과 같이 text를 넘긴다(기대 문장은 그대로)
const TEXT = JSON.parse(readFileSync(new URL('../../config/rules.json', import.meta.url), 'utf8')).text;
const plan = (fs, focused) => mapMod.mod.planLabels(fs, focused, TEXT);

const circle = (lat, lng, r = 0.5) => [{ type: 'circle', lat, lng, r_km: r, origin: 'manual' }];
const fac = (id, o = {}) => ({
  id, label: id, level_pct: 10, precision: 'A', shapes: circle(35.5, 129.3), top: false,
  score: { inside: false, total: 0 }, point: null, ...o,
});

test('GROUP-1 같은 좌표 사업장 2곳 → 이름표 1개(ids 2개), 다른 좌표는 따로', N, () => {
  const fs = [
    fac('SK에너지', { top: true }), fac('SK지오센트릭'),
    fac('다른곳', { shapes: circle(35.51, 129.3) }),
  ];
  const { labels } = plan(fs, null);
  assert.equal(labels.length, 2);
  const g = labels.find((l) => l.ids.length === 2);
  assert.deepEqual(g.ids, ['SK에너지', 'SK지오센트릭']);
  assert.deepEqual([g.lat, g.lng], [35.5, 129.3]);
  assert.ok(g.showName);
  assert.equal(g.leadId, 'SK에너지');
  assert.match(g.text, /SK에너지 외 1곳/);
  assert.deepEqual(g.names, ['SK에너지', 'SK지오센트릭'], '스크린리더·title용 이름 전부');
});

test('GROUP-2 이름 글자는 상위 3곳·고른 사업장만 — 나머지는 모양 아이콘만(이름은 names에)', N, () => {
  const fs = [
    fac('A', { top: true, shapes: circle(35.50, 129.30) }),
    fac('B', { shapes: circle(35.52, 129.30), level_pct: 80 }),
    fac('C', { shapes: circle(35.54, 129.30), level_pct: null }),
  ];
  const by = (r, id) => r.labels.find((l) => l.ids.includes(id));
  const r = plan(fs, null);
  assert.equal(by(r, 'A').showName, true);
  assert.match(by(r, 'A').text, /^● A · 대략 ±0\.5km$/);
  assert.equal(by(r, 'B').showName, false);
  assert.equal(by(r, 'B').text, '▲', '모양 아이콘만(색 + 모양)');
  assert.equal(by(r, 'C').text, '○');
  assert.deepEqual(by(r, 'B').names, ['B']);
  // B를 고르면 B도 이름
  const r2 = plan(fs, 'B');
  assert.equal(by(r2, 'B').showName, true);
  assert.match(by(r2, 'B').text, /B · 대략/);
  assert.equal(by(r2, 'B').focused, true);
  assert.equal(by(r2, 'A').focused, false);
});

test('GROUP-3 묶음 대표 이름 — 고른 사업장 > 상위 3곳 > 첫 사업장, 아무도 이름 대상이 아니면 아이콘', N, () => {
  const fs = [fac('P'), fac('Q', { top: true }), fac('R')];
  assert.equal(plan(fs, null).labels[0].leadId, 'Q');
  assert.equal(plan(fs, 'R').labels[0].leadId, 'R');
  assert.match(plan(fs, 'R').labels[0].text, /R 외 2곳/);
  const none = plan([fac('P'), fac('R')], null).labels[0];
  assert.equal(none.showName, false);
  assert.equal(none.leadId, 'P');
  assert.deepEqual(none.ids, ['P', 'R']);
});

test('GROUP-4 대표점 ◦는 상위 3곳 + 고른 사업장만 (point 있고 구역 안 아님)', N, () => {
  const pt = { lat: 35.49, lng: 129.29 };
  const fs = [
    fac('T', { top: true, point: pt, shapes: circle(35.50, 129.30) }),
    fac('U', { point: pt, shapes: circle(35.52, 129.30) }),
    fac('V', { top: true, point: pt, score: { inside: true, total: 6 }, shapes: circle(35.54, 129.30) }),
    fac('W', { top: true, point: null, shapes: circle(35.56, 129.30) }),
  ];
  assert.deepEqual(plan(fs, null).dots.map((d) => d.id), ['T']);
  assert.deepEqual(plan(fs, 'U').dots.map((d) => d.id), ['T', 'U']);
  assert.deepEqual(plan(fs, 'U').dots[1], { id: 'U', label: 'U', lat: pt.lat, lng: pt.lng });
});

test('GROUP-5 묶는 거리 = 같은 좌표(0m) — 약 11m 떨어지면 묶지 않는다', N, () => {
  assert.equal(mapMod.mod.LABEL_MERGE_KM, 0);
  const fs = [fac('A'), fac('B', { shapes: circle(35.5001, 129.3) })];
  assert.equal(plan(fs, null).labels.length, 2);
});

test('GROUP-6 도형이 없는 사업장은 이름표·◦ 없음, 구역(site)은 꼭짓점 평균 위치', N, () => {
  const ring = [{ lat: 35.0, lng: 129.0 }, { lat: 35.2, lng: 129.0 }, { lat: 35.2, lng: 129.2 }, { lat: 35.0, lng: 129.2 }];
  const fs = [
    fac('없음', { shapes: [], top: true, point: { lat: 35, lng: 129 } }),
    fac('구역', { shapes: [{ type: 'site', origin: 'vworld', rings: [ring] }], precision: 'B' }),
  ];
  const r = plan(fs, null);
  assert.equal(r.labels.length, 1);
  assert.deepEqual(r.labels[0].ids, ['구역']);
  assert.ok(Math.abs(r.labels[0].lat - 35.1) < 1e-9 && Math.abs(r.labels[0].lng - 129.1) < 1e-9);
  assert.deepEqual(r.dots, []);
});

test('GROUP-7 입력 순서 그대로(judge 정렬), 입력을 바꾸지 않음', N, () => {
  const fs = [fac('A', { top: true, shapes: circle(35.6, 129.3) }), fac('B', { shapes: circle(35.5, 129.3) })];
  const copy = JSON.parse(JSON.stringify(fs));
  assert.deepEqual(plan(fs, null).labels.map((l) => l.leadId), ['A', 'B']);
  assert.deepEqual(fs, copy);
});

// C2·reviewer 1·2(사람 결정 12/6): 접근성 — 사업장마다 배출 수준·정확도·고름 상태를 넘겨 화면이 aria-pressed·aria-label·title에 쓴다
test('GROUP-8 members — 사업장마다 id·이름·배출 수준·정확도·focused', N, () => {
  const fs = [fac('P', { top: true }), fac('Q', { level_pct: 80, precision: 'C', shapes: circle(35.5, 129.3) })];
  const g = plan(fs, 'Q').labels[0];
  assert.deepEqual(g.members, [
    { id: 'P', name: 'P', levelName: '기준보다 크게 낮음', precision: '대략 ±0.5km', focused: false },
    { id: 'Q', name: 'Q', levelName: '기준에 가까움', precision: '구역(직접 작성)', focused: true },
  ]);
  assert.equal(plan(fs, null).labels[0].members.every((m) => m.focused === false), true);
});
