// tools/validate.js — 판정 규칙 실측 검증 화면 (PRD 8.9, F-28)
// 파일 읽기·그리기·다운로드만 한다. 계산은 tools/lib/validate-core.js(→ js/core/* 그대로)가 한다.
import { runValidation, reportMarkdown, stationsFromFixture, RADIUS_KM, OFFSETS, STATIONS_1ST } from './lib/validate-core.js';

// 측정소 좌표는 상수로 두지 않고 tests/fixtures/airkorea_stations.sample.json(dmX=위도, dmY=경도)에서 이름으로 읽는다(F-28b 결정 Q ②).
// 이 화면은 1차(CSV 두 개) 묶음만 계산한다. L·R(3년·실시간)은 tools/run-validation.mjs(Node)로 돌린다(결정 P ①).
let STATIONS = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
const fx = (v, d = 2) => (v == null ? '—' : v.toFixed(d));
const order = (v) => (v == null ? '판단 불가' : v ? '지켜짐' : '안 지켜짐');

let facilitiesJson = null;
let rulesJson = null;
let result = null;

async function loadJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

async function prepare() {
  try {
    let stationsJson;
    [facilitiesJson, rulesJson, stationsJson] = await Promise.all([loadJson('../data/facilities.json'), loadJson('../config/rules.json'), loadJson('../tests/fixtures/airkorea_stations.sample.json')]);
    STATIONS = stationsFromFixture(stationsJson, STATIONS_1ST); // 없는 이름이면 throw → 아래 '불러오기 실패'로 멈춤 표시
    const n = facilitiesJson.facilities.filter((f) => (f.shapes ?? []).length).length;
    $('prep').textContent = `측정소 ${STATIONS.map((s) => s.name).join('·')}(공식 좌표) · facilities.json ${n}곳(도형 있음) · rules.json v${rulesJson.version} windUncertDeg ${rulesJson.windUncertDeg.map((b) => b.deg).join('/')}`;
    updateRunButton();
  } catch (e) {
    $('prep').innerHTML = `<span class="err">불러오기 실패: ${esc(e.message)} — Live Server로 web/ 폴더를 열었는지 확인</span>`;
  }
}

function updateRunButton() {
  $('run').disabled = !(facilitiesJson && rulesJson && $('asosFile').files[0] && $('akFile').files[0]);
}

const tick = () => new Promise((res) => setTimeout(res, 0));

async function run() {
  $('run').disabled = true;
  $('out').innerHTML = '';
  $('progressBox').hidden = false;
  const t0 = performance.now();
  try {
    const [asosText, akText] = await Promise.all([$('asosFile').files[0].text(), $('akFile').files[0].text()]);
    result = await runValidation({
      asosText, akText, facilitiesJson, rulesCfg: rulesJson, stations: STATIONS,
      radiusKm: RADIUS_KM, offsets: OFFSETS, generatedAt: new Date().toISOString(),
      tick,
      onProgress: ({ station, run: runId, fraction }) => {
        $('bar').value = fraction;
        $('progressText').textContent = station ? `${Math.round(fraction * 100)}% · ${station} · ${runId}` : '완료';
      },
    });
    render(result, (performance.now() - t0) / 1000);
  } catch (e) {
    $('out').innerHTML = `<p class="err">실행 실패: ${esc(e.message)}</p>`;
    console.error(e);
  } finally {
    updateRunButton();
  }
}

