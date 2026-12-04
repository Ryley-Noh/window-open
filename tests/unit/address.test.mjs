// F-01 주소 검색 — 위치별 격자·가까운 측정소·후보 정리·캐시 키 (ADDR-1~4)
// 카드: tasks/F-01.md 2단계. PRD v0.8.3 10.3(격자 변환, V-9)·10.6(가까운 측정소 고르기)·10.8(카카오 services)
// fixture: tests/fixtures/airkorea_stations.sample.json(측정소 24곳), tests/fixtures/kakao_address.sample.json(주소 검색 5건)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';
import { destination } from '../../js/core/geo.js';

const gridMod = await load('js/core/kmaGrid.js');
const G = gridMod.mod || {};
const stationMod = await load('js/core/station.js');
const ST = stationMod.mod || {};
const kakaoMod = await load('js/api/kakaoLocal.js');
const K = kakaoMod.mod || {};

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

// 측정소 목록 — data/stations.json과 같은 변환(stationName·dmX(위도)·dmY(경도)·mangName)
const STATIONS = fixture('airkorea_stations.sample.json').response.body.items.map((s) => ({
  name: s.stationName, lat: Number(s.dmX), lng: Number(s.dmY), mang: s.mangName,
}));

// F-REAL 예시 3곳 좌표(js/main.js EXAMPLES와 같은 값)
const EX = {
  yaeum: { lat: 35.5285, lng: 129.3345 },
  deoksin: { lat: 35.435116, lng: 129.313395 },
  eonyang: { lat: 35.565378, lng: 129.126114 },
};

// 카카오 주소 검색 응답(1단계 저장본) — 검색어로 찾는다
const KAKAO = fixture('kakao_address.sample.json');
const kakao = (query) => KAKAO.find((e) => e.query === query).addressSearch;

// ---------- ADDR-1 격자 변환 ----------
test('ADDR-1 latLonToGrid 서울시청(37.5665, 126.978) → (60, 127) — 기상청 활용가이드 예시', need(gridMod, 'latLonToGrid'), () => {
  assert.deepEqual(G.latLonToGrid(37.5665, 126.978), { nx: 60, ny: 127 });
});

// V-9: 엑셀 격자표 값으로 확인한 뒤 기대값으로 넣는다(카드). 확인 전이라 todo — 변환식 계산값만 PRD 10.3에 적혀 있음
test('ADDR-1 latLonToGrid 울산 3곳 — 야음동 102·84, 덕신리 102·81, 언양읍 98·84 (V-9 격자표 확인 전)', { todo: 'V-9 엑셀 격자표 확인 전' }, () => {
  assert.deepEqual(G.latLonToGrid(EX.yaeum.lat, EX.yaeum.lng), { nx: 102, ny: 84 });
  assert.deepEqual(G.latLonToGrid(EX.deoksin.lat, EX.deoksin.lng), { nx: 102, ny: 81 });
  assert.deepEqual(G.latLonToGrid(EX.eonyang.lat, EX.eonyang.lng), { nx: 98, ny: 84 });
});

// ---------- ADDR-2 가까운 측정소 ----------
test('ADDR-2 nearestStation 예시 3곳 → 삼산동 1.79 · 덕신리 0.63 · 삼남읍 1.35 km', need(stationMod, 'nearestStation'), () => {
  const cases = [
    [EX.yaeum, '삼산동', 1.79],
    [EX.deoksin, '덕신리', 0.63],
    [EX.eonyang, '삼남읍', 1.35],
  ];
  for (const [home, name, km] of cases) {
    const r = ST.nearestStation(home, STATIONS);
    assert.equal(r.name, name);
    assert.equal(r.mang, '도시대기');
    assert.equal(r.roadside, false);
    assert.ok(Math.abs(r.km - km) <= 0.01, `${name} ${r.km}km (기대 ${km} ± 0.01)`);
  }
});

// 화면이 실제로 읽는 data/stations.json이 fixture 변환과 같은지(F-01 검토 H) — 사람이 데이터를 바꾸면 여기서 알린다
test('ADDR-2 data/stations.json = 측정소 fixture 변환(24곳, 이름·좌표·측정망)', () => {
  const data = JSON.parse(readFileSync(new URL('../../data/stations.json', import.meta.url), 'utf8'));
  assert.deepEqual(data.stations, STATIONS);
});

test('ADDR-2 nearestStation 도로변대기·항만이 가장 가까우면 roadside: true', need(stationMod, 'nearestStation'), () => {
  const sanup = STATIONS.find((s) => s.name === '산업로');
  const port = STATIONS.find((s) => s.name === '울산항');
  // 산업로 측정소 바로 옆(북쪽 50m)
  const r1 = ST.nearestStation(destination(sanup, 0, 0.05), STATIONS);
  assert.equal(r1.name, '산업로');
  assert.equal(r1.mang, '도로변대기');
  assert.equal(r1.roadside, true);
  // 울산항 측정소 바로 옆(남쪽 50m)
  const r2 = ST.nearestStation(destination(port, 180, 0.05), STATIONS);
  assert.equal(r2.name, '울산항');
  assert.equal(r2.mang, '항만');
  assert.equal(r2.roadside, true);
});

