// js/core/grade.js — 판정 종합 judge (순수 함수, PRD 8.3 (8)(9)(11), 8.4, Q-22)
// 창문 안내 결정(stationConfirmed, decideWindowAdvice)은 F-08에서 이 파일에 추가한다.
// φ는 계산하지 않고 인자로 받는다(halfAngle 단일 출처). 사업장 점수는 zone.js·rules.js를 그대로 호출한다.
import { haversineKm, bearingDeg, angleDiff } from './geo.js';
import { CALM_WSD } from './rules.js';
import { scoreShapes, shapeDistanceKm } from './zone.js';

// PRD 8.4 등급 경계 (가정) — v0.4에서 사업장 최대점 9 → 8에 맞춰 정함
const GRADE_HIGH_MIN = 6;      // PRD 8.4 (가정) T ≥ 6 → 높음
const GRADE_MID_MIN = 3;       // PRD 8.4 (가정) 3 ≤ T ≤ 5 → 보통
// F-28c 지금 값(시험 기준점) — 검증 도구가 숫자를 다시 쓰지 않고 이것을 받아 쓴다. 고정 객체
export const GRADE_DEFAULTS = Object.freeze({ high: GRADE_HIGH_MIN, mid: GRADE_MID_MIN });

// PRD 8.3 (8) 지역 가산 (가정)
const STAG_HIGH = 75;          // PRD 8.3 (8) (가정) 대기정체 높음(75) → +1
const STAG_VERY_HIGH = 100;    // PRD 8.3 (8) (가정) 대기정체 매우높음(100) → +2
const STAG_HIGH_BONUS = 1;     // PRD 8.3 (8) (가정)
const STAG_VERY_HIGH_BONUS = 2; // PRD 8.3 (8) (가정)
const STATION_BONUS = 1;       // PRD 8.3 (8) (가정) 측정소 NO₂ 또는 SO₂ '나쁨' 이상 → +1
// PRD 8.4.1 스케치와 같은 '나쁨' 이상 판단. 화면(cards.js)도 이 이름을 받아 쓴다(F-POLISH, 값 그대로)
export const BAD_GRADES = Object.freeze(['나쁨', '매우나쁨']);
const BAD = new Set(BAD_GRADES);

// PRD 8.4 정온 규칙 (가정)
const CALM_NEAR_KM = 3;        // PRD 8.4 (가정) 정온 + 3km 이내 사업장 + 대기정체 높음 이상 → 보통

// PRD 8.5 근거 표 (가정)
const TOP_N = 3;               // PRD 8.5 근거 표 상위 3개 사업장

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// PRD 8.3 (11) 위치 미확인 — 도형이 없거나 좌표가 숫자가 아닌 링이 있으면 판정에서 뺀다
// (리뷰 지적 1: 반경 누락으로 NaN 링이 된 사업장을 "관문 제외"처럼 조용히 빼지 않고 미확인으로 센다)
function hasValidRings(rings) {
  return Array.isArray(rings) && rings.length > 0 &&
    rings.every((ring) => Array.isArray(ring) && ring.length > 0 &&
      ring.every((p) => isNum(p?.lat) && isNum(p?.lng)));
}

// PRD 8.3 (8) 대기정체 가산. 조회 실패(null)면 0 (PRD 10.4)
function stagnationBonus(stagnation) {
  if (!isNum(stagnation)) return 0;
  if (stagnation >= STAG_VERY_HIGH) return STAG_VERY_HIGH_BONUS;
  if (stagnation >= STAG_HIGH) return STAG_HIGH_BONUS;
  return 0;
}

// PRD 8.3 (8) 측정소 실측 가산 — NO₂ 또는 SO₂ 등급이 '나쁨' 이상
function stationBonus(station) {
  if (!station?.ok) return 0;
  const g = station.grades ?? {};
  return BAD.has(g.no2) || BAD.has(g.so2) ? STATION_BONUS : 0;
}

// F-UI2 측정소 가산의 이유 — '나쁨' 이상인 항목(no2·so2 순서). 가산 계산(stationBonus)은 그대로, 화면 계산식용 이유만
function stationBadItems(station) {
  if (!station?.ok) return [];
  const g = station.grades ?? {};
  return ['no2', 'so2'].filter((k) => BAD.has(g[k]));
}

