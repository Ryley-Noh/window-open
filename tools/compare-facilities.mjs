// tools/compare-facilities.mjs — F-02b·F-02c 판정 영향 확인 (1회성, 런타임 아님)
// F-02c: ③ 예시 위치마다 "집이 도형 안"(judge의 inside) 사업장 전/후 — 원 반경이 바뀌면 원 안 판정이 바뀔 수 있다
// facilities.json 전/후 두 파일로 ① 바뀐 레코드 표 ② 예시 3곳 × 16방위 등급 전/후를 Node에서 출력한다.
// 판정은 js/core를 그대로 쓴다(재구현 없음). 입력·φ 순서는 tools/compare-sites.html과 같다:
//   저장 자료(data/fallback/snapshot)의 풍속·하늘상태·TMS 배출 수준, 태양고도 → 안정도 → halfAngle.
// 측정소·정체 가산은 전/후가 같으므로 넣지 않는다(station·stagnation null). 대형 단지 구역(브이월드)은 쓰지 않고 원만 비교한다.
// 출력은 화면(표준 출력)뿐. 파일을 쓰지 않는다.
//
// 사용: node tools/compare-facilities.mjs --before data/facilities.json --after <내려받은 facilities.json>
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge } from '../js/core/grade.js';
import { halfAngle } from '../js/core/rules.js';
import { pgClass } from '../js/core/stability.js';
import { solarElevation } from '../js/core/solar.js';
import { parseTms } from '../js/core/tmsParse.js';
import { facilityRings } from '../js/core/siteShapes.js';
import { parseNcst } from '../js/api/kmaNcst.js';
import { parseFcstSky } from '../js/api/kmaFcst.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

const RADIUS_KM = 10; // main.js RADIUS_KM(Q-9)과 같은 값
const DIRS = Array.from({ length: 16 }, (_, i) => i * 22.5);
const DIR_NAMES = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
// main.js EXAMPLES와 같은 3곳
const EXAMPLES = [
  { label: '야음장생포동', lat: 35.5285, lng: 129.3345 },
  { label: '온산읍 덕신리', lat: 35.435116, lng: 129.313395 },
  { label: '언양읍', lat: 35.565378, lng: 129.126114 },
];

const beforePath = arg('--before') || 'data/facilities.json';
const afterPath = arg('--after');
if (!afterPath) { console.error('--after <facilities.json> 필요'); process.exit(2); }
const before = readJson(beforePath).facilities;
const after = readJson(afterPath).facilities;

// ① 바뀐 레코드 (grade·match·shapes·source·note)
const key = (f) => JSON.stringify([f.grade, f.match, f.shapes, f.source, f.note]);
const bMap = new Map(before.map((f) => [f.tms_name, f]));
const aMap = new Map(after.map((f) => [f.tms_name, f]));
const shapeText = (f) => (f.shapes.length ? f.shapes.map((s) => (s.type === 'circle' ? `원 ${s.lat}, ${s.lng} r${s.r_km} (${s.origin})` : `site ${s.site_id}`)).join(' / ') : '—');
console.log(`## 바뀐 레코드 (전 ${before.length}곳 → 후 ${after.length}곳)`);
console.log('| TMS 이름 | 전 등급 | 후 등급 | 후 match | 후 도형 | 후 source | 후 note |');
console.log('|---|---|---|---|---|---|---|');
const names = [...new Set([...bMap.keys(), ...aMap.keys()])];
let changedRecs = 0;
for (const n of names) {
  const b = bMap.get(n), a = aMap.get(n);
  if (b && a && key(b) === key(a)) continue;
  changedRecs++;
  const esc = (s) => String(s).replace(/\|/g, '\\|');
  console.log(`| ${esc(JSON.stringify(n))} | ${b?.grade ?? '(없음)'} | ${a?.grade ?? '(없음)'} | ${a?.match ? esc(`${a.match.permit_name} (${a.match.method})`) : 'null'} | ${a ? shapeText(a) : '—'} | ${a ? a.source.join(', ') : '—'} | ${esc(a?.note ?? '')} |`);
}
const count = (list) => list.filter((f) => f.grade !== 'unknown').length;
console.log(`\n바뀐 레코드 ${changedRecs}곳 · 위치 확보 ${count(before)}/${before.length} → ${count(after)}/${after.length}\n`);