test('ADDR-2 nearestStation 같은 거리면 이름순, 후보가 없으면 null', need(stationMod, 'nearestStation'), () => {
  const home = { lat: 35.5, lng: 129.5 };
  // 같은 위도에서 동·서로 같은 경도 차(0.25° — 2진수로 정확히 표현되는 값) → 직선거리가 정확히 같다
  const stations = [
    { name: '나동', lat: 35.5, lng: 129.75, mang: '도시대기' },
    { name: '가동', lat: 35.5, lng: 129.25, mang: '도시대기' },
  ];
  assert.equal(ST.nearestStation(home, stations).name, '가동');
  assert.equal(ST.nearestStation(home, [...stations].reverse()).name, '가동');
  assert.equal(ST.nearestStation(home, []), null);
});

// ---------- ADDR-3 카카오 응답 → 후보 (12/3 사람 결정: 도로명 주소 ROAD_ADDR만 후보) ----------
test('ADDR-3 toCandidates 도로명 주소 → 후보 모양, 울산 판정', need(kakaoMod, 'toCandidates', 'isUlsan'), () => {
  const r = K.toCandidates(kakao('삼산로 274').result, kakao('삼산로 274').status);
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.candidates, [{
    label: '울산 남구 삼산로 274', lat: 35.5389435517355, lng: 129.337132415227,
    region1: '울산', region2: '남구', region3: '삼산동', kind: 'road',
  }]);
  assert.equal(K.isUlsan(r.candidates[0]), true);

  const seoul = K.toCandidates(kakao('서울 중구 세종대로 110').result, kakao('서울 중구 세종대로 110').status);
  assert.equal(seoul.status, 'ok');
  assert.equal(seoul.candidates[0].region1, '서울');
  assert.equal(K.isUlsan(seoul.candidates[0]), false);
});

test('ADDR-3 toCandidates 동·읍·리만 입력(REGION) → 후보 없음 notRoad', need(kakaoMod, 'toCandidates'), () => {
  for (const q of ['울산 남구 야음동', '울산광역시 울주군 온산읍 덕신리', '언양읍']) {
    const r = K.toCandidates(kakao(q).result, kakao(q).status);
    assert.deepEqual(r, { status: 'notRoad', candidates: [] }, q);
  }
});

test('ADDR-3 toCandidates 최대 5개, 도로명만 남김', need(kakaoMod, 'toCandidates'), () => {
  const road = kakao('삼산로 274').result[0];
  const region = kakao('울산 남구 야음동').result[0];
  const many = [region, ...Array.from({ length: 7 }, (_, i) => ({ ...road, address_name: `울산 남구 삼산로 ${270 + i}` }))];
  const r = K.toCandidates(many, 'OK');
  assert.equal(r.status, 'ok');
  assert.equal(r.candidates.length, 5);
  assert.ok(r.candidates.every((c) => c.kind === 'road'));
  assert.equal(r.candidates[0].label, '울산 남구 삼산로 274'); // 라벨은 road_address.address_name
});

// 0건 응답은 아직 받지 못함(api-facts 9절 ❓) — { status: 'ZERO_RESULT' } 모양으로 가정(12/3 사람 결정)
test('ADDR-3 toCandidates 0건(가정: status ZERO_RESULT) → zero, 그 밖의 상태 → error', need(kakaoMod, 'toCandidates'), () => {
  assert.deepEqual(K.toCandidates([], 'ZERO_RESULT'), { status: 'zero', candidates: [] });
  assert.deepEqual(K.toCandidates(null, 'ERROR'), { status: 'error', candidates: [] });
  assert.deepEqual(K.toCandidates(undefined, 'TIMEOUT'), { status: 'error', candidates: [] });
});

// ---------- ADDR-4 캐시 키 ----------
test('ADDR-4 gridCacheKey 격자가 다르면 다른 키', need(gridMod, 'gridCacheKey'), () => {
  assert.equal(G.gridCacheKey('ncst', { nx: 102, ny: 84 }), 'ncst:102:84');
  assert.equal(G.gridCacheKey('fcst', { nx: 98, ny: 84 }), 'fcst:98:84');
  assert.notEqual(G.gridCacheKey('ncst', { nx: 102, ny: 84 }), G.gridCacheKey('ncst', { nx: 102, ny: 81 }));
  assert.notEqual(G.gridCacheKey('ncst', { nx: 102, ny: 84 }), G.gridCacheKey('ncst', { nx: 98, ny: 84 }));
  assert.notEqual(G.gridCacheKey('ncst', { nx: 102, ny: 84 }), G.gridCacheKey('fcst', { nx: 102, ny: 84 }));
});
