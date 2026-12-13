// tools/screen-sites.js — F-02d 6단계 전수 비교 계산(PRD v0.8.6 10.2.5). 화면은 screen-sites.html, 테스트는 tests/unit/screen.test.mjs
// 구역은 앱 코드(js/core/sites.js buildSite)로 만들고 여기서는 크기·거리 같은 숫자와 이름만 돌려준다.
// 구역 좌표·필지 속성은 돌려주지 않고 어디에도 저장하지 않는다(약관 제19조 ⑥).
import { haversineKm, pointInPolygon } from '../js/core/geo.js';
import { buildSite } from '../js/core/sites.js';

export const FAR_OUT_KM = 0.4; // (가정) 카드 ③ — 경계가 원 밖으로 이만큼 이상 나가면 확인 불가
const EPS = 1e-9;              // 0.9 - 0.5처럼 경계값이 부동소수 오차로 빠지지 않게
const BUILD_CODES = new Set(['seed-not-found', 'too-few-vertices', 'edge', 'area']);

// 분류 이름(화면용) — 순서 = 화면 순서
export const CLASSES = {
  complex: '대형 단지 멤버(따로 표시)',
  candidate: '① 후보',
  mixed: '② 이웃과 섞임',
  unclear: '③ 확인 불가',
  impossible: '④ 방식 불가',
  keep: '해당 없음(원 유지)',
  failed: '조회 실패(다시 실행)',
};

// 카드 6단계 3 분류. 우선순위: 단지 멤버 → 조회 실패 → ④ → ② → ③ → ①
// ①(원보다 큼)과 ③(원 밖으로 0.4km 이상)은 겹칠 수 있다 — 겹치면 ③(카드 기대값의 케이지케미칼 1.38km²·1.39km이 ③)
export function classifySite({ member, code, areaKm2, farKm, rKm, others }) {
  if (member) return 'complex';
  if (code) return BUILD_CODES.has(code) ? 'impossible' : 'failed';
  if (others.length) return 'mixed';
  if (farKm - rKm >= FAR_OUT_KM - EPS) return 'unclear';
  if (areaKm2 > Math.PI * rKm * rKm) return 'candidate';
  return 'keep';
}

// ② 묶음 — 섞인 사업장과 그 구역 안 사업장을 이어진 것끼리 하나로(입력 순서 유지)
export function mixedGroups(rows) {
  const groups = [];
  for (const r of rows.filter((x) => x.cls === 'mixed')) {
    const names = [r.name, ...r.others];
    const hit = groups.filter((g) => names.some((n) => g.has(n)));
    const merged = new Set([...hit.flatMap((g) => [...g]), ...names]);
    for (const g of hit) groups.splice(groups.indexOf(g), 1);
    groups.push(merged);
  }
  return groups.map((g) => [...g]);
}

// 조회 결과 하나(fetchComplexParcels results 항목) → 숫자·이름만. sites = 모든 사업장 [{ name, center }]
export function measureSite(result, sites, params) {
  const { complex } = result;
  const none = { code: result.code ?? null, areaKm2: null, farKm: null, parcels: null, others: [] };
  if (!result.ok) return none;
  let built;
  try { built = buildSite(result.features, { home: complex.center, cfg: params, grid: complex.grid }); }
  catch { return { ...none, code: 'BUILD_ERROR' }; }
  if (built.error) return { ...none, code: built.error, parcels: built.stats.cluster ?? null };
  return {
    code: null,
    areaKm2: built.stats.areaKm2,
    farKm: Math.max(...built.ring.map((p) => haversineKm(complex.center, p))),
    parcels: built.stats.cluster,
    others: sites.filter((s) => s.name !== complex.site_id && pointInPolygon(s.center, built.ring)).map((s) => s.name),
  };
}
