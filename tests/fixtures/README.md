# tests/fixtures — 실제 API 응답 저장본

`js/api/*.js`의 파서는 여기 있는 **실제 응답**을 기준으로 작성한다. 필드명을 추측하지 않기 위해서다.
시연용 폴백 데이터(`data/fallback/`)를 만들 때도 출발점이 된다.

## 저장 방법
1. 브라우저 주소창이나 개발자 도구(Network 탭)로 API를 1번 호출한다.
2. 응답 JSON을 복사해 `출처_내용.sample.json`으로 저장한다.
   - 예: `tms_ulsan.sample.json`, `kma_ncst.sample.json`, `kma_fcst.sample.json`, `airkorea_rltm.sample.json`
3. 저장 전에 지운다: 요청 URL의 `serviceKey`, `BRNO`, `TELNO`, `cmpnyTelno`, `rprsntvNm`.
4. 크면 레코드를 앞부분 20건 정도만 남긴다. 상태 문자열("측정자료확인중")이나 `null`이 든 행은 꼭 1건 이상 남긴다.
5. 파일 맨 위가 JSON이어야 하므로 메모는 같은 이름의 `.md`에 적는다(호출 날짜·시각·요청 파라미터).
6. `docs/api-facts.md`의 상태를 ✅로 바꾸고 fixture 이름을 적는다.

`scripts/check.mjs`가 `"BRNO":` 같은 민감 필드와 키 모양 문자열을 검사한다.
