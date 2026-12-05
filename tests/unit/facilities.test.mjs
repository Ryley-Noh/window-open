// F-02b 2단계 — 위치 미확인 보완 반영 (FAC-2~5, 카드 tasks/F-02b.md "테스트")
// 대상: tools/lib/match.js (별칭 주소 고르기, 카카오 주소 좌표 계획·레코드), js/core/zone.js·siteShapes.js(다중 부지, 기존 코드)
// 인허가 레코드는 PRD 10.2.1 필드명으로 만든 가짜 값이다. FAC-1은 match.test.mjs에 있다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const m = await load('tools/lib/match.js');
const M = m.mod || {};
const z = await load('js/core/zone.js');
const s = await load('js/core/siteShapes.js');

let seq = 0;
function P(name, cls, over = {}) {
  seq += 1;
  return {
    BPLC_NM: name, BTP_NM: `${cls}종`, SALS_STTS_CD: '01', SALS_STTS_NM: '영업/정상',
    CRD_INFO_X: String(400000 + seq * 1000), CRD_INFO_Y: String(230000 + seq * 1000),
    ROAD_NM_ADDR: `울산광역시 남구 테스트로 ${seq}`, LOTNO_ADDR: '', TPBIZ_SE_NM: '', MNG_NO: `T${seq}`,
    ...over,
  };
}
const NO_XY = { CRD_INFO_X: '', CRD_INFO_Y: '' };

test('FAC-2 별칭 새 항목이 규칙 1~4보다 먼저: 엘에스엠앤엠 → 엘에스엠엔엠(alias)', need(m, 'matchFacility'), () => {
  const recs = [P('엘에스엠엔엠(주)', 1), P('엘에스엠앤엠', 3)]; // 규칙 1~4라면 두 번째가 exact
  const aliases = [{ tms_name: '엘에스엠앤엠(주)', permit_name: '엘에스엠엔엠(주)', method: 'alias', reason: '표기 차이(엠앤엠/엠엔엠)' }];
  const r = M.matchFacility('엘에스엠앤엠(주)', recs, aliases);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'alias');
  assert.equal(r.permit.BPLC_NM, '엘에스엠엔엠(주)');
});

test('FAC-2b 별칭 permit_addr: 같은 이름 여러 건 중 주소로 하나 고름(건물번호 뒤 숫자 이어지면 다른 번지)', need(m, 'matchFacility'), () => {
  const a = P('에이치디씨현대이피(주)', 3, { ROAD_NM_ADDR: '울산광역시 남구 사평로 20' });
  const b = P('에이치디씨현대이피(주)', 2, { ROAD_NM_ADDR: '울산광역시 울주군 청량읍 사평로 2' });
  const aliases = [{ tms_name: '에이치디씨현대이피㈜', permit_name: '에이치디씨현대이피(주)', permit_addr: '울주군 청량읍 사평로 2', method: 'manual' }];
  // 별칭 없으면 지금처럼 확인 필요
  assert.equal(M.matchFacility('에이치디씨현대이피㈜', [a, b], []).status, 'review');
  const r = M.matchFacility('에이치디씨현대이피㈜', [a, b], aliases);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'manual');
  assert.equal(r.permit, b);
  // 주소가 어느 레코드와도 맞지 않으면 매칭하지 않음(추측 금지)
  const none = M.matchFacility('에이치디씨현대이피㈜', [a, b], [{ ...aliases[0], permit_addr: '북구 없는로 1' }]);
  assert.equal(none.status, 'unmatched');
});

test('FAC-3 주소만 레코드 + 카카오 좌표 → B, source에 kakao:address, match 유지', need(m, 'matchFacility', 'toFacilityRecord', 'locationPlan'), () => {
  const rec = P('NC울산(주)', 1, { ...NO_XY, ROAD_NM_ADDR: '울산광역시 남구 용잠로 1' });
  const r = M.matchFacility('NC울산㈜', [rec], []);
  const plan = M.locationPlan('NC울산㈜', r, []);
  assert.deepEqual(plan, { query: '울산광역시 남구 용잠로 1', kind: 'permit-address', entry: null });
  // 카카오 좌표 없음(0건·여러 건) → 지금처럼 unknown, match 유지(PRD 10.2.7 v0.8.4 A안)
  const before = M.toFacilityRecord('NC울산㈜', r, null);
  assert.equal(before.grade, 'unknown');
  assert.equal(before.match.permit_name, 'NC울산(주)');
  const after = M.toFacilityRecord('NC울산㈜', r, null, { plan, lat: 35.492917, lng: 129.369663 });
  assert.equal(after.grade, 'B');
  assert.deepEqual(after.source, ['permit:15154973', 'kakao:address']);
  assert.deepEqual(after.shapes, [{ type: 'circle', lat: 35.492917, lng: 129.369663, r_km: 1, origin: 'kakao' }]);
  assert.equal(after.match.method, 'exact');
  assert.match(after.note, /카카오/);
});