// PRD 8.4 등급 기준 (default·calm 경로)
// bounds(선택, F-28c 검증 도구의 숫자 시험용): { high, mid }. 없으면 지금 상수(앱은 넘기지 않는다)
export function gradeOf(total, bounds = GRADE_DEFAULTS) {
  if (total >= bounds.high) return '높음';
  if (total >= bounds.mid) return '보통';
  return '낮음';
}

// PRD Q-22 판정 종합 — T = max(S) + 지역 가산 → 등급·reasonKey (정온 우선·위치 미확인 제외 포함)
// facilities: [{ id, name, rings, levelPct }] — 원·site_id → 링 변환은 호출부가 한다
// wind: { vec, wsd } / phi: 허용각(정온이면 null 허용, 무시) / stagnation: 25·50·75·100 또는 null
// station: { ok, grades } / radiusKm: 선택 반경(Q-9) / gradeBounds: 선택, F-28c 시험용 { high, mid }(없으면 지금 상수)
// 바람 자료가 없으면 오류를 던진다. 호출부는 PRD 6장 예외 흐름대로 저장 데이터로 대체한다(Q-22 결정 B)
export function judge({ facilities, home, wind, phi, stagnation, station, radiusKm, gradeBounds = GRADE_DEFAULTS }) {
  // 1. 입력 검사 (리뷰 지적 2·5)
  const wsd = wind?.wsd;
  const vec = wind?.vec;
  if (!isNum(wsd)) throw new TypeError('judge: 풍속(wsd)이 없어 판정할 수 없음');
  const calm = wsd < CALM_WSD;
  if (!calm && !isNum(vec)) throw new TypeError('judge: 풍향(vec)이 없어 판정할 수 없음');
  if (!calm && !isNum(phi)) throw new TypeError('judge: 정온이 아닌데 허용각(phi)이 숫자가 아님');

  // 2. 위치 미확인 분리 (PRD 8.3 (11))
  const located = [];
  let unlocated = 0;
  for (const f of facilities ?? []) {
    if (hasValidRings(f.rings)) located.push(f);
    else unlocated++;
  }

  // 3. 반경 필터 (PRD 8.3 (10) — 도형까지 최단거리, 집이 도형 안이면 0)
  const inRange = located
    .map((f) => ({ f, shapeKm: shapeDistanceKm(home, f.rings) }))
    .filter(({ shapeKm }) => shapeKm <= radiusKm);

  // 4. 사업장 점수 S (PRD 8.3 (7)(10)). 정온이면 모두 0, scoreShapes를 부르지 않고 φ 무시
  const downwind = calm ? null : (vec + 180) % 360; // PRD 8.3 (3)
  const scored = inRange.map(({ f, shapeKm }) => {
    const base = { id: f.id, name: f.name, shapeKm };
    if (calm) {
      return { ...base, total: 0, align: 0, dist: 0, level: 0, excluded: false,
               inside: shapeKm === 0, point: null, distanceKm: shapeKm, deltaDeg: null };
    }
    const s = scoreShapes({ home, rings: f.rings, vec, phi, levelPct: f.levelPct });
    const inside = !!s.inside;
    const point = s.point ?? null;
    return {
      ...base,
      total: s.total, align: s.align ?? 0, dist: s.dist ?? 0, level: s.level ?? 0,
      excluded: !!s.excluded, inside, point,
      distanceKm: point ? haversineKm(point, home) : shapeKm,
      deltaDeg: point && !inside ? angleDiff(bearingDeg(point, home), downwind) : null,
    };
  });

  // 5. 지역 가산 (PRD 8.3 (8)). Q-13 몰림 가산은 미결이라 넣지 않는다
  // stationItems(F-UI2): 측정소 가산이 어느 항목 때문인지 — 계산에는 쓰지 않는다
  const bonus = { stagnation: stagnationBonus(stagnation), station: stationBonus(station), stationItems: stationBadItems(station) };

  // 6. 종합 점수 T = max(S) + 지역 가산 (PRD 8.3 (9) — 합산 아님)
  const maxS = scored.reduce((m, s) => Math.max(m, s.total), 0);
  const total = maxS + bonus.stagnation + bonus.station;

  // 7. reasonKey·등급 (PRD 8.4 표, 위에서부터). total은 가산 합을 그대로 둔다(Q-22 결정 A)
  let reasonKey, grade;
  if (scored.length === 0) {
    reasonKey = 'noFacility'; grade = '낮음';
  } else if (calm && scored.some((s) => s.shapeKm <= CALM_NEAR_KM) && isNum(stagnation) && stagnation >= STAG_HIGH) {
    reasonKey = 'calmStagnant'; grade = '보통';
  } else if (calm) {
    reasonKey = 'calm'; grade = gradeOf(total, gradeBounds);
  } else {
    reasonKey = 'default'; grade = gradeOf(total, gradeBounds);
  }

  // PRD 8.3 (9) 풍향 일치(Δ ≤ φ) 사업장 수 — 근거 표용. 집이 도형 안이면 일치로 본다(Q-14)
  const alignedCount = calm ? 0
    : scored.filter((s) => s.inside || (s.deltaDeg != null && s.deltaDeg <= phi)).length;

  // 8. 반경 안 전체(지도용, F-REAL 결정 5 제안 A)와 근거 표 상위 3곳 (PRD 8.5)
  // total 내림차순, 같으면 거리 오름차순. 관문 제외 사업장도 포함. top = 전체 정렬의 앞 3곳
  const ranked = [...scored]
    .sort((a, b) => b.total - a.total || a.distanceKm - b.distanceKm)
    .map(({ shapeKm, ...rest }) => rest);
  const top = ranked.slice(0, TOP_N);

  // maxS(F-UI2, Q-22 출력 추가 — 사람 승인 12/6): 위 6단계 값 그대로. 화면 계산식이 다시 더하지 않고 받아 쓴다
  return { total, maxS, grade, reasonKey, calm, bonus, top, scored: ranked, alignedCount, inRadius: scored.length, unlocated };
}

