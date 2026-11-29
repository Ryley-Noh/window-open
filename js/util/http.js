// js/util/http.js — 모든 네트워크 요청의 단일 통로 (PRD 12.3, 13장 오류 처리)
// F-UI 최소판: 같은 출처의 JSON 파일(설정·저장 데이터)을 타임아웃과 함께 읽는다.
// 재시도·캐시(cache.js)·data.go.kr 오류 코드 변환은 api 작업 때 이 파일에 더한다.

const DEFAULT_TIMEOUT_MS = 8000; // PRD 13장 응답 속도 "캐시 없음 8초 이내"

// JSON 읽기 — 시간 초과·HTTP 오류·JSON 오류는 모두 Error로 던진다(호출부가 대체 동작을 정한다)
export async function getJSON(url, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`시간 초과(${timeoutMs}ms): ${url}`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
