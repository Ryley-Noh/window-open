// LIVE-2 data.go.kr 응답 해석, LIVE-3 키 가림·키 형식 (F-LIVE, PRD 12.3·13장)
// interpretDataGoKr(text, { label, okCodes, itemsOf }) → { json, items } | ApiError(kind)
//   kind: 'xml'(XML 오류 본문) | 'resultCode' | 'empty'(받은 행 0) | 'parse' | 'http' | 'timeout' | 'network'
// 네트워크 없이 돈다 — requestDataGoKr는 globalThis.fetch를 잠시 바꿔 시험한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('js/util/http.js');
const H = m.mod || {};
const fx = (name) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const TMS = fx('tms_ulsan.sample.json');
const NCST = fx('kma_ncst.sample.json');
const AIR = fx('airkorea_sido.sample.json');

const tmsItems = (j) => j?.response?.body?.items;
const kmaItems = (j) => j?.response?.body?.items?.item;
const OPT_TMS = { label: '굴뚝', okCodes: ['0'], itemsOf: tmsItems };
const OPT_NCST = { label: '바람', okCodes: ['00'], itemsOf: kmaItems };

// 실제 XML 오류 본문은 아직 확보 못 함(1단계 4건 모두 성공) — 카드가 적은 태그 이름(OpenAPI_ServiceResponse·returnReasonCode)으로 만든 예시
// TODO(V-5): 실제 오류 본문(잘못된 키로 cors-test.html 1회)을 받으면 tests/fixtures/로 옮기고 이 문자열을 바꾼다
const XML_ERR = (code, msg) => `<OpenAPI_ServiceResponse>
  <cmmMsgHeader>
    <errMsg>SERVICE ERROR</errMsg>
    <returnAuthMsg>${msg}</returnAuthMsg>
    <returnReasonCode>${code}</returnReasonCode>
  </cmmMsgHeader>
</OpenAPI_ServiceResponse>`;

const kindOf = (fn) => { try { fn(); } catch (e) { return e.kind; } return 'none'; };

// ---------- LIVE-2 응답 해석 ----------

test('LIVE-2a 정상 JSON — TMS fixture("0") → items 배열', need(m, 'interpretDataGoKr'), () => {
  const r = H.interpretDataGoKr(TMS, OPT_TMS);
  assert.equal(r.items.length, 420);
  assert.equal(r.json.response.header.resultCode, '0');
});

test('LIVE-2b 정상 JSON — 초단기실황("00")·에어코리아', need(m, 'interpretDataGoKr'), () => {
  assert.equal(H.interpretDataGoKr(NCST, OPT_NCST).items.length, 8);
  assert.equal(H.interpretDataGoKr(AIR, { label: '측정소', okCodes: ['00'], itemsOf: tmsItems }).items.length, 24);
});

test('LIVE-2c XML 오류 본문(앞 공백 포함) → kind xml, 코드 보관', need(m, 'interpretDataGoKr'), () => {
  let err;
  try { H.interpretDataGoKr(`\n  ${XML_ERR('30', 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR')}`, OPT_NCST); } catch (e) { err = e; }
  assert.equal(err?.kind, 'xml');
  assert.equal(err.code, '30');
  assert.ok(err instanceof Error);
  assert.match(err.message, /바람/);
});

test('LIVE-2d XML 코드 22(한도)·30(미등록 키)은 사용자 문구로', need(m, 'interpretDataGoKr'), () => {
  const msg = (c) => { try { H.interpretDataGoKr(XML_ERR(c, 'X'), OPT_NCST); } catch (e) { return e.message; } return ''; };
  assert.match(msg('22'), /한도/);
  assert.match(msg('30'), /키/);
  assert.notEqual(msg('22'), msg('30'));
});