// ② 예시 3곳 × 16방위 — 저장 자료 바람
const manifest = readJson('data/fallback/snapshot/manifest.json');
const snap = (k) => readJson(join('data/fallback/snapshot', manifest.files[k].file));
const tms = parseTms(snap('tms').response.body.items);
const ncst = parseNcst(snap('ncst'));
const sky = parseFcstSky(snap('fcst'))?.sky ?? null;
const rules = readJson('config/rules.json');
const phiCfg = { sigmaYRatio: rules.sigmaYRatio, windUncertDeg: rules.windUncertDeg, phiMin: rules.phiMin };
const levelByName = new Map(tms.map((t) => [t.name, t.levelPct]));
const toJudge = (list) => list.map((f) => ({ id: f.tms_name, name: f.tms_name, rings: facilityRings(f), levelPct: levelByName.get(f.tms_name) ?? null }));
const B = toJudge(before), A = toJudge(after);
const refIso = `${ncst.baseDate.slice(0, 4)}-${ncst.baseDate.slice(4, 6)}-${ncst.baseDate.slice(6, 8)}T${ncst.baseTime.slice(0, 2)}:${ncst.baseTime.slice(2, 4)}:00+09:00`;
const phiAt = (home, wsd) => halfAngle(wsd, pgClass({ wsd, solarElevDeg: solarElevation(home.lat, home.lng, new Date(refIso)), sky }), phiCfg).phi;
const judgeAt = (facilities, home, vec) => {
  const r = judge({ facilities, home, wind: { vec, wsd: ncst.wsd }, phi: phiAt(home, ncst.wsd), stagnation: null, station: null, radiusKm: RADIUS_KM });
  const top = r.scored[0];
  return { grade: r.grade, total: r.total, top: top ? `${top.name} ${top.total}` : '—', inRadius: r.inRadius, unlocated: r.unlocated, inside: r.scored.filter((x) => x.inside).map((x) => x.name) };
};

console.log(`## 예시 3곳 — 저장 자료 바람 VEC ${ncst.vec}° · WSD ${ncst.wsd}m/s · 기준 ${refIso} · SKY ${sky} (측정소·정체 가산 없음, 원만)`);
console.log('| 위치 | 전 등급·점수 | 후 등급·점수 | 전 최고 사업장 | 후 최고 사업장 | 반경 안 전→후 | 16방위 중 등급 바뀐 수 |');
console.log('|---|---|---|---|---|---|---|');
const detail = [];
for (const ex of EXAMPLES) {
  const b = judgeAt(B, ex, ncst.vec), a = judgeAt(A, ex, ncst.vec);
  const rows = DIRS.map((v, i) => ({ dir: `${DIR_NAMES[i]}(${v}°)`, b: judgeAt(B, ex, v), a: judgeAt(A, ex, v) }));
  const changed = rows.filter((r) => r.b.grade !== r.a.grade);
  console.log(`| ${ex.label} | ${b.grade} ${b.total} | ${a.grade} ${a.total} | ${b.top} | ${a.top} | ${b.inRadius}→${a.inRadius} | ${changed.length}/16 |`);
  detail.push({ ex, rows });
}
for (const { ex, rows } of detail) {
  console.log(`\n### ${ex.label} — 16방위 (VEC = 바람이 불어오는 방향)`);
  console.log('| VEC | 전 등급·점수 | 후 등급·점수 | 전 최고 사업장 | 후 최고 사업장 | 바뀜 |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) {
    console.log(`| ${r.dir} | ${r.b.grade} ${r.b.total} | ${r.a.grade} ${r.a.total} | ${r.b.top} | ${r.a.top} | ${r.b.grade !== r.a.grade ? '등급' : r.b.total !== r.a.total ? '점수' : ''} |`);
  }
}

// ③ F-02c — 원 안(집이 도형 안) 판정 전/후. inside는 바람 방향과 무관(PRD 8.3 (10))이라 저장 자료 바람 한 번으로 본다
console.log('\n## 원 안(집이 도형 안) 사업장 전/후 — 예시 3곳');
console.log('| 위치 | 전 | 후 | 빠짐 | 새로 들어옴 |');
console.log('|---|---|---|---|---|');
for (const ex of EXAMPLES) {
  const b = judgeAt(B, ex, ncst.vec).inside, a = judgeAt(A, ex, ncst.vec).inside;
  const gone = b.filter((n) => !a.includes(n)), added = a.filter((n) => !b.includes(n));
  console.log(`| ${ex.label} | ${b.length ? b.join(', ') : '없음'} | ${a.length ? a.join(', ') : '없음'} | ${gone.join(', ') || '—'} | ${added.join(', ') || '—'} |`);
}
