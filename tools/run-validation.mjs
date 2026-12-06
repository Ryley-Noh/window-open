// tools/run-validation.mjs — F-28b 검증을 Node에서 실행 (결정 P ①). 계산은 validate-core.js의 runValidationRows 그대로(규칙 복사본 없음)
// 3년 × 11곳(L)은 브라우저에서 오래 걸려서 Node로 돌린다. 결과는 기본으로 tools/data/out/(저장소 제외)에 쓰고,
// 사람이 확인한 뒤 --write로 data/·docs/에 저장한다(tools 규칙: data/*.json은 사람 확인 후).
//
// 사용 예
//   node tools/run-validation.mjs --batch final-7m                         1차(최종확정 7개월·3곳), 공식 좌표
//   node tools/run-validation.mjs --batch final-7m --coords-from data/validation.json --compare data/validation.json
//                                                                          1차를 옛 결과의 좌표로 재현하고 옛 결과와 나란히 비교
//   node tools/run-validation.mjs --batch L --api tools/data/api-20261202  L(확정 3년 + ASOS API)
//   node tools/run-validation.mjs --batch R --api tools/data/api-20261202  R(실시간 3MONTH + ASOS API)
//   node tools/run-validation.mjs --batch final-7m --ak final-years --asos api --api <폴더> --period 2025-12:2026-06 \
//        --coords-from data/validation.json --compare data/validation.json  6절 재현 검사(L 입력 경로로 1차 수치가 나오는지)
//   node tools/run-validation.mjs --batch L --grid --api tools/data/api-20261202
//                                                                          F-28c 판정 숫자 조합 시험(E·D·G 80개, L만). 결과 tools/data/out/grid-L.*
//                                                                          확인 후 같은 명령에 --write → docs/F-28c.grid-L.md
// F-02c: --facilities <파일> — data/facilities.json 대신 후보(tools/data/out/facilities.F-02c.json 등)로 계산. 시험 옵션이라 --write와 함께 못 씀
// 옵션: --out <폴더>  --write  --facilities <파일>  --stations 이름,이름  --period YYYY-MM:YYYY-MM  --ak csv|final-years|api  --asos csv|api
//       --ak-csv <파일> --asos-csv <파일> --final <폴더> --coords-from <validation.json>  --compare <validation.json>

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseCsv, parseAkFinalYear, parseAkHistory, parseAsosApi, stationsFromFixture,
  runValidationRows, reportMarkdown, orderHolds, runGridRows, gridMarkdown, GRID_CANDIDATES_L2, GRID_ENDPOINTS_L2,akTimeKey, periodMonth, RADIUS_KM, OFFSETS, STATIONS_1ST, STATIONS_11,
} from './lib/validate-core.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => join(ROOT, ...a);

// 묶음별 기본값(F-28b 카드 "자료 묶음" 표). 결과 이름은 묶음마다 달라 1차를 덮어쓰지 않는다
const BATCH = {
  'final-7m': { core: 'final-7m', ak: 'csv', asos: 'csv', stations: STATIONS_1ST, period: null,
                json: 'data/validation.json', md: 'docs/F-28.validation-report.md' },
  L: { core: 'L-3y', ak: 'final-years', asos: 'api', stations: STATIONS_11, period: { from: '2023-01', to: '2026-06' },
       json: 'data/validation-L.json', md: 'docs/F-28b.validation-L.md' },
  R: { core: 'R-90d', ak: 'api', asos: 'api', stations: STATIONS_11, period: null,
       json: 'data/validation-R.json', md: 'docs/F-28b.validation-R.md' },
};

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const next = argv[i + 1];
    if (next == null || next.startsWith('--')) o[k] = true; else { o[k] = next; i++; }
  }
  return o;
}

const readText = (f) => readFileSync(f, 'utf8');
const fail = (msg) => { console.error(`멈춤: ${msg}`); process.exit(1); };
// 게이트웨이 오류는 XML로 와서 .json 이름으로 저장될 수 있다 → 스택 대신 멈춤 메시지
const readJson = (f) => {
  try { return JSON.parse(readText(f).replace(/^﻿/, '')); } catch (e) { fail(`JSON으로 읽을 수 없음: ${f} (${e.message.slice(0, 80)})`); }
};