test('LIVE-2c2 XML은 returnReasonCode만 읽는다(reviewer R3) — 다른 태그의 글자는 문구에 넣지 않음, 코드 없으면 null', need(m, 'interpretDataGoKr'), () => {
  let err;
  try { H.interpretDataGoKr(XML_ERR('30', 'AUTH_TEXT_X'), OPT_NCST); } catch (e) { err = e; }
  assert.equal(err?.kind, 'xml');
  assert.ok(!err.message.includes('AUTH_TEXT_X'), err.message);
  let err2;
  try { H.interpretDataGoKr('<OpenAPI_ServiceResponse><resultCode>99</resultCode></OpenAPI_ServiceResponse>', OPT_NCST); } catch (e) { err2 = e; }
  assert.equal(err2?.kind, 'xml');
  assert.equal(err2.code, null);
});

test('LIVE-2e resultCode ≠ 정상 → kind resultCode (TMS에 "00"도 오류, 기상청에 "0"도 오류)', need(m, 'interpretDataGoKr'), () => {
  const j = JSON.parse(NCST); j.response.header.resultCode = '03'; j.response.header.resultMsg = 'NO_DATA';
  let err;
  try { H.interpretDataGoKr(JSON.stringify(j), OPT_NCST); } catch (e) { err = e; }
  assert.equal(err?.kind, 'resultCode');
  assert.equal(err.code, '03');
  const t = JSON.parse(TMS); t.response.header.resultCode = '00';
  assert.equal(kindOf(() => H.interpretDataGoKr(JSON.stringify(t), OPT_TMS)), 'resultCode');
  const k = JSON.parse(NCST); k.response.header.resultCode = '0';
  assert.equal(kindOf(() => H.interpretDataGoKr(JSON.stringify(k), OPT_NCST)), 'resultCode');
});

test('LIVE-2f 결과 코드 정상인데 받은 행 0 → kind empty (TMS는 totalCount가 없어 행 수로 판단)', need(m, 'interpretDataGoKr'), () => {
  const t = JSON.parse(TMS); t.response.body.items = []; delete t.response.body.totalCount;
  assert.equal(kindOf(() => H.interpretDataGoKr(JSON.stringify(t), OPT_TMS)), 'empty');
  const t2 = JSON.parse(TMS); delete t2.response.body.items;
  assert.equal(kindOf(() => H.interpretDataGoKr(JSON.stringify(t2), OPT_TMS)), 'empty');
  const k = JSON.parse(NCST); k.response.body.items = ''; k.response.body.totalCount = 0;
  assert.equal(kindOf(() => H.interpretDataGoKr(JSON.stringify(k), OPT_NCST)), 'empty');
});

test('LIVE-2g JSON도 XML도 아니면 kind parse', need(m, 'interpretDataGoKr'), () => {
  assert.equal(kindOf(() => H.interpretDataGoKr('Unexpected errors', OPT_NCST)), 'parse');
});

// ---------- LIVE-3 키 가림·키 형식 ----------

const RAW = 'AbC+dEf/123==';            // Decoding 형식(+ / = 포함, 가짜 키)
const ENC = 'AbC%2BdEf%2F123%3D%3D';   // 같은 키의 Encoding 형식

test('LIVE-3a 키 형식 — Decoding이면 인코딩, Encoding(%XX 있음)이면 그대로', need(m, 'encodeServiceKey'), () => {
  assert.equal(H.encodeServiceKey(RAW), ENC);
  assert.equal(H.encodeServiceKey(ENC), ENC);
  assert.equal(H.encodeServiceKey(` ${RAW} `), ENC);
});

test('LIVE-3b maskKey — 원문·인코딩형·serviceKey= 값을 모두 가림', need(m, 'maskKey'), () => {
  const s = `a ${RAW} b ${ENC} c https://x/y?serviceKey=zzz&nx=1`;
  const out = H.maskKey(s, RAW);
  for (const k of [RAW, ENC, 'zzz']) assert.ok(!out.includes(k), `${k} 남음: ${out}`);
  assert.ok(out.includes('nx=1'));
  assert.ok(!H.maskKey(`x ${RAW}`, ENC).includes(RAW), 'Encoding 키를 받아도 원문을 가림');
});

