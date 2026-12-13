#!/usr/bin/env node
// 창문 열래? 말래? — 하네스 자동 검사
// 사용법:
//   node scripts/check.mjs                 전체 검사 (커밋 전, pre-commit 훅)
//   node scripts/check.mjs --no-tests      테스트 빼고 정적 검사만 (빠름)
//   node scripts/check.mjs --accept-rules  config/rules.json 변경을 사람이 승인 (에이전트 실행 금지)
// 외부 패키지 없이 Node 18+ 표준 기능만 쓴다.

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync, execSync } from 'node:child_process';

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const results = []; // { name, ok, warn, details[] }

// ---------- 공통 도구 ----------
const rel = (p) => relative(ROOT, p).split(sep).join('/');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const exists = (p) => existsSync(join(ROOT, p));

function walk(dir, filter = () => true, out = []) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(abs, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(rel(p), filter, out);
    else if (filter(rel(p))) out.push(rel(p));
  }
  return out;
}

// 주석을 지운 코드(문자열은 남김). 금칙어·fetch 검사에서 주석 속 설명을 오탐하지 않도록.
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

function lineOf(src, index) {
  return src.slice(0, index).split('\n').length;
}

function check(name, fn) {
  const details = [];
  let warn = false;
  try {
    const r = fn({ fail: (m) => details.push(m), warn: (m) => { warn = true; details.push('(경고) ' + m); } });
    if (r === 'skip') { results.push({ name, ok: true, skipped: true, details }); return; }
  } catch (e) {
    details.push('검사 자체 오류: ' + e.message);
  }
  const ok = details.every((d) => d.startsWith('(경고)'));
  results.push({ name, ok, warn, details });
}