// 가장 최근 수집 폴더(tools/data/api-YYYYMMDD) — --api가 없을 때
function latestApiDir() {
  const base = P('tools', 'data');
  if (!existsSync(base)) return null;
  const ds = readdirSync(base).filter((d) => /^api-\d{8}$/.test(d) && statSync(join(base, d)).isDirectory()).sort();
  return ds.length ? join(base, ds.at(-1)) : null;
}

// ---------- 입력 읽기 ----------
function loadAk(kind, o, names) {
  const keep = new Set(names);
  if (kind === 'csv') {
    const f = resolve(o['ak-csv'] ?? P('tools', 'data', 'airkorea_final_2025-12_2026-06.csv'));
    if (!existsSync(f)) fail(`측정소 CSV가 없음: ${f}`);
    return { rows: parseCsv(readText(f)).filter((r) => keep.has(r['측정소명'])), src: [basename(f)] };
  }
  if (kind === 'final-years') {
    const dir = resolve(o.final ?? P('tools', 'data', 'final'));
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^airkorea_final_ulsan_\d{4}\.csv$/.test(f)).sort() : [];
    if (!files.length) fail(`연도별 확정 파일이 없음: ${dir}/airkorea_final_ulsan_YYYY.csv`);
    const rows = [];
    for (const f of files) for (const r of parseAkFinalYear(readText(join(dir, f)))) if (keep.has(r['측정소명'])) rows.push(r);
    return { rows, src: files };
  }
  if (kind === 'api') {
    const dir = join(o.apiDir, 'ak');
    const rows = [], flagged = {}, warnings = [], src = [];
    for (const name of names) {
      const f = join(dir, `${name}.json`);
      if (!existsSync(f)) fail(`측정소 응답 파일이 없음: ${f} (수집 스크립트 2단계를 먼저 실행)`);
      const r = parseAkHistory(readJson(f), name);
      rows.push(...r.rows);
      flagged[name] = r.flagged;
      warnings.push(...r.warnings.map((w) => `${name}: ${w}`));
      src.push(`ak/${name}.json`);
    }
    return { rows, flagged, warnings, src };
  }
  fail(`알 수 없는 --ak: ${kind}`);
}

// 'YYYY-MM' ~ 'YYYY-MM' 달 목록(양 끝 포함)
function monthRange(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

// 필요한 달(need = { from, to }, 'YYYY-MM')의 ASOS를 읽는다. API면 manifest에서 그 달이 모두 '정상'일 때만(reviewer 반드시 고침 2)
function loadAsos(kind, o, need) {
  if (kind === 'csv') {
    const f = resolve(o['asos-csv'] ?? P('tools', 'data', 'asos_ulsan152_2025-12_2026-11.csv'));
    if (!existsSync(f)) fail(`ASOS CSV가 없음: ${f}`);
    return { rows: parseCsv(readText(f)), src: [basename(f)] };
  }
  if (kind === 'api') {
    const mfPath = join(o.apiDir, 'manifest.json');
    if (!existsSync(mfPath)) fail(`manifest.json이 없음: ${mfPath} (수집 스크립트 2단계를 먼저 실행)`);
    const mf = readJson(mfPath);
    // R은 측정소 자료가 수집 시각까지라 ASOS 요청 끝(-To)보다 뒤일 수 있다 → 마지막 수집의 -To 달까지만 요구(그 뒤 시간은 'ASOS없음'으로 빠짐)
    const lastTo = mf.runs?.at(-1)?.to?.slice(0, 7);
    const to = lastTo && lastTo < need.to ? lastTo : need.to;
    const months = monthRange(need.from, to);
    const notOk = months.filter((m) => mf.asos?.[m]?.status !== '정상');
    if (notOk.length) fail(`ASOS를 다 받지 못한 달 ${notOk.length}개(${notOk.slice(0, 6).join(', ')}${notOk.length > 6 ? ' …' : ''}) — 수집 스크립트를 같은 -OutDir로 다시 실행(이어받기)`);
    const files = months.flatMap((m) => mf.asos[m].files ?? []);
    const missing = files.filter((f) => !existsSync(join(o.apiDir, f)));
    if (missing.length) fail(`manifest에는 있는데 파일이 없음: ${missing.slice(0, 3).join(', ')}`);
    const r = parseAsosApi(files.map((f) => readJson(join(o.apiDir, f))));
    // F-28b 카드 2번: 풍향 형식이 1차 CSV와 다르면 멈춘다(reviewer 반드시 고침 3)
    if (r.badWd > 0) fail(`ASOS 풍향 코드가 1차 코드표 밖인 행 ${r.badWd}개 — 형식이 달라 계산하지 않음. 응답을 확인하고 api-facts를 갱신한 뒤 사람이 정한다`);
    return { rows: r.rows, warnings: r.warnings, src: [`asos/ ${files.length}쪽 (${months[0]} ~ ${months.at(-1)}, manifest 정상)`] };
  }
  fail(`알 수 없는 --asos: ${kind}`);
}

// 좌표: 기본은 공식 좌표(airkorea_stations.sample.json, 결정 Q ②). --coords-from이면 이전 결과에 기록된 좌표(1차 재현용)
function loadStations(names, o) {
  if (o['coords-from']) {
    const prev = readJson(resolve(o['coords-from']));
    return names.map((n) => {
      const s = prev.stations?.find((x) => x.name === n);
      if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) fail(`${o['coords-from']}에 ${n} 좌표가 없음`);
      return { name: n, lat: s.lat, lng: s.lng };
    });
  }
  try {
    return stationsFromFixture(readJson(P('tests', 'fixtures', 'airkorea_stations.sample.json')), names);
  } catch (e) { fail(e.message); }
}

