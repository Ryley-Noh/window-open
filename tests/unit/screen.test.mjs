// F-02d 6단계 SCREEN-1~4 — 전수 비교 분류(tools/screen-sites.js, PRD v0.8.6 10.2.5). 가짜 입력만 쓴다(브이월드 호출·좌표 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const s = await load('tools/screen-sites.js');
const S = s.mod || {};
const N = need(s, 'classifySite', 'mixedGroups');
// 원 r 0.5km(면적 약 0.785km²), 구역 작고 안 섞임 = 원 유지
const base = { member: false, code: null, areaKm2: 0.2, farKm: 0.4, rKm: 0.5, others: [] };
const cls = (o) => S.classifySite({ ...base, ...o });

test('SCREEN-1 ① 후보 — 안 섞였고 구역이 원보다 큼(원 밖으로 0.4km 미만)', N, () => {
  assert.equal(cls({ areaKm2: 0.9, farKm: 0.8 }), 'candidate');
  assert.equal(cls({ areaKm2: 0.7, farKm: 0.8 }), 'keep'); // 원보다 작으면 후보 아님
  assert.equal(cls({}), 'keep');
});

test('SCREEN-2 ② 이웃과 섞임 — 다른 사업장이 안에 있으면 크기와 무관, 묶음은 이어진 것끼리 하나', N, () => {
  assert.equal(cls({ others: ['나'] }), 'mixed');
  assert.equal(cls({ others: ['나'], areaKm2: 1.4, farKm: 1.4 }), 'mixed'); // ③보다 먼저
  const rows = [
    { name: '가', cls: 'mixed', others: ['나'] }, { name: '나', cls: 'mixed', others: ['다'] }, { name: '다', cls: 'mixed', others: ['나'] },
    { name: '라', cls: 'mixed', others: ['마'] }, { name: '마', cls: 'keep', others: [] }, { name: '바', cls: 'candidate', others: [] },
  ];
  assert.deepEqual(S.mixedGroups(rows), [['가', '나', '다'], ['라', '마']]);
});

test('SCREEN-3 ③ 확인 불가 — 안 섞였지만 원 밖으로 0.4km 이상(경계 포함), 원보다 커도 ③이 먼저', N, () => {
  assert.equal(cls({ farKm: 0.9 }), 'unclear');      // 0.9 - 0.5 = 0.4(부동소수)
  assert.equal(cls({ farKm: 0.89 }), 'keep');
  assert.equal(cls({ areaKm2: 1.38, farKm: 1.39 }), 'unclear');
});

test('SCREEN-4 ④ 방식 불가 — 구역을 못 만든 곳. 조회 실패는 따로, 대형 단지 멤버는 먼저', N, () => {
  for (const code of ['seed-not-found', 'too-few-vertices', 'edge']) assert.equal(cls({ code, areaKm2: null, farKm: null }), 'impossible');
  assert.equal(cls({ code: 'TIMEOUT', areaKm2: null, farKm: null }), 'failed');
  assert.equal(cls({ member: true, others: ['나'] }), 'complex');
  assert.equal(cls({ member: true, code: 'edge' }), 'complex');
});
