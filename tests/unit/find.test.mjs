// F-02b 1단계 — 위치 미확인 사업장 넓게 찾기 (tools/lib/find.js, 순수 함수)
// 카드 tasks/F-02b.md 1단계: 1~5종·영업 상태 전부, 이름 변형(카드 고정 목록), 주소 일치, 카카오 주소 좌표 해석
// 인허가 레코드는 PRD 10.2.1 필드명으로 만든 가짜 값이다. 카카오 응답은 docs/api-facts.md 9절 ✅ 필드만 쓴다.
// 테스트 번호는 카드에 없어 FIND-x로 붙인다(FAC-x는 2단계 반영 테스트).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const f = await load('tools/lib/find.js');
const F = f.mod || {};

let seq = 0;
function P(name, cls, over = {}) {
  seq += 1;
  return {
    BPLC_NM: name,
    BTP_NM: `${cls}종`,
    SALS_STTS_CD: '01',
    SALS_STTS_NM: '영업/정상',
    CRD_INFO_X: String(400000 + seq * 1000),
    CRD_INFO_Y: String(230000 + seq * 1000),
    ROAD_NM_ADDR: `울산광역시 남구 테스트로 ${seq}`,
    LOTNO_ADDR: '',
    TPBIZ_SE_NM: '',
    MNG_NO: `T${seq}`,
    ...over,
  };
}
const CLOSED = { SALS_STTS_CD: '03', SALS_STTS_NM: '폐업' };
const names = (list) => list.map((c) => c.record.BPLC_NM);

test('FIND-1 widePool: 1~5종 + 영업 상태 전부(폐업·휴업 포함), 종별 해석 불가·이름 빈 것은 뺌', need(f, 'widePool'), () => {
  const recs = [P('가', 1), P('나', 5, CLOSED), P('다', 4, { SALS_STTS_CD: '02', SALS_STTS_NM: '휴업' }), P('라', 3, { BTP_NM: '' }), P('', 2)];
  assert.deepEqual(F.widePool(recs).map((r) => r.BPLC_NM), ['가', '나', '다']);
});

test('FIND-2 이름 일치·포함: 정규화 뒤 비교, 끝 공백 원문도 일치', need(f, 'findCandidates'), () => {
  const recs = [P('(주)한림토건 울산공장', 4, CLOSED), P('한림토건', 5), P('무관한회사', 1)];
  const got = F.findCandidates('(주)한림토건 울산공장 ', recs);
  assert.deepEqual(names(got), ['(주)한림토건 울산공장', '한림토건']);
  assert.ok(got[0].relations.includes('일치'));
  assert.ok(got[1].relations.includes('포함') || got[1].relations.includes('핵심명'));
});

test('FIND-3 핵심명 부분 일치: "주식회사 다원알로이 울산공장" → 인허가 "다원알로이(주)온산공장"', need(f, 'findCandidates'), () => {
  const got = F.findCandidates('주식회사 다원알로이 울산공장', [P('다원알로이(주)온산공장', 2), P('다원산업', 2)]);
  assert.deepEqual(names(got), ['다원알로이(주)온산공장']);
  assert.ok(got[0].relations.includes('핵심명'));
});

test('FIND-4 이름 변형(카드 고정 목록): 엘에스엠앤엠 ↔ 엘에스니꼬·LS-Nikko', need(f, 'findCandidates'), () => {
  const recs = [P('엘에스니꼬동제련(주)', 1), P('LS-Nikko동제련', 2, CLOSED), P('엘에스전선', 1)];
  const got = F.findCandidates('엘에스엠앤엠(주)', recs);
  assert.deepEqual(names(got).sort(), ['LS-Nikko동제련', '엘에스니꼬동제련(주)'].sort());
  for (const c of got) assert.ok(c.relations.includes('변형'));
});

test('FIND-5 이름 변형: 울산 지피에스 ↔ 울산GPS(영문)', need(f, 'findCandidates'), () => {
  const got = F.findCandidates('울산 지피에스 주식회사', [P('울산GPS(주)', 1), P('지피에스테크', 4), P('무관', 1)]);
  assert.deepEqual(names(got).sort(), ['울산GPS(주)', '지피에스테크'].sort());
});