// ---------- 1차 전/후 비교 (결정 Q ② — 덕신리 (가) 원 안/밖, 등급표, 구분력) ----------
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const fx = (v) => (v == null ? '—' : v.toFixed(2));
const order = (v) => (v == null ? '판단 불가' : v ? '지켜짐' : '안 지켜짐');
const cell = (t, g) => (t ? `${t.rows[g].n}h · ${pct(t.rows[g].share)}` : '—');
const off = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}°`);

function compareMarkdown(before, after, beforeLabel, afterLabel) {
  const L = [`# 1차 검증 전/후 비교`, '', `- 전: ${beforeLabel}`, `- 후: ${afterLabel}`, '',
    '| 측정소 | | 위도, 경도 | (가) 원 안 | P90 (ppm) | 사용 시간 |', '|---|---|---|---|---|---|'];
  const names = [...new Set([...before.stations, ...after.stations].map((s) => s.name))];
  const row = (s, tag) => (s ? `| ${s.name} | ${tag} | ${s.lat}, ${s.lng} | ${s.insideCircles} | ${s.so2?.p90Ppm ?? '—'} | ${s.usedHours ?? '—'} |` : `| | ${tag} | — | — | — | — |`);
  for (const n of names) {
    L.push(row(before.stations.find((s) => s.name === n), '전'), row(after.stations.find((s) => s.name === n), '후'));
  }
  for (const id of ['a-v0.6', 'b-v0.6', 'a-v0.4', 'b-v0.4']) {
    L.push('', `## 등급표 ${id} (전체 기간)`, '', "순서는 두 쪽 모두 지금 규칙(결정 X ②: '높음'·'낮음' 둘 다 비율이 있을 때만 판정, 아니면 판단 불가)으로 다시 계산.", '', '| 측정소 | | 높음 | 보통 | 낮음 | 구분력 | 순서 |', '|---|---|---|---|---|---|---|');
    const tr = (t, name, tag) => (t ? `| ${name} | ${tag} | ${cell(t.all, '높음')} | ${cell(t.all, '보통')} | ${cell(t.all, '낮음')} | ${fx(t.all.discrimination)} | ${order(orderHolds(t.all))} |` : `| ${name} | ${tag} | — | — | — | — | — |`);
    for (const n of names) {
      L.push(tr(before.stations.find((s) => s.name === n)?.tables?.[id], n, '전'), tr(after.stations.find((s) => s.name === n)?.tables?.[id], n, '후'));
    }
    L.push(tr(before.pooled?.[id], '합산', '전'), tr(after.pooled?.[id], '합산', '후'));
  }
  L.push('', '## CPF 봉우리', '', '| 측정소 | 전 | 후 |', '|---|---|---|');
  const pk = (s) => (s?.peak ? `${s.peak.centerDeg}° · 최대 ${fx(s.peak.maxCpf)} · 폭 ${s.peak.widthDeg}°` : '—');
  for (const n of names) L.push(`| ${n} | ${pk(before.stations.find((s) => s.name === n))} | ${pk(after.stations.find((s) => s.name === n))} |`);
  L.push('', '## 보정 후보', '', `- 규칙상 선택: 전 ${off(before.calibration?.chosenOffset)} → 후 ${off(after.calibration?.chosenOffset)}`,
    `- 채택: 전 ${before.calibration?.adopted ?? '필드 없음(1차 저장본)'} → 후 ${after.calibration?.adopted ?? 'null'} (${after.calibration?.adoptedNote ?? ''})`);
  return L.join('\n') + '\n';
}