// ---------- 창문 안내 결정 (F-08, PRD 8.4, 8.4.1) ----------
// station: { ok, grades: { pm10, pm25, o3, no2, so2, co } } — 등급은 '좋음'|'보통'|'나쁨'|'매우나쁨'|null
// 등급 코드값(1~4 등) → 한글 등급 변환은 api/airkorea.js가 한다(V-11). 문구는 text 인자(config/rules.json)로 받는다

// PRD 8.4.1 측정소 '확인됨' (가정) — 응답 있음 + PM10·PM2.5 등급이 모두 있음
export function stationConfirmed(station) {
  return !!station?.ok && station.grades?.pm10 != null && station.grades?.pm25 != null;
}

// PRD 8.4 작은 글씨 — 등급이 아니라 판정 경로 reasonKey로 고른다(v0.8.1). 정온이면 방향 문구를 붙이지 않는다
function reasonLines(grade, reasonKey, text) {
  if (reasonKey === 'noFacility') return [text.reasons.noFacility];
  if (reasonKey === 'calmStagnant') return [text.reasons.calmStagnant];
  if (reasonKey === 'calm') return [text.calmNote];
  return [text[grade].reason];
}

// PRD 8.4.1 창문 안내 결정 — W-1 → W-0 → W-2~W-4 순서로 처음 맞는 규칙 하나만 적용
// 판정 점수·등급은 바꾸지 않는다(표시 규칙). 반환: { rule, headline, sub[], badge }
export function decideWindowAdvice({ grade, reasonKey = 'default', station, alert, text }) {
  // W-1: 6개 항목 중 하나라도 '나쁨' 이상, 또는 경보·주의보 발령 중 (Q-12)
  const g = station?.grades ?? {};
  const badItem = Object.entries(g).find(([, v]) => BAD.has(v));
  if (alert?.active || badItem) {
    return { rule: 'W-1', headline: text.w1, sub: [text.w1Reason(badItem, alert)], badge: 'measured' };
  }

  const base = reasonLines(grade, reasonKey, text);

  // W-0: 측정소 값을 확인하지 못함 — 낮음이어도 "열어도 좋아요"를 쓰지 않는다(v0.8)
  if (!stationConfirmed(station)) {
    if (grade === '낮음') {
      return reasonKey === 'calm'
        ? { rule: 'W-0', headline: text.w0LowCalm, sub: [text.w0LowCalmReason], badge: 'stackWind+noStation' }
        : { rule: 'W-0', headline: text.w0Low, sub: [...base, text.noStation], badge: 'stackWind+noStation' };
    }
    return { rule: 'W-0', headline: text[grade].headline, sub: [...base, text.noStation], badge: 'stackWind+noStation' };
  }

  // W-2~W-4: 측정소 확인됨 + W-1 아님 → 굴뚝·바람 기준 등급별 문구
  const rule = { '높음': 'W-2', '보통': 'W-3', '낮음': 'W-4' }[grade];
  return { rule, headline: text[grade].headline, sub: base, badge: 'stackWind' };
}
