// GEM-1~5 Gemini 호출 래퍼 (F-15, PRD 11.5, api-facts 10절) — 네트워크 없이 globalThis.fetch를 잠시 바꿔 시험한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load, need } from './_helpers.mjs';

const m = await load('js/api/gemini.js');
const G = m.mod || {};
const FX = new URL('../fixtures/gemini_explain.sample.json', import.meta.url);
const hasFx = existsSync(FX);

const OK_BODY = {
  candidates: [{ content: { role: 'model', parts: [{ text: '{"summary":"가","measured_vs_estimated":"나","things_to_check":["다"]}' }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
  modelVersion: 'gemini-3.6-flash',
};
const ERR_KEY = { error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT',
  details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com' }] } };
const ERR_400 = { error: { code: 400, message: 'Invalid JSON payload', status: 'INVALID_ARGUMENT' } };
const ERR_429 = { error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } };

// 차례로 응답(또는 던질 오류)을 돌려주는 가짜 fetch. calls에 요청을 남긴다
async function withFetch(seq, fn) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const r = seq[Math.min(calls.length - 1, seq.length - 1)];
    if (r instanceof Error) throw r;
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => JSON.stringify(r.body) };
  };
  try { return await fn(calls); } finally { globalThis.fetch = orig; }
}
const ARGS = { key: 'test-key', model: 'models/gemini-3.5-flash-lite', prompt: '프롬프트', input: { a: 1 }, timeoutMs: 1000 };
const codeOf = async (p) => { try { await p; return 'none'; } catch (e) { return G.explainErrorCode(e); } };

test('GEM-1 저장한 실제 응답(fixture) → 본문 JSON·modelVersion', hasFx ? need(m, 'parseExplainResponse') : { skip: 'tests/fixtures/gemini_explain.sample.json 저장 대기(사람)' }, () => {
  const r = G.parseExplainResponse(JSON.parse(readFileSync(FX, 'utf8')));
  const o = JSON.parse(r.text);
  assert.equal(typeof o.summary, 'string');
  assert.ok(Array.isArray(o.things_to_check));
  assert.equal(typeof r.modelVersion, 'string');
});

test('GEM-2 요청 — 헤더 키(URL에 없음)·systemInstruction·responseSchema, 응답 → text·modelVersion', need(m, 'requestExplain'), async () => {
  await withFetch([{ status: 200, body: OK_BODY }], async (calls) => {
    const r = await G.requestExplain(ARGS);
    assert.equal(JSON.parse(r.text).summary, '가');
    assert.equal(r.modelVersion, 'gemini-3.6-flash');
    assert.equal(r.attempts, 1);
    assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.ok(!calls[0].url.includes('test-key'));
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['x-goog-api-key'], 'test-key');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.systemInstruction.parts[0].text, '프롬프트');
    assert.equal(body.contents[0].parts[0].text, '{"a":1}');
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(body.generationConfig.responseSchema.required, ['summary', 'measured_vs_estimated', 'things_to_check']);
    assert.ok(!('thinkingConfig' in body.generationConfig));
  });
});

test('GEM-3 오류 구분 — 400+API_KEY_INVALID → key, 그 밖의 400 → request, 429 → quota(재시도 없음)', need(m, 'requestExplain', 'explainErrorCode'), async () => {
  await withFetch([{ status: 400, body: ERR_KEY }], async (calls) => {
    assert.equal(await codeOf(G.requestExplain(ARGS)), 'key');
    assert.equal(calls.length, 1);
  });
  await withFetch([{ status: 400, body: ERR_400 }], async () => assert.equal(await codeOf(G.requestExplain(ARGS)), 'request'));
  await withFetch([{ status: 429, body: ERR_429 }], async (calls) => {
    assert.equal(await codeOf(G.requestExplain(ARGS)), 'quota');
    assert.equal(calls.length, 1, '429는 다시 부르지 않음');
  });
});

test('GEM-4 연결 오류 → 1회 재시도 후 성공 / 두 번 모두 실패면 network', need(m, 'requestExplain', 'explainErrorCode'), async () => {
  await withFetch([new TypeError('Failed to fetch'), { status: 200, body: OK_BODY }], async (calls) => {
    const r = await G.requestExplain(ARGS);
    assert.equal(r.attempts, 2);
    assert.equal(calls.length, 2);
  });
  await withFetch([new TypeError('Failed to fetch')], async (calls) => {
    assert.equal(await codeOf(G.requestExplain(ARGS)), 'network');
    assert.equal(calls.length, 2);
  });
});

test('GEM-5 키 없음·모델 이름 오류는 부르지 않음, 본문 없는 응답 → empty, 오류 문구에 키 없음', need(m, 'requestExplain', 'explainErrorCode'), async () => {
  await withFetch([{ status: 200, body: OK_BODY }], async (calls) => {
    assert.equal(await codeOf(G.requestExplain({ ...ARGS, key: '  ' })), 'noKey');
    assert.equal(await codeOf(G.requestExplain({ ...ARGS, model: '../x' })), 'config');
    assert.equal(calls.length, 0);
  });
  await withFetch([{ status: 200, body: { candidates: [{ content: { parts: [{ text: '생각', thought: true }] }, finishReason: 'MAX_TOKENS' }] } }],
    async () => assert.equal(await codeOf(G.requestExplain(ARGS)), 'empty'));
  await withFetch([{ status: 400, body: ERR_KEY }], async () => {
    try { await G.requestExplain(ARGS); } catch (e) { assert.ok(!e.message.includes('test-key')); }
  });
});
