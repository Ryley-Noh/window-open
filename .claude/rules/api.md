---
paths:
  - "js/api/**"
  - "js/util/http.js"
  - "tests/fixtures/**"
---
<!-- js/api 외부 API 호출·응답 파싱 규칙 (필드명 추측 금지) -->

# js/api 규칙

- **필드명을 추측하지 않는다.** `docs/api-facts.md`에서 상태가 ✅(실제 호출 확인) 또는 📄(문서 확인)인 요청 파라미터·응답 필드만 쓴다. ❓이면 코드를 쓰지 말고 `// TODO(V-xx): 필드명 확인 필요 — 확인 방법: 기술문서 / 실제 호출`을 남긴 뒤 보고한다.
- 파일 맨 위에 기준 fixture를 적는다: `// @fixture tests/fixtures/tms_ulsan.sample.json`. fixture가 없을 수밖에 없으면 `// @fixture none (카카오 SDK 콜백)`처럼 이유를 적는다. `scripts/check.mjs`가 검사한다.
- `fetch`를 직접 부르지 않는다. 모든 호출은 `js/util/http.js`의 래퍼(타임아웃·재시도·캐시·폴백)를 거친다.
- 브이월드 JSONP는 `js/api/vworld.js`만 예외(PRD 10.2.8).
- API 모듈은 **응답 → 내부 형식 변환**까지만 한다. 판정·점수·화면 조작을 하지 않는다. 숫자 변환과 상태 문자열 분리는 가능하면 `js/core/tmsParse.js` 같은 순수 함수로 빼서 테스트한다.
- 응답 경로가 API마다 다르다. TMS는 `response.body.items`, 인허가는 `response.body.items.item`, 팩토리온은 `body.items.item`. 섞지 않는다.
- data.go.kr 오류 코드(22 한도 초과, 30 미등록 키 등)는 사용자 문구로 바꿔 던진다.
- 캐시 키와 유효 시간은 PRD 10장 표를 따른다(TMS 30분, 초단기실황·예보 60분, 측정소 60분, 생활기상지수 3시간).
- fixture 저장 규칙: 실제 응답을 그대로 저장하되 **요청 URL의 serviceKey, 응답의 BRNO·TELNO·대표자명은 지운다.** 크면 앞부분 몇 건만 잘라 `*.sample.json`으로 둔다. 파일 이름 앞에 출처를 쓴다(`tms_`, `permit_`, `kma_ncst_` 등).
- 새 필드를 확인했으면 `docs/api-facts.md`를 같은 작업에서 갱신한다(상태·확인일·근거).
