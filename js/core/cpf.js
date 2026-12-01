// js/core/cpf.js — CPF(조건부 확률 함수) 장미 (순수 함수, PRD 8.9.2·12.3)
// 풍향 구간 나누기는 검증 도구(tools/validate)와 확장 F-20 바람장미가 같이 쓴다.
// wd는 바람이 "불어오는" 방향(기상청 관례). 사업장 방위와 그대로 비교한다(PRD 8.9.2).
import { CALM_WSD } from './rules.js';

const FULL_CIRCLE = 360;

// PRD 8.9.2 (가정) 구간 22.5°(16방위), 구간 표본 30시간 미만은 표시 안 함 — PRD 12.3 스케치 기본값
const DEFAULT_BIN_DEG = 22.5;
const DEFAULT_MIN_COUNT = 30;

// PRD 8.9.2·12.3 rows: [{ wd, ws, c }] → 풍향 구간별 [{ centerDeg, n, cpf }]
// n = 구간 시간 수, cpf = (c ≥ threshold인 시간 수) ÷ n. n < minCount면 cpf null
// 정온(ws < calmWs)·결측(wd·ws·c가 숫자 아님) 행은 뺀다. 정온 기준은 8.3절과 같은 CALM_WSD(PRD 8.9.1)
export function cpf(rows, { threshold, binDeg = DEFAULT_BIN_DEG, minCount = DEFAULT_MIN_COUNT, calmWs = CALM_WSD }) {
  const nBins = Math.round(FULL_CIRCLE / binDeg);
  const n = new Array(nBins).fill(0);
  const m = new Array(nBins).fill(0);
  for (const r of rows) {
    if (!Number.isFinite(r?.wd) || !Number.isFinite(r?.ws) || !Number.isFinite(r?.c)) continue;
    if (r.ws < calmWs) continue;
    const wd = ((r.wd % FULL_CIRCLE) + FULL_CIRCLE) % FULL_CIRCLE; // 360 → 0
    const i = Math.floor(((wd + binDeg / 2) % FULL_CIRCLE) / binDeg);
    n[i]++;
    if (r.c >= threshold) m[i]++;
  }
  return n.map((cnt, i) => ({
    centerDeg: i * binDeg,
    n: cnt,
    cpf: cnt >= minCount ? m[i] / cnt : null,
  }));
}