function gitTracked() {
  try {
    return execSync('git ls-files', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n').filter(Boolean);
  } catch { return null; } // git 저장소가 아니면 null
}

// PRD v0.8 8.4.1: "안전해요", "위험해요", "괜찮아요"는 쓰지 않는다. 9.4: "위반", "초과 배출" 금지. 14.2: "영향권" 금지
const FORBIDDEN = ['위반', '불법', '초과 배출', '초과배출', '안전해요', '안전합니다', '위험해요', '위험합니다',
  '괜찮아요', '괜찮습니다', '영향권']; // check-ignore
// 금칙어가 들어 있지만 허용한 표현 — 이 부분을 지운 뒤 검사한다. UI-6 D2(범례 꼬리 "퍼지는 범위 예측 아님") 뒤로 예외 없음(사람 12/9)
const ALLOWED_PHRASES = [];
const IGNORE_MARK = 'check-ignore'; // 그 줄만 금칙어 검사 제외 (예: 금칙어 목록을 정의하는 줄)

// ---------- --accept-rules ----------
if (args.has('--accept-rules')) {
  if (!exists('config/rules.json')) { console.error('config/rules.json이 없습니다.'); process.exit(1); }
  const h = createHash('sha256').update(read('config/rules.json')).digest('hex');
  writeFileSync(join(ROOT, 'config/rules.lock'), h + '\n');
  console.log('config/rules.json 변경을 승인했습니다 → config/rules.lock 갱신. 두 파일을 같이 커밋하세요.');
  process.exit(0);
}

// ---------- 1. 과제 조건: 프레임워크·의존성 ----------
check('과제 조건 (Vanilla JS, 의존성 없음)', ({ fail }) => {
  if (exists('package.json')) {
    const pkg = JSON.parse(read('package.json'));
    for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) {
      if (pkg[k] && Object.keys(pkg[k]).length) fail(`package.json에 ${k}가 있습니다: ${Object.keys(pkg[k]).join(', ')}`);
    }
    if (pkg.type !== 'module') fail('package.json에 "type": "module"이 필요합니다 (Node 테스트에서 ES Modules 사용).');
  }
  const jsFiles = walk('js', (p) => p.endsWith('.js'));
  for (const f of jsFiles) {
    const src = stripComments(read(f));
    const re = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s+['"]([^'"]+)['"]/g;
    let m;
    while ((m = re.exec(src))) {
      const spec = m[1] || m[2] || m[3];
      if (!/^(\.{1,2}\/|\/|https?:\/\/)/.test(spec)) fail(`${f}:${lineOf(src, m.index)} 외부 패키지 import "${spec}" — 상대 경로만 허용`);
      if (/proj4/i.test(spec)) fail(`${f}:${lineOf(src, m.index)} proj4는 tools/에서만 사용`);
    }
    if (/\b(React|Vue|jQuery|\$\()\b/.test(src)) fail(`${f} 프레임워크 사용 흔적 (React/Vue/jQuery)`);
  }
  if (exists('index.html') && /proj4/i.test(read('index.html'))) fail('index.html에서 proj4를 불러옵니다 — tools/에서만 사용');
});

// ---------- 2. core 순수성 ----------
check('js/core 순수 함수 (DOM·네트워크 금지)', ({ fail }) => {
  const banned = [/\bdocument\b/, /\bwindow\b/, /\bfetch\s*\(/, /\blocalStorage\b/, /\bsessionStorage\b/, /\bkakao\b/, /\bDate\.now\s*\(/, /\bnew Date\s*\(\s*\)/];
  for (const f of walk('js/core', (p) => p.endsWith('.js'))) {
    const src = stripComments(read(f));
    for (const re of banned) {
      const m = re.exec(src);
      if (m) fail(`${f}:${lineOf(src, m.index)} core에서 금지된 "${m[0]}" (현재 시각·설정은 인자로 받기)`);
    }
    const imp = /\bfrom\s*['"]([^'"]+)['"]/g;
    let m;
    while ((m = imp.exec(src))) {
      if (!m[1].startsWith('./')) fail(`${f}:${lineOf(src, m.index)} core는 같은 폴더(./)만 import: "${m[1]}"`);
      if (m[1].endsWith('.json')) fail(`${f}:${lineOf(src, m.index)} core에서 JSON 직접 import 금지 — cfg 인자로 받기`);
    }
  }
});

// ---------- 3. fetch는 http.js만 ----------
check('fetch는 js/util/http.js에서만', ({ fail }) => {
  for (const f of walk('js', (p) => p.endsWith('.js'))) {
    if (f === 'js/util/http.js') continue;
    const src = stripComments(read(f));
    const re = /\bfetch\s*\(/g;
    let m;
    while ((m = re.exec(src))) fail(`${f}:${lineOf(src, m.index)} fetch 직접 호출 — js/util/http.js 래퍼 사용`);
  }
});

// ---------- 4. 허용각 단일 출처 ----------
check('허용각 φ 단일 출처 (halfAngle)', ({ fail }) => {
  for (const f of walk('js', (p) => p.endsWith('.js'))) {
    if (f === 'js/core/rules.js') continue;
    const src = stripComments(read(f));
    const def = /\b(function\s+(halfAngle|legacyHalfAngle)\b|(const|let|var)\s+(halfAngle|legacyHalfAngle)\s*=)/.exec(src);
    if (def) fail(`${f}:${lineOf(src, def.index)} ${def[2] || def[4]}는 js/core/rules.js에만 정의`);
  }
  for (const f of ['js/core/zone.js']) {
    if (!exists(f)) continue;
    const src = stripComments(read(f));
    if (!/import\s*\{[^}]*\bscoreFacility\b[^}]*\}\s*from\s*['"]\.\/rules\.js['"]/.test(src)) fail(`${f} scoreFacility를 ./rules.js에서 import해야 함 (규칙 복제 금지)`);
    if (/\b(deltaDeg|Δ)\s*<=\s*phi\s*\+\s*30/.test(src)) fail(`${f} 풍향 관문 규칙을 직접 구현한 흔적 — scoreFacility 호출로 바꾸기`);
  }
  const mapFile = 'js/ui/map.js';
  if (exists(mapFile)) {
    const src = stripComments(read(mapFile));
    if (/\b(halfAngle|phi)\s*[:=]\s*(30|45|60)\b/.test(src)) fail(`${mapFile} 부채꼴 반각을 숫자로 직접 지정 — halfAngle() 결과의 phi 사용`);
  }
  for (const f of walk('tools', (p) => /\.(m?js|html)$/.test(p))) {
    const src = stripComments(read(f));
    if (/function\s+scoreFacility\b/.test(src)) fail(`${f} scoreFacility 재구현 — js/core/rules.js import`);
  }
});

// ---------- 5. 금칙어 ----------
check('금칙어 (UI 문구·템플릿·설정)', ({ fail }) => {
  const targets = [
    ...walk('js/ui', (p) => p.endsWith('.js')),
    ...['js/main.js', 'index.html', 'data/explain_templates.json', 'config/rules.json'].filter(exists),
    ...walk('css', (p) => p.endsWith('.css')),
  ];
  for (const f of targets) {
    const raw = read(f);
    const src = f.endsWith('.json') ? raw : stripComments(raw);
    const lines = src.split('\n');
    const rawLines = raw.split('\n');
    lines.forEach((line, i) => {
      if ((rawLines[i] || '').includes(IGNORE_MARK)) return;
      const checked = ALLOWED_PHRASES.reduce((s, p) => s.split(p).join(''), line);
      for (const w of FORBIDDEN) if (checked.includes(w)) fail(`${f}:${i + 1} 금칙어 "${w}"`);
    });
  }
});

// ---------- 6. 비밀값·민감 정보 ----------
check('비밀값·민감 정보', ({ fail, warn }) => {
  const tracked = gitTracked();
  if (tracked === null) warn('git 저장소가 아니어서 추적 파일 검사를 건너뜀');
  const gi = exists('.gitignore') ? read('.gitignore') : '';
  if (!/^\/?js\/config\.js\s*$/m.test(gi)) fail('.gitignore에 js/config.js가 없습니다');
  if (tracked) {
    for (const bad of ['js/config.js']) if (tracked.includes(bad)) fail(`${bad}가 git에 올라가 있습니다 → git rm --cached ${bad}`);
    for (const f of tracked) if (/^(tools\/data\/|raw\/)/.test(f)) fail(`${f} 원본 수집 데이터가 git에 올라가 있습니다`);
  }
  const files = (tracked || walk('.', () => true)).filter((f) => /\.(js|mjs|json|geojson|html|md|txt|csv)$/.test(f) && exists(f));
  const keyPatterns = [
    [/serviceKey\s*[:=]\s*['"]?[A-Za-z0-9%+/=]{30,}/i, 'data.go.kr serviceKey'],
    [/(VWORLD_KEY|vworldKey|[?&]key)\s*[:=]\s*['"]?[A-Za-z0-9-]{20,}/, '브이월드 키'],
    [/AIza[0-9A-Za-z_\-]{35}/, 'Google API 키'],
    [/appkey\s*=\s*[0-9a-f]{32}/i, '카카오 키(도메인 제한 확인)'],
  ];
  const piiFields = /"(BRNO|TELNO|cmpnyTelno|rprsntvNm)"\s*:/;
  for (const f of files) {
    if (f === 'js/config.js' || f.startsWith('node_modules/')) continue;
    const src = read(f);
    for (const [re, label] of keyPatterns) {
      const m = re.exec(src);
      if (m) {
        if (label.startsWith('카카오')) warn(`${f}:${lineOf(src, m.index)} ${label}`);
        else fail(`${f}:${lineOf(src, m.index)} ${label}로 보이는 값`);
      }
    }
    if (/\.(json|geojson)$/.test(f)) {
      const m = piiFields.exec(src);
      if (m) fail(`${f}:${lineOf(src, m.index)} 민감 필드 "${m[1]}" — 저장하지 않음`);
    }
  }
});

// ---------- 7. api 파일의 fixture 표시 ----------
check('js/api 파일마다 @fixture 표시', ({ fail }) => {
  for (const f of walk('js/api', (p) => p.endsWith('.js'))) {
    const src = read(f);
    const m = /@fixture\s+(\S+)/.exec(src);
    if (!m) { fail(`${f} 맨 위에 // @fixture tests/fixtures/... 또는 // @fixture none (이유) 필요`); continue; }
    if (m[1] === 'none') {
      if (!/@fixture\s+none\s*\(.+\)/.test(src)) fail(`${f} @fixture none에는 (이유)를 적어야 함`);
    } else if (!exists(m[1])) {
      fail(`${f} 기준 fixture ${m[1]}가 없습니다 — 실제 응답을 먼저 저장`);
    }
  }
});

// ---------- 8. 판정 설정 잠금 ----------
check('config/rules.json 변경 감지·근거 표시', ({ fail }) => {
  if (!exists('config/rules.json')) return 'skip';
  let cfg;
  try { cfg = JSON.parse(read('config/rules.json')); } catch (e) { fail('config/rules.json JSON 오류: ' + e.message); return; }
  const h = createHash('sha256').update(read('config/rules.json')).digest('hex');
  if (!exists('config/rules.lock')) fail('config/rules.lock 없음 — 사람이 확인 후 node scripts/check.mjs --accept-rules');
  else if (read('config/rules.lock').trim() !== h) fail('config/rules.json이 승인 이후 바뀌었습니다 — 사람이 diff 확인 후 --accept-rules (에이전트 실행 금지)');
  const basis = cfg.basis || {};
  for (const k of Object.keys(cfg)) {
    if (['basis', 'version', '$comment'].includes(k)) continue;
    if (!basis[k]) fail(`config/rules.json "${k}"의 근거가 basis에 없습니다 ("가정" / "문헌: ..." / "실측 보정(V-18 ...)")`);
  }
});

// ---------- 9. 위치 데이터 형식 ----------
check('data/facilities.json·sites.geojson 형식', ({ fail, warn }) => {
  let any = false;
  if (exists('data/facilities.json')) {
    any = true;
    const d = JSON.parse(read('data/facilities.json'));
    const list = d.facilities || [];
    if (!d.built_at) fail('facilities.json에 built_at 없음');
    const grades = new Set(['A', 'B', 'C', 'D', 'unknown']);
    list.forEach((r, i) => {
      const id = r.tms_name || `#${i}`;
      if (!r.tms_name) fail(`facilities[${i}] tms_name 없음`);
      if (!grades.has(r.grade)) fail(`${id} grade "${r.grade}" — A|B|C|D|unknown`);
      if (!Array.isArray(r.source) || !r.source.length) fail(`${id} source가 비어 있음 (공개 자료 출처 필수)`);
      if (!Array.isArray(r.shapes)) fail(`${id} shapes 배열 없음`);
      else if (r.grade !== 'unknown' && !r.shapes.length) fail(`${id} grade ${r.grade}인데 shapes가 비어 있음`);
      for (const s of r.shapes || []) {
        if (s.origin != null && !['permit', 'kakao', 'manual', 'vworld'].includes(s.origin)) fail(`${id} shape origin "${s.origin}" — permit|kakao|manual|vworld`);
        if (s.type === 'circle' && !(typeof s.lat === 'number' && typeof s.lng === 'number' && typeof s.r_km === 'number')) fail(`${id} circle에 lat·lng·r_km(숫자) 필요`);
        if (s.type === 'circle' && (s.lat < 33 || s.lat > 39 || s.lng < 124 || s.lng > 132)) fail(`${id} 좌표가 한국 범위 밖 (EPSG:5174 변환 확인)`);
        if (s.type === 'site' && !s.site_id) fail(`${id} site에 site_id 필요`);
      }
    });
    const unknown = list.filter((r) => r.grade === 'unknown').length;
    // PRD 10.2.7 v0.8.6 — 기준 TMS fixture와 사업장 이름 집합이 같아야 한다(F-02d). 다르면 tools/build-facilities.html로 다시 빌드
    const tmsFixture = 'tests/fixtures/tms_ulsan.sample.json';
    if (exists(tmsFixture)) {
      const tmsNames = new Set((JSON.parse(read(tmsFixture)).response?.body?.items || []).map((r) => r.fact_manage_nm));
      const facNames = new Set(list.map((r) => r.tms_name));
      for (const n of tmsNames) if (!facNames.has(n)) fail(`"${n}" — TMS fixture에 있는데 facilities.json에 없음 (다시 빌드)`);
      for (const n of facNames) if (!tmsNames.has(n)) fail(`"${n}" — facilities.json에 있는데 TMS fixture에 없음 (다시 빌드)`);
    }
    if (list.length) warn(`위치 확보 ${list.length - unknown}/${list.length}곳 (${Math.round(((list.length - unknown) / list.length) * 100)}%, 목표 90% 이상)`);
  }
  if (exists('data/sites.geojson')) {
    any = true;
    const g = JSON.parse(read('data/sites.geojson'));
    (g.features || []).forEach((f, i) => {
      const p = f.properties || {};
      for (const k of ['site_id', 'kind', 'label', 'precision_m', 'source', 'origin']) if (p[k] == null || p[k] === '') fail(`sites.geojson features[${i}] properties.${k} 없음`);
      if (p.origin && !['manual', 'vworld'].includes(p.origin)) fail(`sites.geojson features[${i}] origin "${p.origin}" — manual|vworld (PRD 10.2.8)`);
      // 브이월드 원본 필지 속성(지번·지목 등)을 저장소에 남기지 않는다 (PRD 10.2.8)
      for (const k of ['pnu', 'PNU', 'jibun', 'JIBUN', 'jimok', 'JIMOK']) if (k in p) fail(`sites.geojson features[${i}] 원본 필지 속성 "${k}" — 단순화한 외곽만 저장`);
    });
    const ids = (g.features || []).map((f) => f.properties?.site_id);
    if (new Set(ids).size !== ids.length) fail('sites.geojson site_id 중복');
  }
  // facilities.json이 참조하는 site_id는 sites.geojson에 있어야 한다
  if (exists('data/facilities.json')) {
    const refs = (JSON.parse(read('data/facilities.json')).facilities || [])
      .flatMap((r) => (r.shapes || []).filter((s) => s.type === 'site').map((s) => [r.tms_name, s.site_id]));
    const known = exists('data/sites.geojson')
      ? new Set((JSON.parse(read('data/sites.geojson')).features || []).map((f) => f.properties?.site_id))
      : new Set();
    for (const [name, sid] of refs) if (!known.has(sid)) fail(`${name}: site_id "${sid}"가 sites.geojson에 없음`);
  }
  if (!any) return 'skip';
});

// ---------- 9b. 브이월드 (PRD v0.8.4 10.2.8, F-27 D-c) ----------
// 약관 제19조 ④·⑥: 브이월드 응답·구역은 메모리에서만. JSONP는 js/api/vworld.js 한 곳(.claude/rules/api.md 예외)
// main.js(구역 상태 siteState)·map.js(구역 그리기)도 포함(검토 F4)
const VWORLD_FILES = ['js/api/vworld.js', 'js/core/sites.js', 'js/core/siteShapes.js', 'js/util/limit.js', 'js/main.js', 'js/ui/map.js', 'tools/compare-sites.html', 'tools/screen-sites.html', 'tools/screen-sites.js', 'tools/vworld-probe.html'];
check('브이월드 저장 금지 (localStorage·sessionStorage·IndexedDB·Cache·파일 내려받기)', ({ fail }) => {
  const banned = [/\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/i, /\bcaches\s*\./, /\bnew\s+Blob\b/, /\.download\s*=/, /createObjectURL/];
  let any = false;
  for (const f of VWORLD_FILES) {
    if (!exists(f)) continue;
    any = true;
    // html은 <script> 안만 본다(설명 문장의 "localStorage에 저장하지 않음" 같은 글은 제외)
    const raw = read(f);
    const src = stripComments(f.endsWith('.html') ? [...raw.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n') : raw);
    for (const re of banned) {
      const m = src.match(re);
      if (m) fail(`${f}:${lineOf(src, m.index)} "${m[0]}" — 브이월드 자료는 저장하지 않는다(약관 제19조 ⑥)`);
    }
  }
  // http.js 래퍼는 응답을 캐시하므로 vworld.js는 쓰지 않는다
  if (exists('js/api/vworld.js') && /from\s+['"][^'"]*util\/(http|cache)\.js['"]/.test(stripComments(read('js/api/vworld.js')))) {
    fail('js/api/vworld.js가 http.js·cache.js를 import — 브이월드 응답을 캐시에 남기지 않는다');
  }
  if (!any) return 'skip';
});

check('JSONP(<script> 삽입)는 js/api/vworld.js에서만', ({ fail }) => {
  for (const f of walk('js', (p) => p.endsWith('.js'))) {
    if (f === 'js/api/vworld.js') continue;
    const src = stripComments(read(f));
    const re = /createElement\s*\(\s*['"]script['"]\s*\)|[?&]callback=/g;
    let m;
    while ((m = re.exec(src))) fail(`${f}:${lineOf(src, m.index)} JSONP·스크립트 삽입 — js/api/vworld.js만 예외(PRD 10.2.8)`);
  }
});

check('data/complexes.json 형식·members 존재', ({ fail }) => {
  if (!exists('data/complexes.json')) return 'skip';
  const d = JSON.parse(read('data/complexes.json'));
  const names = exists('data/facilities.json')
    ? new Set((JSON.parse(read('data/facilities.json')).facilities || []).map((r) => r.tms_name))
    : new Set();
  for (const k of ['tile_km', 'link_tol_m', 'min_vertices', 'max_vertices', 'dp_step_m', 'max_pages', 'timeout_ms', 'concurrency']) {
    if (typeof d.params?.[k] !== 'number' || !(d.params[k] > 0)) fail(`complexes.json params.${k} — 양수 숫자 필요`);
    if (!d.basis?.[k]) fail(`complexes.json basis.${k} 근거 없음`);
  }
  const list = Array.isArray(d.complexes) ? d.complexes : [];
  if (!list.length) fail('complexes.json complexes가 비어 있음');
  const ids = list.map((c) => c.site_id);
  if (new Set(ids).size !== ids.length) fail('complexes.json site_id 중복');
  list.forEach((c, i) => {
    const id = c.site_id || `#${i}`;
    if (!c.site_id || !c.label) fail(`${id} site_id·label 필요`);
    if (!(typeof c.center?.lat === 'number' && typeof c.center?.lng === 'number')) fail(`${id} center.lat·lng(숫자) 필요`);
    if (!Number.isInteger(c.grid) || c.grid < 1) fail(`${id} grid — 1 이상 정수`);
    if (!('max_area_km2' in c) || !(c.max_area_km2 === null || (typeof c.max_area_km2 === 'number' && c.max_area_km2 > 0))) fail(`${id} max_area_km2 — 양수 또는 null(검사 안 함)`);
    if (!Array.isArray(c.members) || !c.members.length) fail(`${id} members가 비어 있음`);
    for (const m of c.members || []) if (!names.has(m)) fail(`${id} member "${m}"가 facilities.json tms_name에 없음`);
  });
  // 단지별 면적 상한(SITE-7)을 하나라도 쓰면 basis.max_area_km2 근거 필요(12/5 참고 반영)
  if (list.some((c) => c.max_area_km2 != null) && !d.basis?.max_area_km2) fail('complexes.json basis.max_area_km2 근거 없음');
  // 브이월드 원문·좌표가 섞여 들어오지 않았는지 (정의 파일에는 대표 좌표만)
  // 응답 구조(response·result·featureCollection·features·geometry), 필지 속성(api-facts 11절), 구역 좌표(rings·coordinates)
  const RAW_KEYS = /"(response|result|featureCollection|features|geometry|coordinates|rings|ring|pnu|jibun|bonbun|bubun|addr|jiga|gosi_year|gosi_month|ag_geom)"\s*:/i;
  const hit = read('data/complexes.json').match(RAW_KEYS);
  if (hit) fail(`complexes.json에 브이월드 원문·구역 좌표로 보이는 필드 "${hit[1]}" — 저장 금지(약관 제19조 ⑥)`);
});

// ---------- 10. 단위 테스트 ----------
if (!args.has('--no-tests')) {
  check('단위 테스트 (node --test tests/unit)', ({ fail }) => {
    const files = walk('tests/unit', (p) => p.endsWith('.test.mjs'));
    if (!files.length) return 'skip';
    console.log('\n── 단위 테스트 ──────────────────────────');
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...files], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) fail('실패한 테스트가 있습니다 (위 출력 참고). 기대값이 아니라 구현을 고치세요.');
  });
}

// ---------- 결과 ----------
console.log('\n── 하네스 검사 결과 ──────────────────────');
let failed = 0;
for (const r of results) {
  const mark = r.skipped ? '－' : r.ok ? (r.warn ? '△' : '✔') : '✘';
  console.log(`${mark} ${r.name}${r.skipped ? ' (대상 없음)' : ''}`);
  for (const d of r.details) console.log('    ' + d);
  if (!r.ok) failed++;
}
console.log(failed ? `\n✘ ${failed}개 검사 실패 — 고친 뒤 다시 실행하세요.` : '\n✔ 모든 검사 통과');
process.exit(failed ? 1 : 0);