test('FAC-3b 공개 주소 항목(locations.json): 인허가 주소 대신 그 주소, source에 manual 근거', need(m, 'matchFacility', 'toFacilityRecord', 'locationPlan'), () => {
  const locs = [
    { tms_name: '무림P&P㈜', address: '울산광역시 울주군 온산읍 우봉강양로 3-36', manual: '공개 사업자 주소', note: '인허가 주소 0건 — 도로명 변경 추정' },
    { tms_name: '㈜한화온산공장', address: '울산광역시 울주군 온산읍 산남길 32', manual: '공개 사업장 주소', note: '인허가 없음' },
    { tms_name: '금풍에너지', address: null, note: '인허가·공개 자료 모두 없음' },
  ];
  // ① 인허가 매칭 + 좌표 없음 + 공개 주소 → 공개 주소로 조회, match 유지
  const mu = M.matchFacility('무림P&P㈜', [P('무림P&P(주)', 1, { ...NO_XY, ROAD_NM_ADDR: '울산광역시 울주군 온산읍 우봉길 3-36' })], []);
  const muPlan = M.locationPlan('무림P&P㈜', mu, locs);
  assert.equal(muPlan.query, '울산광역시 울주군 온산읍 우봉강양로 3-36');
  assert.equal(muPlan.kind, 'manual-address');
  const muRec = M.toFacilityRecord('무림P&P㈜', mu, null, { plan: muPlan, lat: 35.4, lng: 129.3 });
  assert.equal(muRec.grade, 'B');
  assert.deepEqual(muRec.source, ['permit:15154973', 'kakao:address', 'manual:공개 사업자 주소']);
  assert.equal(muRec.match.permit_name, '무림P&P(주)');
  assert.match(muRec.note, /인허가 주소 0건/);
  // ③ 인허가 없음 + 공개 주소 → B, match null, source kakao + manual
  const hw = M.matchFacility('㈜한화온산공장', [], []);
  const hwRec = M.toFacilityRecord('㈜한화온산공장', hw, null, { plan: M.locationPlan('㈜한화온산공장', hw, locs), lat: 35.41, lng: 129.33 });
  assert.equal(hwRec.grade, 'B');
  assert.equal(hwRec.match, null);
  assert.deepEqual(hwRec.source, ['kakao:address', 'manual:공개 사업장 주소']);
  // address null → 조회 안 함, unknown + 사유
  const gp = M.matchFacility('금풍에너지', [], []);
  assert.equal(M.locationPlan('금풍에너지', gp, locs), null);
  const gpRec = M.toFacilityRecord('금풍에너지', gp, null, null, locs);
  assert.equal(gpRec.grade, 'unknown');
  assert.match(gpRec.note, /인허가·공개 자료 모두 없음/);
  // 인허가 좌표가 있으면 조회 계획 없음(인허가 좌표 우선)
  const ok = M.matchFacility('㈜카프로', [P('(주)카프로', 1)], []);
  assert.equal(M.locationPlan('㈜카프로', ok, locs), null);
});

test('FAC-4 다중 부지: 도형 2개 → 링 2개, 판정은 scoreShapes 최댓값', need(z, 'scoreShapes'), () => {
  const fac = { shapes: [
    { type: 'circle', lat: 35.40, lng: 129.30, r_km: 1, origin: 'permit' },  // 집에서 먼 쪽
    { type: 'circle', lat: 35.50, lng: 129.30, r_km: 1, origin: 'permit' },  // 집 바로 북쪽(가까움)
  ] };
  const rings = s.mod.facilityRings(fac);
  assert.equal(rings.length, 2);
  const home = { lat: 35.53, lng: 129.30 };
  const args = { home, vec: 180, phi: 45, levelPct: 50 }; // 남풍 → 풍하 북쪽, 두 부지 모두 집의 남쪽(풍상)
  const both = z.mod.scoreShapes({ ...args, rings });
  const each = rings.map((r) => z.mod.scoreShapes({ ...args, rings: [r] }).total);
  assert.equal(both.total, Math.max(...each));
});

test('FAC-5 식별 칸 없음: 결과 레코드에 대표자·전화·사업자번호 필드가 없음', need(m, 'matchFacility', 'toFacilityRecord', 'pickPermit'), () => {
  const raw = { ...P('(주)카프로', 1, NO_XY), BRNO: '000', TELNO: '000', rprsntvNm: 'x', cmpnyTelno: '000' };
  const r = M.matchFacility('㈜카프로', [M.pickPermit(raw)], []);
  const rec = M.toFacilityRecord('㈜카프로', r, null, { plan: M.locationPlan('㈜카프로', r, []), lat: 35.5, lng: 129.3 });
  const text = JSON.stringify(rec);
  for (const k of ['BRNO', 'TELNO', 'rprsntvNm', 'cmpnyTelno']) assert.ok(!text.includes(k), k);
  assert.ok(!text.includes('000'));
  assert.deepEqual(Object.keys(rec).sort(), ['grade', 'match', 'note', 'shapes', 'source', 'stack_split', 'tms_name']);
});
