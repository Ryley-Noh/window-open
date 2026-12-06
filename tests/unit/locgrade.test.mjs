// F-02c 1단계 — 위치 신뢰 등급 후보 (GRADE-1~5, 카드 tasks/F-02c.md "테스트")
// 대상: tools/lib/match.js gradeByDistance·gradeCandidate (순수 함수)
// PRD 10.2.4: A = 인허가 좌표 + 두 번째 출처 1km 이내 → r = √(용지면적/π), 없으면 0.5km, 상한 1.5km
//             B = 출처 하나 또는 1~2km 차이 → 1km / 검토 = 2km 이상(사람 확인 12/5: 2km 정확히 → 검토)
// 카카오 결과는 find.js pickGeocode 반환 모양({ state, count, lat, lng, ulsan })을 쓴다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const m = await load('tools/lib/match.js');
const M = m.mod || {};

// 위도 1° ≈ 111.195km(지구 반지름 6371km) — 북쪽으로 km만큼 옮긴 점
const HOME = { lat: 35.5, lng: 129.35 };
const north = (km) => ({ lat: HOME.lat + km / 111.19492664455873, lng: HOME.lng });
const ok = (p, ulsan = true) => ({ state: 'ok', lat: p.lat, lng: p.lng, address_name: '울산 남구 테스트로 1', address_type: 'ROAD_ADDR', ulsan });

test('GRADE-1 거리 ≤ 1km → A, 면적 없으면 r 0.5 / 면적 있으면 √(면적/π), 상한 1.5', need(m, 'gradeByDistance', 'gradeCandidate'), () => {
  const a0 = M.gradeByDistance(0);
  assert.equal(a0.grade, 'A');
  assert.equal(a0.r_km, 0.5);
  // 경계: 정확히 1km는 A(1km 이내)
  assert.equal(M.gradeByDistance(1).grade, 'A');
  // 면적 1km² → r = √(1/π) ≈ 0.5642km
  const a1 = M.gradeByDistance(0.2, { areaM2: 1_000_000 });
  assert.equal(a1.grade, 'A');
  assert.ok(Math.abs(a1.r_km - Math.sqrt(1 / Math.PI)) < 1e-9);
  // 면적 10km² → √(10/π) ≈ 1.78 → 상한 1.5
  assert.equal(M.gradeByDistance(0.2, { areaM2: 10_000_000 }).r_km, 1.5);
  // 면적이 숫자가 아니거나 0 이하면 없는 것으로 봄 → 0.5
  assert.equal(M.gradeByDistance(0.2, { areaM2: null }).r_km, 0.5);
  assert.equal(M.gradeByDistance(0.2, { areaM2: 0 }).r_km, 0.5);
  // 좌표로: 0.3km 차이 → A, 거리(m) 기록
  const c = M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.3)) });
  assert.equal(c.grade, 'A');
  assert.equal(c.r_km, 0.5);
  assert.ok(Math.abs(c.dist_m - 300) < 1);
});

test('GRADE-2 1km 초과 2km 미만 → B(1km), 2km 이상 → 검토', need(m, 'gradeByDistance', 'gradeCandidate'), () => {
  const b = M.gradeByDistance(1.0001);
  assert.equal(b.grade, 'B');
  assert.equal(b.r_km, 1);
  assert.equal(M.gradeByDistance(1.9999).grade, 'B');
  // 경계: 정확히 2km는 검토(PRD 10.2.4 "2km 이상", 사람 확인 12/5)
  const r2 = M.gradeByDistance(2);
  assert.equal(r2.grade, 'review');
  assert.equal(r2.r_km, null);
  assert.equal(M.gradeByDistance(5).grade, 'review');
  // 좌표로
  assert.equal(M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(1.5)) }).grade, 'B');
  const rv = M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(3)) });
  assert.equal(rv.grade, 'review');
  assert.ok(rv.reason.includes('사람'));
});

test('GRADE-3 카카오 0건·여러 건·울산 밖 → 등급 그대로(B, r 1), 사유 기록, 거리 없음', need(m, 'gradeCandidate'), () => {
  const none = M.gradeCandidate({ permitLatLng: HOME, geo: { state: 'none', count: 0 } });
  assert.deepEqual([none.grade, none.r_km, none.dist_m], ['B', 1, null]);
  assert.ok(none.reason.includes('0건'));
  const multi = M.gradeCandidate({ permitLatLng: HOME, geo: { state: 'multi', count: 3 } });
  assert.deepEqual([multi.grade, multi.r_km, multi.dist_m], ['B', 1, null]);
  assert.ok(multi.reason.includes('여러 건'));
  // 울산 밖이면 거리가 가까워도 A가 되지 않음
  const out = M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.1), false) });
  assert.deepEqual([out.grade, out.r_km, out.dist_m], ['B', 1, null]);
  assert.ok(out.reason.includes('울산'));
  // 카카오를 못 불렀으면(geo 없음) 그대로 B
  assert.equal(M.gradeCandidate({ permitLatLng: HOME, geo: null }).grade, 'B');
});

test('GRADE-4 카카오로만 위치를 얻은 곳(출처 1개, 인허가 좌표 없음)은 A가 되지 않음', need(m, 'gradeCandidate'), () => {
  // 카카오 좌표가 자기 자신과 0m여도 두 번째 출처가 아님
  const p = north(0);
  const c = M.gradeCandidate({ permitLatLng: null, geo: ok(p) });
  assert.deepEqual([c.grade, c.r_km, c.dist_m], ['B', 1, null]);
  assert.ok(c.reason.includes('출처 하나'));
});

