// PRD 10.2.3 이름 매칭 규칙 1~5, 10.2.4 등급·도형(간이판), 10.2.5 대형 단지 탐지 — F-02 (M-1~M-14)
// PRD 8.7에 매칭용 T 번호가 없어 M-x로 붙인다. 대상: tools/lib/match.js (순수 함수)
// 인허가 레코드는 PRD 10.2.1 필드명(BPLC_NM, BTP_NM, SALS_STTS_CD, CRD_INFO_X/Y, ROAD_NM_ADDR)으로 만든 가짜 값이다.
// BTP_NM 값 형식("1종" 등)은 기술문서에 없어 "N종"이 들어 있다고만 가정한다(parseBtpClass는 숫자만 읽음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('tools/lib/match.js');
const M = m.mod || {};

const ALIASES = JSON.parse(readFileSync(new URL('../../data/aliases.json', import.meta.url), 'utf8')).aliases;

// 가짜 인허가 레코드: 이름, 종별(1~5), 덮어쓸 값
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

test('M-1 ㈜카프로 ↔ (주)카프로 → exact', need(m, 'normalizeName', 'matchFacility'), () => {
  assert.equal(M.normalizeName('㈜카프로'), M.normalizeName('(주)카프로'));
  const r = M.matchFacility('㈜카프로', [P('(주)카프로', 1), P('(주)카프로텍', 2)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'exact');
  assert.equal(r.permit.BPLC_NM, '(주)카프로');
});

test('M-2 지에스에코메탈㈜ ↔ GS에코메탈(주) → exact (GS→지에스)', need(m, 'normalizeName', 'matchFacility'), () => {
  assert.equal(M.normalizeName('지에스에코메탈㈜'), M.normalizeName('GS에코메탈(주)'));
  const r = M.matchFacility('지에스에코메탈㈜', [P('GS에코메탈(주)', 2)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'exact');
});

test('M-3 롯데케미칼㈜울산2공장 → (주)제2공장, core (규칙 4 공장 번호)', need(m, 'matchFacility'), () => {
  const r = M.matchFacility('롯데케미칼㈜울산2공장', [P('롯데케미칼(주)제1공장', 1), P('롯데케미칼(주)제2공장', 1)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'core');
  assert.equal(r.permit.BPLC_NM, '롯데케미칼(주)제2공장');
});

test('M-4 코스모화학(주) 온산공장 ↔ 코스모화학(주) → contain', need(m, 'matchFacility'), () => {
  const r = M.matchFacility('코스모화학(주) 온산공장', [P('코스모화학(주)', 1), P('한국제지(주)', 1)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'contain');
  assert.equal(r.permit.BPLC_NM, '코스모화학(주)');
});

test('M-5 정규화: 주식회사·(유) 제거, 공백·괄호·구두점 제거, 제N공장→N공장, 영문 대응', need(m, 'normalizeName'), () => {
  const N = M.normalizeName;
  assert.equal(N('주식회사 다원알로이 울산공장'), '다원알로이울산공장');
  assert.equal(N('한국넥슬렌(유)'), '한국넥슬렌');
  assert.equal(N('태광산업(주)석유화학 제3공장'), '태광산업석유화학3공장');
  assert.equal(N('무림P&P㈜'), '무림피앤피');
  assert.equal(N('SK picglobal㈜'), '에스케이PICGLOBAL');
  assert.equal(N('HD현대'), '에이치디현대');
  assert.equal(N('LS·LG·LX'), '엘에스엘지엘엑스');
  assert.equal(N('a.b-c,d'), 'ABCD');
  assert.equal(N('(주)에너지울산(울산2공장)'), '에너지울산울산2공장');
});

// M-6 별칭 — PRD 10.2.3 표 6건 + F-02b 2건(사람 결정 2026-12-05, PRD 10.2.3 표 개정은 사람) (data/aliases.json)
const ALIAS_CASES = [
  ['SK지오센트릭(주)', 'SK종합화학(주)', 'alias', 1],
  ['에스케이온㈜SK엔무브울산CLX', 'SK루브리컨츠(주)', 'alias', 1],
  ['한국동서발전㈜울산발전본부', '한국동서발전(주)울산화력본부', 'alias', 1],
  ['울산광역시 설', '울산광역시폐기물소각시설', 'manual', 2],
  ['용산케미칼(주)울산공장', '용산화학(주)', 'manual', 2],
  ['㈜에너지울산', '(주)에너지울산(울산2공장)', 'manual', 4],
  ['엘에스엠앤엠(주)', '엘에스엠엔엠(주)', 'alias', 1], // F-02b
];
// F-02b — 같은 이름 여러 건 중 주소(permit_addr)로 고르는 별칭. 매칭 확인은 facilities.test.mjs FAC-2b
const ALIAS_ADDR_CASES = [
  ['에이치디씨현대이피㈜', '에이치디씨현대이피(주)', 'manual'],
];

test('M-6 data/aliases.json은 PRD 10.2.3 표 6건 + F-02b 2건 그대로', () => {
  assert.equal(ALIASES.length, 8);
  assert.deepEqual(ALIASES.map((a) => [a.tms_name, a.permit_name, a.method]), [...ALIAS_CASES.map((c) => c.slice(0, 3)), ...ALIAS_ADDR_CASES]);
  assert.equal(ALIASES.find((a) => a.tms_name === '에이치디씨현대이피㈜').permit_addr, '울주군 청량읍 사평로 2');
});

for (const [i, [tms, permit, method, cls]] of ALIAS_CASES.entries()) {
  test(`M-6${'abcdefg'[i]} 별칭: ${tms} → ${permit} (${method})`, need(m, 'matchFacility'), () => {
    // 규칙 1~4로 먼저 걸릴 만한 미끼를 같이 넣어 별칭이 먼저 적용되는지 본다
    const bait = P(tms, 1);
    const r = M.matchFacility(tms, [bait, P(permit, cls)], ALIASES);
    assert.equal(r.status, 'matched');
    assert.equal(r.method, method);
    assert.equal(r.permit.BPLC_NM, permit);
  });
}

test('M-7 4종 사옥 제외: 4종이 정확히 일치해도 1~3종 후보를 먼저 쓴다', need(m, 'matchFacility'), () => {
  const r = M.matchFacility('엑스케미칼㈜', [P('엑스케미칼(주)', 4), P('엑스케미칼(주)울산공장', 1)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.permit.BPLC_NM, '엑스케미칼(주)울산공장');
  assert.equal(r.widened, false);
});

test('M-8 1~3종에 없으면 4종까지 넓혀 재검색(widened 표시), 5종은 쓰지 않음', need(m, 'matchFacility'), () => {
  const r = M.matchFacility('㈜에팩', [P('(주)에팩', 4)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'exact');
  assert.equal(r.widened, true);
  const r5 = M.matchFacility('㈜에팩', [P('(주)에팩', 5)]);
  assert.equal(r5.status, 'unmatched');
});

test('M-9 영업 중(SALS_STTS_CD "01")이 아닌 레코드는 후보에서 빠진다', need(m, 'matchFacility'), () => {
  const r = M.matchFacility('㈜카프로', [P('(주)카프로', 1, { SALS_STTS_CD: '03', SALS_STTS_NM: '폐업' })]);
  assert.equal(r.status, 'unmatched');
});

test('M-10 바이그램 유사도: 0.75 이상이면 fuzzy(확인 필요), 미만이면 미매칭', need(m, 'bigramSimilarity', 'matchFacility'), () => {
  assert.equal(M.bigramSimilarity('가나다라', '가나다라'), 1);
  assert.equal(M.bigramSimilarity('가나', '다라'), 0);
  // 바이그램(다이스 계수): 한국엔지니어링플라스틱 vs 한국엔지니어링프라스틱 → 공통 8/ (10+10) ×2 = 0.8
  const s = M.bigramSimilarity('한국엔지니어링플라스틱', '한국엔지니어링프라스틱');
  assert.ok(s >= 0.75, String(s));
  const r = M.matchFacility('한국엔지니어링플라스틱㈜', [P('한국엔지니어링프라스틱(주)', 1)]);
  assert.equal(r.method, 'fuzzy');
  assert.equal(r.status, 'review');
  assert.equal(r.candidates.length, 1);
  const r2 = M.matchFacility('가나다라마바', [P('가나사아자차', 1)]);
  assert.equal(r2.status, 'unmatched');
});

test('M-11 규칙 4: 같은 좌표면 하나로 합치고, 가릴 수 없으면 확인 필요', need(m, 'matchFacility'), () => {
  const xy = { CRD_INFO_X: '412345.6', CRD_INFO_Y: '223456.7' };
  const same = M.matchFacility('송원산업(주)', [P('송원산업(주)', 1, xy), P('송원산업 주식회사', 2, xy)]);
  assert.equal(same.status, 'matched');
  assert.equal(same.method, 'exact');
  const diff = M.matchFacility('송원산업(주)', [P('송원산업(주)', 1), P('송원산업 주식회사', 2)]);
  assert.equal(diff.status, 'review');
  assert.equal(diff.candidates.length, 2);
  // 이름이 더 길게 일치하는 것: 대한유화㈜ 온산공장 → contain 후보 "대한유화(주)"·"대한유화(주)온산" 중 더 긴 "대한유화(주)온산"
  const longer = M.matchFacility('대한유화㈜ 온산공장', [P('대한유화(주)', 1), P('대한유화(주)온산', 1), P('대한유화(주)울산공장', 1)]);
  assert.equal(longer.status, 'matched');
  assert.equal(longer.method, 'contain');
  assert.equal(longer.permit.BPLC_NM, '대한유화(주)온산');
});

test('M-12 대형 단지 탐지: 0.5km 이내 2곳 → 묶음, 배출구 20개 이상 → 목록', need(m, 'detectComplexes'), () => {
  const r = M.detectComplexes([
    { name: 'A', lat: 35.5000, lng: 129.3000, stacks: 51 },
    { name: 'B', lat: 35.5030, lng: 129.3000, stacks: 25 }, // A에서 약 0.33km
    { name: 'C', lat: 35.6000, lng: 129.4000, stacks: 3 },
    { name: 'D', lat: null, lng: null, stacks: 30 },         // 좌표 없음 → 묶음 대상 아님, 배출구 목록에는 들어감
  ]);
  assert.equal(r.clusters.length, 1);
  assert.deepEqual([...r.clusters[0].names].sort(), ['A', 'B']);
  assert.deepEqual(r.manyStacks.map((x) => x.name).sort(), ['A', 'B', 'D']);
});

test('M-13 등급·도형: 매칭+좌표 → B 원 r 1km(permit), 그 밖은 unknown + shapes [] + source 비지 않음', need(m, 'toFacilityRecord'), () => {
  const permit = P('(주)카프로', 1);
  const b = M.toFacilityRecord('㈜카프로', { status: 'matched', method: 'exact', permit }, { lat: 35.47, lng: 129.36 });
  assert.equal(b.grade, 'B');
  assert.deepEqual(b.shapes, [{ type: 'circle', lat: 35.47, lng: 129.36, r_km: 1, origin: 'permit' }]);
  assert.deepEqual(b.source, ['permit:15154973']);
  assert.deepEqual(b.match, { permit_name: '(주)카프로', method: 'exact' });
  assert.equal(b.stack_split, 'unknown');
  assert.equal(b.tms_name, '㈜카프로');

  const noXY = M.toFacilityRecord('㈜카프로', { status: 'matched', method: 'exact', permit }, null);
  const review = M.toFacilityRecord('X', { status: 'review', method: 'fuzzy', candidates: [permit] }, null);
  const none = M.toFacilityRecord('Y', { status: 'unmatched', method: null, candidates: [] }, null);
  for (const r of [noXY, review, none]) {
    assert.equal(r.grade, 'unknown');
    assert.deepEqual(r.shapes, []);
    assert.ok(r.source.length > 0);
    assert.ok(r.note.length > 0);
  }
  assert.equal(review.match, null);
});

test('M-14 확인 필요 후보 요약: 이름·종별·주소 앞부분만 (민감 항목 없음)', need(m, 'summarizeCandidate', 'pickPermit'), () => {
  const raw = { ...P('(주)카프로', 1, { ROAD_NM_ADDR: '울산광역시 남구 장생포로 1 (테스트동)' }), BRNO: '000', TELNO: '000' };
  const picked = M.pickPermit(raw);
  assert.ok(!('BRNO' in picked) && !('TELNO' in picked));
  const s = M.summarizeCandidate(picked);
  assert.deepEqual(Object.keys(s).sort(), ['addr_head', 'btp', 'name']);
  assert.equal(s.name, '(주)카프로');
  assert.equal(s.btp, '1종');
  assert.equal(s.addr_head, '울산광역시 남구 장생포로');
});

test('parseBtpClass: "N종…"에서 숫자만, 해석 불가면 null', need(m, 'parseBtpClass'), () => {
  assert.equal(M.parseBtpClass('1종'), 1);
  assert.equal(M.parseBtpClass('3종사업장'), 3);
  assert.equal(M.parseBtpClass(''), null);
  assert.equal(M.parseBtpClass(undefined), null);
});

test('countStacks: fact_manage_nm + stack_code 기준 배출구 수 (이름 원문 그대로)', need(m, 'countStacks'), () => {
  const c = M.countStacks([
    { fact_manage_nm: 'A ', stack_code: '1' },
    { fact_manage_nm: 'A ', stack_code: '1' },
    { fact_manage_nm: 'A ', stack_code: '2' },
    { fact_manage_nm: 'A', stack_code: '1' },
  ]);
  assert.equal(c.get('A '), 2);
  assert.equal(c.get('A'), 1);
});

// F-02b FAC-1 — 정규화: 앞뒤·중복 공백(TMS 원문 "(주)한림토건 울산공장 ")이 같은 이름으로 맞음 (PRD 10.2.3 규칙 1)
test('FAC-1 정규화: 앞뒤·중복 공백 제거 → 같은 이름, exact 매칭', need(m, 'normalizeName', 'matchFacility'), () => {
  const N = M.normalizeName;
  const want = N('(주)한림토건 울산공장');
  assert.equal(N('(주)한림토건 울산공장 '), want);
  assert.equal(N('  (주)한림토건   울산공장\t'), want);
  assert.equal(N('(주)한림토건 울산공장'), want); // 줄바꿈 없는 공백(NBSP)
  const r = M.matchFacility('(주)한림토건 울산공장 ', [P('(주)한림토건 울산공장', 3)]);
  assert.equal(r.status, 'matched');
  assert.equal(r.method, 'exact');
});