// ---------- 실행 ----------
const o = args(process.argv.slice(2));
const B = BATCH[o.batch];
if (!B) fail('--batch final-7m | L | R 중 하나가 필요');
// F-28c: 조합 시험은 L 묶음만(카드 "바꿀 파일")
if (o.grid && o.batch !== 'L') fail('--grid는 --batch L에서만 쓸 수 있음');
if (o.grid && o.compare) fail('--grid와 --compare는 함께 쓸 수 없음');
if (o.grid2 && !o.grid) fail('--grid2는 --grid와 함께 써야 함');
// 결정 W(12/2): 재현·시험용 옵션과 --write를 함께 쓰면 거부 — 저장본(data/·docs/)이 옛 좌표·잘린 기간 결과로 덮어써지는 것 방지
const TRIAL_OPTS = ['coords-from', 'period', 'stations', 'ak', 'asos', 'ak-csv', 'asos-csv', 'final', 'facilities'];
if (o.write) {
  const used = TRIAL_OPTS.filter((k) => k in o);
  if (used.length) fail(`--write는 묶음 기본 입력으로만 쓸 수 있음 — 함께 준 옵션: ${used.map((k) => `--${k}`).join(' ')}. 재현·시험 결과는 --out 폴더에서 확인`);
}
// F-02c — 판정에 쓸 사업장 파일(기본 data/facilities.json)
// 검토 R6(12/6): 값 없이 --facilities만 주면 멈춘다(TypeError 대신)
if ('facilities' in o && typeof o.facilities !== 'string') fail('--facilities 뒤에 사업장 파일 경로가 필요');
const FACILITIES_PATH = o.facilities ? resolve(o.facilities) : P('data', 'facilities.json');
if (!existsSync(FACILITIES_PATH)) fail(`사업장 파일이 없음: ${FACILITIES_PATH}`);
console.log(`사업장: ${o.facilities ? FACILITIES_PATH : 'data/facilities.json'}`);
const akKind = o.ak ?? B.ak;
const asosKind = o.asos ?? B.asos;
if (akKind === 'api' || asosKind === 'api') {
  o.apiDir = o.api ? resolve(o.api) : latestApiDir();
  if (!o.apiDir || !existsSync(o.apiDir)) fail('수집 폴더를 찾지 못함 — --api tools/data/api-YYYYMMDD');
}
const names = o.stations ? String(o.stations).split(',').map((s) => s.trim()) : B.stations;
let period = B.period;
if (o.period) {
  const [from, to] = String(o.period).split(':');
  period = { from, to };
}

const t0 = Date.now();
const stations = loadStations(names, o);
const ak = loadAk(akKind, o, names);
// ASOS가 덮어야 할 달: --period가 있으면 그 범위, 없으면 측정소 자료의 첫~마지막 달(측정 구간 시작 기준)
const akMonths = ak.rows.map((r) => akTimeKey(r['날짜'])).filter(Boolean).map(periodMonth).sort();
if (!akMonths.length) fail('측정소 자료가 0행 — 측정소 이름·입력 파일을 확인');
const need = period ? { from: period.from.slice(0, 7), to: period.to.slice(0, 7) } : { from: akMonths[0], to: akMonths.at(-1) };
const asos = loadAsos(asosKind, o, need);
for (const w of [...(ak.warnings ?? []), ...(asos.warnings ?? [])]) console.warn(`(경고) ${w}`);
console.log(`입력: 측정소 ${ak.rows.length.toLocaleString()}행 [${ak.src.join(', ')}] · ASOS ${asos.rows.length.toLocaleString()}행 [${asos.src.join(', ')}]`);
console.log(`좌표: ${o['coords-from'] ? `${o['coords-from']}에 기록된 좌표` : 'airkorea_stations.sample.json(공식)'} · 측정소 ${names.length}곳`);