// ---------- 그리기 ----------
function render(r, sec) {
  const h = [];
  // F-28b: 맨 위에 묶음·기간·확정 여부, 결론 숫자 문장(결정 AA), 약하면 원인 후보(PRD 8.9.5), 비교 불가 묶음은 참고 숫자(결정 Z ①)
  h.push(`<p class="warn"><b>${esc(r.batch.headline)}</b> · ${esc(r.note)} · 실행 ${sec.toFixed(1)}초</p>`);
  const C = r.conclusion;
  if (C) {
    h.push(`<p>결론: <b>${esc(C.text)}</b></p>`);
    if (C.comparable === false && C.detail) h.push(`<p class="muted">참고 숫자(비교 불가): ${esc(C.detail)}</p>`);
    else if (C.weak) h.push(`<p class="muted">원인 후보: ${esc(C.causes.join(' '))}</p>`);
  }
  h.push('<p><button id="dlJson">validation.json 내려받기</button><button id="dlMd">보고서(.md) 내려받기</button></p>');

  // ② 입력 요약
  h.push('<h2>입력 요약</h2><div class="wrap"><table><thead><tr><th>측정소</th><th>원 안</th><th>시간</th><th>사용</th><th>SO₂ 결측</th><th>ASOS 없음</th><th>풍속 결측</th><th>QC</th><th>정온</th><th>풍향 결측</th><th>풍향 이상</th><th>P90 (ppm)</th><th>실제 ≥P90</th><th>φ 출처(나·v0.6)</th></tr></thead><tbody>');
  for (const s of r.stations) {
    const e = s.excluded;
    const src = Object.entries(s.phiSources).map(([k, v]) => `${k} ${v}`).join(', ');
    h.push(`<tr><td>${esc(s.name)}</td><td class="num">${s.insideCircles}</td><td class="num">${s.totalHours}</td><td class="num">${s.usedHours}</td><td class="num">${e.so2Missing}</td><td class="num">${e.noAsos}</td><td class="num">${e.wsMissing}</td><td class="num">${e.qc}</td><td class="num">${e.calm}</td><td class="num">${e.wdMissing}</td><td class="num">${e.wdBad}</td><td class="num">${s.so2?.p90Ppm ?? '—'}</td><td class="num">${pct(s.so2?.shareAtOrAbove)}</td><td>${esc(src)}</td></tr>`);
  }
  h.push('</tbody></table></div>');

  // ③ CPF 장미
  const maxCpf = Math.max(0.1, ...r.stations.flatMap((s) => s.cpf.map((b) => b.cpf ?? 0)));
  const scale = Math.ceil(maxCpf * 10) / 10;
  h.push(`<h2>CPF 장미 (16방위 · 바람이 불어오는 쪽)</h2><p class="muted">꽃잎 길이 = 그 방위에서 바람이 불 때 SO₂가 측정소 상위 10%(P90 이상)였던 시간 비율. 바깥 원 = ${scale}. 점선 꽃잎 = 표본 30시간 미만(표시 안 함). ● = 반경 ${RADIUS_KM}km 안 사업장 방위(이름 없음). 봉우리 폭은 최대의 절반 이상인 연속 칸.</p><div class="roses">`);
  for (const s of r.stations) h.push(`<div class="rose"><h3>${esc(s.name)}</h3>${roseSvg(s, scale)}${peakLine(s)}</div>`);
  h.push('</div>');
  h.push('<details><summary>CPF 값 표</summary><div class="wrap"><table><thead><tr><th>방위</th>');
  for (const s of r.stations) h.push(`<th>${esc(s.name)} n</th><th>CPF</th>`);
  h.push('</tr></thead><tbody>');
  for (let i = 0; i < 16; i++) {
    h.push(`<tr><td>${r.stations[0].cpf[i].centerDeg}°</td>`);
    for (const s of r.stations) h.push(`<td class="num">${s.cpf[i].n}</td><td class="num">${fx(s.cpf[i].cpf, 3)}</td>`);
    h.push('</tr>');
  }
  h.push('</tbody></table></div></details>');

  // ④ 규칙 재현
  for (const [label, ids] of [['(나) 점 — 주 지표', ['b-v0.4', 'b-v0.6']], ['(가) 원 r 1km — 앱과 같은 입력', ['a-v0.4', 'a-v0.6']]]) {
    h.push(`<h2>규칙 재현 ${label}</h2><div class="wrap"><table><thead><tr><th>측정소</th><th>허용각</th><th>높음 시간</th><th>높음 비율</th><th>보통 시간</th><th>보통 비율</th><th>낮음 시간</th><th>낮음 비율</th><th>구분력</th><th>순서 높음&gt;보통&gt;낮음</th></tr></thead><tbody>`);
    const list = [...r.stations.map((s) => [s.name, s.tables]), [`${r.stations.length}곳 합산`, r.pooled]];
    for (const [name, tables] of list) {
      for (const id of ids) {
        const t = tables[id];
        const g = (k) => `<td class="num">${t.all.rows[k].n}</td><td class="num">${pct(t.all.rows[k].share)}</td>`;
        h.push(`<tr><td>${esc(name)}</td><td>${id.endsWith('v0.4') ? 'v0.4(폴백)' : 'v0.6(분해)'}</td>${g('높음')}${g('보통')}${g('낮음')}<td class="num">${fx(t.all.discrimination)}</td><td>${order(t.orderHolds)}</td></tr>`);
      }
    }
    h.push('</tbody></table></div>');
  }
  h.push('<p class="muted">비율 = 그 등급 시간 중 SO₂ ≥ P90인 시간 비율(30시간 미만이면 —). 구분력 = 높음 비율 ÷ 낮음 비율.</p>');

  // ⑤ 보정 후보
  const c = r.calibration;
  h.push(`<h2>보정 후보 ((나) · ${r.stations.length}곳 합산)</h2><p class="muted">${esc(c.basis)}. 초기값 ${c.initialWindUncertDeg.join(' / ')}°. 낮음 시간이 적으면 구분력이 크게 흔들린다.</p>`);
  h.push('<div class="wrap"><table><thead><tr><th>오프셋</th><th>windUncertDeg</th><th>짝수 달 높음</th><th>짝수 달 낮음</th><th>짝수 달 구분력</th><th>홀수 달 높음</th><th>홀수 달 낮음</th><th>홀수 달 구분력</th><th>홀수 달 순서</th></tr></thead><tbody>');
  const cell = (t, g) => `<td class="num">${t.rows[g].n}시간 · ${pct(t.rows[g].share)}</td>`;
  for (const k of c.candidates) {
    const mark = k.offset === c.chosenOffset ? ' ◀ 규칙상 선택' : '';
    h.push(`<tr><td>${k.offset > 0 ? '+' : ''}${k.offset}°${mark}</td><td>${k.windUncertDeg.join(' / ')}</td>${cell(k.even, '높음')}${cell(k.even, '낮음')}<td class="num">${fx(k.even.discrimination)}</td>${cell(k.odd, '높음')}${cell(k.odd, '낮음')}<td class="num">${fx(k.odd.discrimination)}</td><td>${order(k.oddOrderHolds)}</td></tr>`);
  }
  h.push(`</tbody></table></div><p>규칙상 선택: 오프셋 <b>${c.chosenOffset ?? '선택 불가'}°</b> — <b>채택 안 함</b>(${esc(c.adoptedNote ?? '')}). <code>config/rules.json</code> 반영은 사람이 한다.</p>`);

  // ⑥ 한계
  h.push('<h2>한계</h2><ul>', ...r.limitTexts.map((t) => `<li>${esc(t)}</li>`), '</ul>');

  $('out').innerHTML = h.join('');
  $('dlJson').addEventListener('click', () => download('validation.json', JSON.stringify(r, null, 2) + '\n', 'application/json'));
  $('dlMd').addEventListener('click', () => download('F-28.validation-report.md', reportMarkdown(r), 'text/markdown'));
}