test('FIND-6 한화온산공장: 핵심명 "한화"만으로는 찾지 않고 "한화" + "온산" 둘 다 있어야 함', need(f, 'findCandidates'), () => {
  const recs = [P('한화솔루션 울산1공장', 1), P('(주)한화 온산사업장', 2), P('한화에너지', 3, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 테스트로 1' })];
  const got = F.findCandidates('㈜한화온산공장', recs);
  assert.deepEqual(names(got).sort(), ['(주)한화 온산사업장', '한화에너지'].sort());
});

test('FIND-7 주소 일치: "산암로 148"은 같은 건물번호만(1480·14 제외), 지번 주소만 있어도 봄', need(f, 'findCandidates'), () => {
  const recs = [
    P('갑회사', 1, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 산암로 148' }),
    P('을회사', 1, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 산암로 148-3' }),
    P('병회사', 1, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 산암로 1480' }),
    P('정회사', 1, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 산암로 14' }),
    P('무회사', 1, { ROAD_NM_ADDR: '', LOTNO_ADDR: '울산광역시 울주군 온산읍 산암로148' }),
  ];
  const got = F.findCandidates('엘에스엠앤엠(주)', recs);
  assert.deepEqual(names(got).sort(), ['갑회사', '무회사', '을회사'].sort());
  for (const c of got) assert.ok(c.relations.includes('주소 일치'));
});

test('FIND-8 정렬: 관계가 강한 순(일치 → 포함 → 변형 → 핵심명 → 주소), 같으면 영업 중 먼저', need(f, 'findCandidates'), () => {
  const recs = [
    P('갑', 1, { ROAD_NM_ADDR: '울산광역시 울주군 온산읍 화산1길 30' }),
    P('다원알로이', 2, CLOSED),
    P('다원알로이(주)', 2),
  ];
  const got = F.findCandidates('주식회사 다원알로이 울산공장', recs);
  assert.deepEqual(names(got), ['다원알로이(주)', '다원알로이', '갑']);
});

test('FIND-9 변형 목록 밖 사업장은 이름(일치·포함·핵심명)만 본다', need(f, 'findCandidates', 'hintFor'), () => {
  assert.equal(F.hintFor('금풍에너지'), null);
  const got = F.findCandidates('금풍에너지', [P('금풍에너지(주)', 3, CLOSED), P('에너지파크', 1)]);
  assert.deepEqual(names(got), ['금풍에너지(주)']);
});

test('FIND-10 pickGeocode: status "OK" + 결과 1건만 좌표(x=경도, y=위도 문자열)', need(f, 'pickGeocode'), () => {
  const one = { address_name: '울산 남구 용잠로 1', address_type: 'ROAD_ADDR', x: '129.35', y: '35.48', address: { region_1depth_name: '울산' } };
  assert.deepEqual(F.pickGeocode([one], 'OK'), { state: 'ok', lat: 35.48, lng: 129.35, address_name: '울산 남구 용잠로 1', address_type: 'ROAD_ADDR', ulsan: true });
  assert.equal(F.pickGeocode([one, one], 'OK').state, 'multi');
  assert.equal(F.pickGeocode([one, one], 'OK').count, 2);
  // 0건 응답 모양은 ❓(api-facts 9절) — status 값에 기대지 않고 "OK + 1건이 아님"으로만 판단
  assert.equal(F.pickGeocode([], 'ZERO_RESULT').state, 'none');
  assert.equal(F.pickGeocode(null, 'ERROR').state, 'none');
  assert.equal(F.pickGeocode([{ ...one, x: 'abc' }], 'OK').state, 'none');
  assert.equal(F.pickGeocode([{ ...one, address: { region_1depth_name: '부산' } }], 'OK').ulsan, false);
});

test('FIND-11 geocodeQuery: 도로명 주소 우선, 없으면 지번, 둘 다 없으면 빈 문자열', need(f, 'geocodeQuery'), () => {
  assert.equal(F.geocodeQuery({ ROAD_NM_ADDR: ' 울산광역시 남구 용잠로 1 ', LOTNO_ADDR: '지번' }), '울산광역시 남구 용잠로 1');
  assert.equal(F.geocodeQuery({ ROAD_NM_ADDR: '', LOTNO_ADDR: '울산광역시 북구 연암동 1' }), '울산광역시 북구 연암동 1');
  assert.equal(F.geocodeQuery({}), '');
});