// ---------- F-28c 조합 시험 (--grid) ----------
if (o.grid) {
  const GRID_LIMIT_MS = 30 * 60 * 1000; // F-28c 카드: 조합 계산이 30분을 넘으면 방법을 제안하고 멈춘다
  let last = null;
  const second = Boolean(o.grid2);
  const g = await runGridRows({
    asosRows: asos.rows, akRows: ak.rows,
    facilitiesJson: readJson(FACILITIES_PATH), rulesCfg: readJson(P('config', 'rules.json')),
    stations, radiusKm: RADIUS_KM, generatedAt: new Date().toISOString(), batch: B.core, period,
    onProgress: ({ station, fraction }) => {
      if (station && station !== last) {
        last = station;
        process.stdout.write(`\n  ${station} (${Math.round(fraction * 100)}% · ${((Date.now() - t0) / 1000).toFixed(0)}초)`);
      }
    },
    ...(second ? { candidates: GRID_CANDIDATES_L2, endpointAxes: GRID_ENDPOINTS_L2 } : {}),
    tick: async () => { process.stdout.write('.'); },
  });
  const ms = Date.now() - t0;
  console.log(`\n계산 ${(ms / 1000).toFixed(1)}초 · ${g.headline}`);
  if (ms > GRID_LIMIT_MS) console.warn('(경고) 30분을 넘음 — 카드 "확인이 필요한 것": 결과를 쓰기 전에 방법을 다시 정할 것');
  console.log(`결론: ${g.decision.verdict} — ${g.decision.reasons.join('; ')}`);
  console.log(`지금 값 ${g.current.id} · 규칙상 고른 값 ${g.chosen?.id ?? '없음'}`);
  const outDir = resolve(o.out ?? P('tools', 'data', 'out'));
  mkdirSync(outDir, { recursive: true });
  const md = gridMarkdown(g);
  const suffix = second ? 'L2' : 'L';
  const outJson = join(outDir, `grid-${suffix}.json`);
  const outMd = join(outDir, `grid-${suffix}.md`);
  writeFileSync(outJson, JSON.stringify(g, null, 2) + '\n');
  writeFileSync(outMd, md);
  console.log(`저장: ${outJson}\n      ${outMd}`);
  if (o.write) {
    const doc = P('docs', `F-28c.grid-${suffix}.md`);
    writeFileSync(doc, md);
    console.log(`저장소에 씀: docs/F-28c.grid-${suffix}.md — git diff로 확인하세요(JSON은 tools/data/out에만 둠)`);
  } else {
    console.log('(저장소에는 쓰지 않음 — 확인 후 같은 명령에 --write)');
  }
  process.exit(0);
}

let lastStation = null;
const result = await runValidationRows({
  asosRows: asos.rows, akRows: ak.rows,
  facilitiesJson: readJson(FACILITIES_PATH), rulesCfg: readJson(P('config', 'rules.json')),
  stations, radiusKm: RADIUS_KM, offsets: OFFSETS, generatedAt: new Date().toISOString(),
  batch: B.core, period, akFlagged: ak.flagged,
  onProgress: ({ station, fraction }) => {
    if (station && station !== lastStation) { lastStation = station; process.stdout.write(`\n  ${station} `); }
    else process.stdout.write('.');
    if (!station) process.stdout.write(`\n  완료 ${Math.round(fraction * 100)}%`);
  },
});
console.log(`\n계산 ${((Date.now() - t0) / 1000).toFixed(1)}초 · ${result.batch?.headline ?? ''}`);

const outDir = resolve(o.out ?? P('tools', 'data', 'out'));
mkdirSync(outDir, { recursive: true });
const jsonText = JSON.stringify(result, null, 2) + '\n';
const mdText = reportMarkdown(result);
const outJson = join(outDir, basename(B.json));
const outMd = join(outDir, basename(B.md));
writeFileSync(outJson, jsonText);
writeFileSync(outMd, mdText);
console.log(`저장: ${outJson}\n      ${outMd}`);

if (o.compare) {
  const before = readJson(resolve(o.compare));
  const cmp = join(outDir, `compare-${o.batch}.md`);
  writeFileSync(cmp, compareMarkdown(before, result, `${o.compare} (${before.generatedAt ?? ''})`,
    `이번 실행 (${o['coords-from'] ? '기록된 좌표' : '공식 좌표'}, ${result.generatedAt})`));
  console.log(`비교: ${cmp}`);
}

if (o.write) {
  writeFileSync(P(B.json), jsonText);
  writeFileSync(P(B.md), mdText);
  console.log(`저장소에 씀: ${B.json}, ${B.md} — git diff로 확인하세요`);
} else {
  console.log(`(저장소에는 쓰지 않음 — 확인 후 같은 명령에 --write)`);
}
