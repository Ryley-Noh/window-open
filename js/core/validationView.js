// js/core/validationView.js — S6 "규칙 검증 결과" 화면에 쓸 값 (F-28UI, PRD F-28·9.2 S6·8.9.5)
// 순수 함수: 저장된 검증 결과(data/validation-L.json·validation-R.json)를 인자로 받아 표기용 값만 만든다.
// 검증을 다시 계산하지 않는다 — 구분력·순서·판단 불가 이유는 파일 값을 그대로 쓰고 반올림·표기만 한다.

const GRADES = ['높음', '보통', '낮음'];
const MAIN_TABLE = 'b-v0.6'; // PRD 8.9.5 주 지표 (나)·v0.6
const OLD_TABLE = 'b-v0.4';
const EMPTY = '—';

// 표기: 비율 → 소수 첫째 자리 % (F-28UI VIEW-3). 0.0785처럼 경계 값의 부동소수 오차를 피하려고 정수 반올림 후 나눈다
export function formatShare(share) {
  if (share == null || !Number.isFinite(share)) return EMPTY;
  return `${(Math.round(share * 1000) / 10).toFixed(1)}%`;
}

// 표기: 구분력(높음 ÷ 낮음) → 소수 첫째 자리 (F-28UI VIEW-3)
export function formatRatio(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return EMPTY;
  return (Math.round(ratio * 10) / 10).toFixed(1);
}

