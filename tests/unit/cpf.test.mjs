// PRD 8.9.2 — CPF (조건부 확률 함수)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, need } from './_helpers.mjs';

const cpfMod = await load('js/core/cpf.js');
const C = cpfMod.mod || {};

// 16방위 각 30시간씩 + 정온 20시간. 90°에서만 고농도.
function synthetic() {
  const rows = [];
  for (let i = 0; i < 16; i++) {
    const wd = i * 22.5;
    for (let h = 0; h < 30; h++) rows.push({ wd, ws: 3, c: wd === 90 ? 50 : 5 });
  }
  for (let h = 0; h < 20; h++) rows.push({ wd: 90, ws: 0.3, c: 5 }); // 정온: 제외돼야 함
  return rows;
}

test('T34 풍향 90°일 때만 고농도 → 90° 구간 CPF=1, 나머지 0, 정온 행 제외', need(cpfMod, 'cpf'), () => {
  const out = C.cpf(synthetic(), { threshold: 40, binDeg: 22.5, minCount: 30, calmWs: 0.5 });
  assert.equal(out.length, 16);
  for (const b of out) {
    if (b.centerDeg === 90) {
      assert.equal(b.cpf, 1);
      assert.equal(b.n, 30, '정온 20행이 섞이면 n=50이 된다');
    } else {
      assert.equal(b.cpf, 0, `${b.centerDeg}°`);
    }
  }
});

test('T35 구간 표본 수 < minCount → cpf null', need(cpfMod, 'cpf'), () => {
  const rows = synthetic().filter((r) => r.wd !== 180); // 180° 구간 전부 제거
  rows.push(...Array.from({ length: 5 }, () => ({ wd: 180, ws: 3, c: 50 })));
  const out = C.cpf(rows, { threshold: 40, minCount: 30 });
  const b180 = out.find((b) => b.centerDeg === 180);
  assert.equal(b180.n, 5);
  assert.equal(b180.cpf, null);
});

test('구간 경계: 348.75°는 0° 구간, 11.24°는 0° 구간, 11.25°는 22.5° 구간', need(cpfMod, 'cpf'), () => {
  const rows = [
    ...Array.from({ length: 30 }, () => ({ wd: 348.75, ws: 2, c: 50 })),
    ...Array.from({ length: 30 }, () => ({ wd: 11.24, ws: 2, c: 50 })),
    ...Array.from({ length: 30 }, () => ({ wd: 11.25, ws: 2, c: 50 })),
  ];
  const out = C.cpf(rows, { threshold: 40, minCount: 1 });
  assert.equal(out.find((b) => b.centerDeg === 0).n, 60);
  assert.equal(out.find((b) => b.centerDeg === 22.5).n, 30);
});

test('결측(wd 또는 c가 null) 행은 제외', need(cpfMod, 'cpf'), () => {
  const rows = [
    ...Array.from({ length: 30 }, () => ({ wd: 0, ws: 2, c: 50 })),
    { wd: null, ws: 2, c: 50 },
    { wd: 0, ws: 2, c: null },
  ];
  const out = C.cpf(rows, { threshold: 40, minCount: 1 });
  assert.equal(out.find((b) => b.centerDeg === 0).n, 30);
});

// ---- F-28 보강 (사람 승인 12/1, 결정 8) ----

test('calmWs 기본값 = rules.js CALM_WSD: ws 0.4 제외, 0.5 포함', need(cpfMod, 'cpf'), () => {
  const rows = [
    ...Array.from({ length: 30 }, () => ({ wd: 90, ws: 0.5, c: 50 })),
    ...Array.from({ length: 10 }, () => ({ wd: 90, ws: 0.4, c: 50 })),
  ];
  const out = C.cpf(rows, { threshold: 40, minCount: 1 }); // calmWs 생략
  assert.equal(out.find((b) => b.centerDeg === 90).n, 30);
});

test('wd = 360 → 0° 구간', need(cpfMod, 'cpf'), () => {
  const rows = Array.from({ length: 30 }, () => ({ wd: 360, ws: 2, c: 5 }));
  const out = C.cpf(rows, { threshold: 40, minCount: 1 });
  assert.equal(out.find((b) => b.centerDeg === 0).n, 30);
  assert.equal(out.reduce((s, b) => s + b.n, 0), 30);
});

test('c === threshold는 고농도로 센다(≥)', need(cpfMod, 'cpf'), () => {
  const rows = [
    ...Array.from({ length: 15 }, () => ({ wd: 180, ws: 2, c: 40 })),
    ...Array.from({ length: 15 }, () => ({ wd: 180, ws: 2, c: 39.9 })),
  ];
  const out = C.cpf(rows, { threshold: 40, minCount: 30 });
  assert.equal(out.find((b) => b.centerDeg === 180).cpf, 0.5);
});
