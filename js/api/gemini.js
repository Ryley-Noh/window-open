// @fixture tests/fixtures/gemini_explain.sample.json
// js/api/gemini.js — AI 해설 호출 (F-15, PRD 11장). 요청·응답 형식은 docs/api-facts.md 10절(✅ 2026-12-05)만 쓴다.
// - POST {BASE}/{model}:generateContent, 키는 헤더 x-goog-api-key(URL·로그에 남기지 않음)
// - systemInstruction(프롬프트 파일) + contents(입력 JSON) + generationConfig.responseMimeType·responseSchema(PRD 11.4). 생각 설정은 넣지 않는다(12/5 결정)
// - 응답 본문 candidates[0].content.parts[].text(thought 부분 제외), modelVersion은 요청 모델과 다를 수 있어 그대로 돌려준다
// 판정·검사는 하지 않는다(js/core/explain.js). 응답 원문을 저장하지 않는다.
import { postJSON, ApiError } from '../util/http.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_RE = /^models\/[A-Za-z0-9.-]+$/;

// PRD 11.4 출력 형식 — things_to_check 1~3개 (api-facts 10절: minItems·maxItems 허용 확인)
export const EXPLAIN_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    measured_vs_estimated: { type: 'STRING' },
    things_to_check: { type: 'ARRAY', items: { type: 'STRING' }, minItems: 1, maxItems: 3 },
  },
  required: ['summary', 'measured_vs_estimated', 'things_to_check'],
  propertyOrdering: ['summary', 'measured_vs_estimated', 'things_to_check'],
});

// 요청 본문 (순수)
export function buildExplainRequest({ prompt, input }) {
  return {
    systemInstruction: { parts: [{ text: prompt }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: EXPLAIN_SCHEMA },
  };
}

// 응답 → { text, modelVersion, finishReason } (순수). 본문이 없으면 ApiError('empty')
export function parseExplainResponse(json) {
  const c = json?.candidates?.[0];
  const parts = Array.isArray(c?.content?.parts) ? c.content.parts : [];
  const text = parts.filter((p) => !p?.thought && typeof p?.text === 'string').map((p) => p.text).join('');
  if (!text.trim()) throw new ApiError('empty', `AI 해설: 응답 본문이 없어요(finishReason ${c?.finishReason ?? '없음'})`);
  return { text, modelVersion: json?.modelVersion ?? null, finishReason: c?.finishReason ?? null };
}

// 오류 → 사유 코드 (api-facts 10절, 12/5 사람 결정)
// 400 + reason API_KEY_INVALID → key / 그 밖의 400 → request / 429 → quota / 시간 초과·연결 → timeout·network
export function explainErrorCode(e) {
  if (!(e instanceof ApiError)) return 'unknown';
  if (e.kind === 'http') {
    if (e.status === 400 && e.reason === 'API_KEY_INVALID') return 'key';
    if (e.status === 400) return 'request';
    if (e.status === 429) return 'quota';
    return 'http';
  }
  return e.kind; // noKey | config | timeout | network | parse | empty
}

const RETRYABLE = new Set(['timeout', 'network']);

// PRD 11.5 — 호출 1회 + 시간 초과·연결 오류면 retries번 다시. 429·400은 다시 부르지 않는다
// 반환: { text, modelVersion, finishReason, ms, attempts } / 실패: ApiError(kind 그대로, explainErrorCode로 사유 코드)
export async function requestExplain({ key, model, prompt, input, timeoutMs, retries = 1, now = () => performance.now() }) {
  if (!String(key ?? '').trim()) throw new ApiError('noKey', 'AI 해설: 키가 없어요');
  if (!MODEL_RE.test(String(model ?? ''))) throw new ApiError('config', 'AI 해설: 모델 이름 설정이 올바르지 않아요');
  const url = `${BASE}/${model}:generateContent`;
  const body = buildExplainRequest({ prompt, input });
  const t0 = now();
  let attempts = 0;
  for (;;) {
    attempts++;
    try {
      const json = await postJSON(url, body, { headers: { 'x-goog-api-key': String(key).trim() }, timeoutMs, label: 'AI 해설' });
      return { ...parseExplainResponse(json), ms: Math.round(now() - t0), attempts };
    } catch (e) {
      if (attempts <= retries && e instanceof ApiError && RETRYABLE.has(e.kind)) continue;
      throw e;
    }
  }
}

// js/config.js의 GEMINI_KEY. 파일이 없거나 비었거나 config.example.js 자리표시자 그대로면 null(호출하지 않음 → 기본 해설)
export async function loadGeminiKey() {
  let key;
  try {
    key = String((await import('../config.js')).CONFIG?.GEMINI_KEY ?? '').trim();
  } catch {
    return null;
  }
  if (!key) return null;
  try {
    if (key === (await import('../config.example.js')).CONFIG?.GEMINI_KEY) return null;
  } catch { /* 예시 파일이 없으면 빈 값만 거른다 */ }
  return key;
}