// 표기: 시간 수 → 천 단위 쉼표 (기기 언어 설정과 무관하게 같은 결과)
export function formatHours(n) {
  if (n == null || !Number.isFinite(n)) return EMPTY;
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 등급별 표 → 화면 행 3개 (판정 등급 | 시간 수 | SO₂ 상위 10% 비율)
function tableRows(all) {
  return GRADES.map((grade) => {
    const r = all?.rows?.[grade];
    return { grade, hours: formatHours(r?.n), share: formatShare(r?.share) };
  });
}

// ISO 시각(UTC) → "YYYY-MM-DD HH:mm" KST. 현재 시각이 아니라 파일의 generatedAt만 읽는다
function toKst(iso) {
  const ms = Date.parse(iso ?? '');
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms + 9 * 3600 * 1000);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

// PRD 9.2 S6 · F-28UI — 화면 전체 값. station: 고를 측정소 이름(없거나 모르면 목록 첫 번째 — 결과를 골라 보여 주는 인상을 피함)
// reference: validation-R.json(보조 자료). 결론 문장만 쓴다
export function buildValidationView(json, { station = null, reference = null } = {}) {
  const pooledMain = json.pooled?.[MAIN_TABLE];
  const pooledOld = json.pooled?.[OLD_TABLE];
  const stations = json.stations ?? [];
  const undetermined = new Map((json.conclusion?.undetermined ?? []).map((u) => [u.name, u.reason]));

  const picked = stations.find((s) => s.name === station) ?? stations[0] ?? null;
  const pickedTable = picked?.tables?.[MAIN_TABLE];

  // 연도별: 연도 = 측정 구간 시작 기준(method.yearly). 기간 끝 해가 12월 전에 끝나면 일부 기간(2026 상반기)
  const [toYear, toMonth] = String(json.period?.to ?? '').split('-');
  const yearly = Object.keys(json.pooledYearly ?? {}).sort().map((year) => {
    const t = json.pooledYearly[year].tables?.[MAIN_TABLE];
    return {
      year,
      discrimination: formatRatio(t?.all?.discrimination),
      orderHolds: t?.orderHolds ?? null,
      partial: year === toYear && toMonth !== '12',
    };
  });

  return {
    conclusion: json.conclusion?.text ?? '',
    headline: json.batch?.headline ?? '',
    pooled: {
      rows: tableRows(pooledMain?.all),
      discrimination: formatRatio(pooledMain?.all?.discrimination),
      orderHolds: pooledMain?.orderHolds ?? null,
    },
    compare: {
      v04: formatRatio(pooledOld?.all?.discrimination),
      v06: formatRatio(pooledMain?.all?.discrimination),
    },
    stations: stations.map((s) => ({ name: s.name, judgeable: !undetermined.has(s.name) })),
    station: picked && {
      name: picked.name,
      rows: tableRows(pickedTable?.all),
      discrimination: formatRatio(pickedTable?.all?.discrimination),
      orderHolds: pickedTable?.orderHolds ?? null,
      undetermined: undetermined.get(picked.name) ?? null,
      rose: {
        bins: picked.cpf ?? [],
        peak: picked.peak ?? null,
        bearings: (picked.facilityBearingsDeg ?? []).map((b) => b.deg), // 방위만 — 사업장 이름·거리는 쓰지 않음(익명)
        // 장미와 같은 내용의 표(PRD 접근성 — 색만으로 구분하지 않음). CPF는 비율이라 %로 표기
        table: (picked.cpf ?? []).map((b) => ({
          deg: b.centerDeg,
          n: formatHours(b.n),
          cpf: formatShare(b.cpf),
          peak: picked.peak != null && inArc(b.centerDeg, picked.peak.fromDeg, picked.peak.toDeg),
        })),
      },
    },
    yearly,
    reference: reference
      ? { text: reference.conclusion?.text ?? '', comparable: reference.conclusion?.comparable ?? null }
      : null,
    radiusKm: json.method?.radiusKm ?? null, // 장미 바늘에 넣은 사업장 반경(범례 문구용)
    generatedAtKst: toKst(json.generatedAt),
  };
}

// ---------- CPF 장미 도형 ----------

const r2 = (v) => {
  const x = Math.round(v * 100) / 100;
  return x === 0 ? 0 : x; // -0 없애기
};

// 방위각(0° = 북, 시계 방향) → 화면 좌표(y 아래로). 0°는 위, 90°는 오른쪽
function polar(c, r, deg) {
  const t = (deg * Math.PI) / 180;
  return { x: r2(c + r * Math.sin(t)), y: r2(c - r * Math.cos(t)) };
}

// 각도 a가 from~to(시계 방향, 북쪽을 넘어갈 수 있음) 안에 있는지
function inArc(a, from, to) {
  const n = (v) => ((v % 360) + 360) % 360;
  const span = n(to - from);
  return n(a - from) <= span;
}

// PRD F-28 CPF 장미(SVG용 숫자만, DOM 없음). 16방위 부채꼴: 반지름 ∝ CPF(최대 CPF = 반지름 끝),
// CPF 0 → 그리지 않음, null(표본 부족) → 회색 테두리용 전체 반지름 경로, 봉우리(peak.fromDeg~toDeg) 표시.
// 바늘: 사업장 방위마다 중심에서 반지름 끝까지(길이 일정). size = 정사각형 한 변(중심 = size/2, 반지름 = size/2)
export function roseGeometry(cpfBins, peak, bearings, size) {
  const bins = cpfBins ?? [];
  const c = size / 2;
  const R = size / 2;
  const binDeg = bins.length ? 360 / bins.length : 0;
  const max = Math.max(0, ...bins.map((b) => (Number.isFinite(b.cpf) ? b.cpf : 0)));

  const wedge = (center, r) => {
    const a = polar(c, r, center - binDeg / 2);
    const b = polar(c, r, center + binDeg / 2);
    return `M${r2(c)} ${r2(c)} L${a.x} ${a.y} A${r2(r)} ${r2(r)} 0 0 1 ${b.x} ${b.y} Z`;
  };

  const sectors = bins.map((b) => {
    const empty = b.cpf == null;
    const r = empty ? R : max > 0 ? (b.cpf / max) * R : 0;
    return {
      centerDeg: b.centerDeg,
      n: b.n,
      cpf: b.cpf,
      r: r2(r),
      empty,
      peak: peak != null && inArc(b.centerDeg, peak.fromDeg, peak.toDeg),
      path: r > 0 ? wedge(b.centerDeg, r) : null,
      tip: polar(c, r, b.centerDeg),
    };
  });

  const needles = (bearings ?? []).map((deg) => {
    const end = polar(c, R, deg);
    return { deg, x1: r2(c), y1: r2(c), x2: end.x, y2: end.y };
  });

  return { size, center: { x: r2(c), y: r2(c) }, radius: r2(R), binDeg, sectors, needles };
}