function peakLine(s) {
  const p = s.peak;
  if (!p) return '<p class="muted">봉우리 없음(표본 부족)</p>';
  return `<p class="muted">봉우리 ${p.centerDeg}° · 최대 CPF ${fx(p.maxCpf)} · 반값 폭 ${p.widthDeg}° (${p.fromDeg}°~${p.toDeg}°)</p>`;
}

// PRD 8.9.2 CPF 장미 SVG — 0°(북) 위, 시계방향. wd는 불어오는 쪽이라 사업장 방위와 그대로 겹친다
function roseSvg(s, scale) {
  const size = 320, c = size / 2, R = 120;
  const pt = (deg, r) => {
    const a = (deg - 90) * Math.PI / 180;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  const half = 360 / s.cpf.length / 2;
  const parts = [`<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(s.name)} CPF 장미">`];
  for (const f of [0.25, 0.5, 0.75, 1]) parts.push(`<circle cx="${c}" cy="${c}" r="${R * f}" fill="none" stroke="#ccc" stroke-width="1"/>`);
  for (const [deg, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    const [x, y] = pt(deg, R + 18);
    parts.push(`<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" fill="#666">${label}</text>`);
  }
  for (const b of s.cpf) {
    const empty = b.cpf == null;
    const r = empty ? R : R * Math.min(1, b.cpf / scale);
    const [x1, y1] = pt(b.centerDeg - half, r);
    const [x2, y2] = pt(b.centerDeg + half, r);
    const d = `M${c},${c} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z`;
    parts.push(empty
      ? `<path d="${d}" fill="none" stroke="#999" stroke-dasharray="3 3"><title>${b.centerDeg}° 표본 ${b.n}시간(30 미만)</title></path>`
      : `<path d="${d}" fill="var(--accent)" fill-opacity="0.55" stroke="var(--accent)"><title>${b.centerDeg}° CPF ${fx(b.cpf, 3)} (n ${b.n})</title></path>`);
  }
  for (const f of s.facilityBearingsDeg) {
    const [x, y] = pt(f.deg, R + 6);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="var(--dot)"><title>사업장 방위 ${f.deg}° · ${f.km}km</title></circle>`);
  }
  parts.push(`<text x="${c + 3}" y="${c - R + 12}" font-size="10" fill="#666">${scale}</text></svg>`);
  return parts.join('');
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('asosFile').addEventListener('change', updateRunButton);
$('akFile').addEventListener('change', updateRunButton);
$('run').addEventListener('click', run);
prepare();