test('GRADE-5 대형 단지: 등급만 기록, 판정 도형(F-27 구역, 실패 시 원 1km)은 그대로', need(m, 'gradeCandidate'), () => {
  const a = M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.2)), complex: true });
  assert.equal(a.grade, 'A');        // 등급은 기록
  assert.equal(a.keepShape, true);    // 도형은 바꾸지 않음
  assert.equal(a.r_km, 1);            // 원 대체도 1km 그대로
  const rv = M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(2.5)), complex: true });
  assert.equal(rv.grade, 'review');
  assert.equal(rv.keepShape, true);
  // 단지가 아니면 keepShape false
  assert.equal(M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.2)) }).keepShape, false);
});

// ---------- 2단계 — 레코드 반영 (사람 결정 12/5: 면적 API 쓰지 않음, A는 r 0.5km 일괄) ----------
// GRADE-6은 카드 2단계 "grade·shapes[].r_km·source(+ kakao:address)·note"를 확인하려고 새로 붙인 번호
const BREC = () => ({
  tms_name: '테스트화학㈜', match: { permit_name: '테스트화학(주)', method: 'exact' }, grade: 'B',
  shapes: [{ type: 'circle', lat: HOME.lat, lng: HOME.lng, r_km: 1, origin: 'permit' }],
  source: ['permit:15154973'], stack_split: 'unknown', note: '',
});

test('GRADE-6 레코드 반영: A → r 0.5·kakao:address 추가·note / B(1~2km) → r 1 그대로 + 출처 추가 / 실패 → 출처 그대로', need(m, 'gradeCandidate', 'applyGrade'), () => {
  const rec = BREC();
  const a = M.applyGrade(rec, M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.3)) }));
  assert.equal(a.grade, 'A');
  assert.equal(a.shapes[0].r_km, 0.5);
  assert.equal(a.shapes[0].origin, 'permit'); // 원 중심은 인허가 좌표 그대로
  assert.equal(a.shapes[0].lat, HOME.lat);
  assert.deepEqual(a.source, ['permit:15154973', 'kakao:address']);
  assert.ok(a.note.includes('300m'));
  // 입력 레코드를 바꾸지 않음
  assert.equal(rec.grade, 'B');
  assert.equal(rec.shapes[0].r_km, 1);
  assert.deepEqual(rec.source, ['permit:15154973']);

  const b = M.applyGrade(BREC(), M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(1.5)) }));
  assert.deepEqual([b.grade, b.shapes[0].r_km], ['B', 1]);
  assert.deepEqual(b.source, ['permit:15154973', 'kakao:address']);

  const f = M.applyGrade(BREC(), M.gradeCandidate({ permitLatLng: HOME, geo: { state: 'multi', count: 2 } }));
  assert.deepEqual([f.grade, f.shapes[0].r_km], ['B', 1]);
  assert.deepEqual(f.source, ['permit:15154973']);
  assert.ok(f.note.includes('여러 건'));
});

test('GRADE-6b 검토(2km 이상) → 사람 확인 전 B 유지(r 1) + note / 대형 단지 A → 등급만, r 1 그대로', need(m, 'gradeCandidate', 'applyGrade'), () => {
  const rv = M.applyGrade(BREC(), M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(2.5)) }));
  assert.deepEqual([rv.grade, rv.shapes[0].r_km], ['B', 1]);
  assert.ok(rv.note.includes('검토'));
  const cx = M.applyGrade(BREC(), M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.2)), complex: true }));
  assert.deepEqual([cx.grade, cx.shapes[0].r_km], ['A', 1]);
  assert.ok(cx.note.includes('대형 단지'));
});

test('GRADE-6c 카카오로만 위치를 얻은 곳·unknown은 바꾸지 않음', need(m, 'gradeCandidate', 'applyGrade'), () => {
  const kakaoOnly = { ...BREC(), source: ['kakao:address'], shapes: [{ type: 'circle', lat: 1, lng: 2, r_km: 1, origin: 'kakao' }], note: '공개 주소' };
  assert.deepEqual(M.applyGrade(kakaoOnly, M.gradeCandidate({ permitLatLng: null, geo: null })), kakaoOnly);
  const unk = { ...BREC(), grade: 'unknown', shapes: [] };
  assert.deepEqual(M.applyGrade(unk, M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.1)) })), unk);
});

// F-02c 검토 R2(Codex, 사람 결정 12/6) — gradeCandidate를 따로 불러도 "OK + 1건"만 거리로 쓴다
test('GRADE-3b state ok여도 count가 1이 아니면 B 그대로(함수 단독 호출 방어)', need(m, 'gradeCandidate'), () => {
  const c = M.gradeCandidate({ permitLatLng: HOME, geo: { ...ok(north(0.1)), count: 2 } });
  assert.deepEqual([c.grade, c.r_km, c.dist_m], ['B', 1, null]);
  assert.ok(c.reason.includes('여러 건'));
  // pickGeocode의 ok 모양(count 없음)은 그대로 거리로
  assert.equal(M.gradeCandidate({ permitLatLng: HOME, geo: ok(north(0.1)) }).grade, 'A');
});