// fetch를 잠시 바꿔 requestDataGoKr를 부르고, 던진 오류·요청 URL을 돌려준다
async function callWith(fakeFetch, key) {
  const orig = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url, opts) => { urls.push(String(url)); return fakeFetch(String(url), opts); };
  try {
    const r = await H.requestDataGoKr({
      baseUrl: 'https://apis.example', path: '/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst',
      params: { nx: 102, ny: 84, base_time: '2100' }, key, ...OPT_NCST,
    });
    return { r, urls };
  } catch (e) {
    return { e, urls };
  } finally {
    globalThis.fetch = orig;
  }
}
const textRes = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, text: async () => body });

for (const [form, key] of [['Decoding', RAW], ['Encoding', ENC]]) {
  test(`LIVE-3c ${form} 키 — 요청 URL에 인코딩형이 한 번만(이중 인코딩 없음)`, need(m, 'requestDataGoKr'), async () => {
    const { r, urls } = await callWith(async () => textRes(NCST), key);
    assert.equal(r.items.length, 8);
    assert.ok(urls[0].includes(`serviceKey=${ENC}&`), urls[0].replace(ENC, '***'));
    assert.ok(!urls[0].includes('%25'), '이중 인코딩');
  });

  test(`LIVE-3d ${form} 키 — 네트워크 오류 메시지(URL이 섞여 와도)에 키 없음`, need(m, 'requestDataGoKr'), async () => {
    const { e } = await callWith(async (url) => { throw new TypeError(`Failed to fetch ${url}`); }, key);
    assert.equal(e?.kind, 'network');
    for (const k of [RAW, ENC]) assert.ok(!e.message.includes(k) && !String(e.stack).includes(k), e.message);
  });

  test(`LIVE-3e ${form} 키 — HTTP 오류·XML 본문에 키가 되돌아와도 메시지에 없음`, need(m, 'requestDataGoKr'), async () => {
    const h = await callWith(async (url) => textRes(`bad ${url} ${RAW}`, 500), key);
    assert.equal(h.e?.kind, 'http');
    const x = await callWith(async () => textRes(XML_ERR('30', `KEY ${RAW} ${ENC}`)), key);
    assert.equal(x.e?.kind, 'xml');
    for (const err of [h.e, x.e]) for (const k of [RAW, ENC]) assert.ok(!err.message.includes(k), err.message);
  });
}

test('LIVE-3f 키가 비어 있으면 호출하지 않고 오류', need(m, 'requestDataGoKr'), async () => {
  const { e, urls } = await callWith(async () => textRes(NCST), '  ');
  assert.equal(e?.kind, 'noKey');
  assert.equal(urls.length, 0);
});

// ---------- codex C1 부분·소문자 인코딩 키 ----------

const PART = 'AbC%2BdEf/123==';           // 일부만 인코딩(%2B는 인코딩, / = 는 그대로)
const LOWER = 'AbC%2bdEf%2f123%3d%3d';    // 소문자 퍼센트 인코딩

test('LIVE-3g 부분·소문자 인코딩 키 → 같은 정규 인코딩형(대문자, 이중 인코딩 없음)', need(m, 'encodeServiceKey'), () => {
  assert.equal(H.encodeServiceKey(PART), ENC);
  assert.equal(H.encodeServiceKey(LOWER), ENC);
});

test('LIVE-3h maskKey — 어느 형식의 키를 받아도 원문·정규형·소문자형·입력형을 모두 가림', need(m, 'maskKey'), () => {
  const forms = [RAW, ENC, PART, LOWER, 'AbC%2BdEf%2F123%3d%3D'];
  const text = forms.join(' | ');
  for (const key of forms) {
    const out = H.maskKey(text, key);
    for (const f of forms) assert.ok(!out.includes(f), `키 ${key}: ${f} 남음 → ${out}`);
  }
});

test('LIVE-3i 잘못된 % 표기(디코딩 실패) 키도 던지지 않고 원문을 가림', need(m, 'maskKey', 'encodeServiceKey'), () => {
  const bad = 'Ab%E0%A4zz';
  assert.doesNotThrow(() => H.encodeServiceKey(bad));
  assert.ok(!H.maskKey(`x ${bad} y`, bad).includes(bad));
});

for (const [form, key] of [['부분 인코딩', PART], ['소문자 인코딩', LOWER]]) {
  test(`LIVE-3j ${form} 키 — 요청 URL은 정규형, 네트워크·XML 오류 문구에 어느 형식도 없음`, need(m, 'requestDataGoKr'), async () => {
    const ok = await callWith(async () => textRes(NCST), key);
    assert.ok(ok.urls[0].includes(`serviceKey=${ENC}&`));
    const n = await callWith(async (url) => { throw new TypeError(`Failed ${url} ${key} ${RAW} ${LOWER}`); }, key);
    const x = await callWith(async () => textRes(XML_ERR('30', `${key} ${RAW}`)), key);
    for (const err of [n.e, x.e]) {
      for (const f of [RAW, ENC, PART, LOWER]) assert.ok(!err.message.includes(f) && !String(err.stack).includes(f), err.message);
    }
  });
}

// ---------- codex C3 HTTP 4xx/5xx + XML 본문 ----------

test('LIVE-2i HTTP 오류 상태여도 본문이 XML이면 xml로 해석(22·30 문구·코드 보존)', need(m, 'requestDataGoKr'), async () => {
  for (const status of [401, 429, 500]) {
    const r22 = await callWith(async () => textRes(XML_ERR('22', 'LIMITED'), status), RAW);
    assert.equal(r22.e?.kind, 'xml', `status ${status}`);
    assert.equal(r22.e.code, '22');
    assert.match(r22.e.message, /한도/);
  }
  const r30 = await callWith(async () => textRes(`  ${XML_ERR('30', 'X')}`, 403), RAW);
  assert.equal(r30.e?.kind, 'xml');
  assert.equal(r30.e.code, '30');
  const plain = await callWith(async () => textRes('Service Unavailable', 503), RAW);
  assert.equal(plain.e?.kind, 'http');
  assert.equal(plain.e.status, 503);
});

// ---------- codex C2 BASE_URL 검사 ----------

test('LIVE-3k normalizeBaseUrl — https 절대 주소만, 끝 슬래시 제거. 상대·빈 값·http는 null', need(m, 'normalizeBaseUrl'), () => {
  assert.equal(H.normalizeBaseUrl('https://apis.data.go.kr'), 'https://apis.data.go.kr');
  assert.equal(H.normalizeBaseUrl('  https://apis.data.go.kr///  '), 'https://apis.data.go.kr');
  assert.equal(H.normalizeBaseUrl('https://proxy.example.workers.dev/api/'), 'https://proxy.example.workers.dev/api');
  for (const v of ['/', '///', '   ', '', null, undefined, 'apis.data.go.kr', '//apis.data.go.kr', 'https://', 'https:///x', 'http://apis.data.go.kr', 'ftp://x', 'https://a b']) {
    assert.equal(H.normalizeBaseUrl(v), null, JSON.stringify(v));
  }
});

test('LIVE-3l requestDataGoKr — BASE_URL이 쓸 수 없으면 호출하지 않음(같은 출처로 키를 보내지 않음)', need(m, 'requestDataGoKr'), async () => {
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return textRes(NCST); };
  try {
    for (const baseUrl of ['/', '  ', '///', 'http://x']) {
      let err;
      try { await H.requestDataGoKr({ baseUrl, path: '/p', params: {}, key: RAW, ...OPT_NCST }); } catch (e) { err = e; }
      assert.equal(err?.kind, 'config', JSON.stringify(baseUrl));
      assert.ok(!err.message.includes(RAW));
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = orig;
  }
});
