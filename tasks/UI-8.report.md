# UI-8 작업 보고

- **날짜**: 2026-12-13
- **상태**: 진행 중 — Claude Code, 12/13 (화면 확인 버그 수정·회귀 테스트 추가 끝, rules.json 사람 승인 대기)

## 한 일
- `index.html` — 면책 전문의 키·저장 자료 두 문장 삭제. 가상 예시 설명은 `<p id="demo-note" hidden>`으로 옮김(1-1)
- `js/ui/cards.js` — `liveFailMode({ hasKey, tmsOk, demo })`(live|snapshot|error), `shouldAutoExplain(openedFold, status)`, 해설 카드 상태 idle(빈 칸)·loading(문구만)·retry("다시 시도" 버튼)·done. 답 카드의 위치 미확인 줄 삭제(근거 표 아래 줄은 그대로)
- `js/main.js` — 일반 화면은 키 없음(NO_KEY)·굴뚝 실패(TMS_FAILED)면 `renderLiveError`(판정·배지 없음, 확인 그림, 기다림 카드, 우리 집만 지도, 펼치기 숨김, "다시 시도" = 같은 위치 showPlace). `?demo`는 예전 그대로(저장 자료 + 배지). `#demo-note`는 ?demo일 때만 보임. 펼치기 클릭이 `shouldAutoExplain`이면 바로 해설 시작. 새 결과가 오면 열린 AI 펼치기를 닫음(다음에 열 때 새로 부름). 주소 검색 `notUlsan` → `addressUlsanOnly`
- `js/api/kakaoLocal.js` — `ulsanQuery`(검색어에 "울산"이 없으면 앞에 붙임. 첫 낱말이 다른 시·도 이름이면 붙이지 않음), `toCandidates(..., { ulsanOnly })`(울산만 남긴 뒤 5개로 자름, 울산 0건이면 notUlsan). `searchAddress`가 둘 다 씀
- `js/core/explain.js` — LLM 입력에서 `unlocated_facility_count` 삭제, 기본 해설의 위치 미확인 문장 삭제(판정 함수는 그대로)
- `data/prompt_explain.v1.txt` 규칙 11 뒷문장 삭제(카드 승인, 파일 이름 v1 그대로). `data/explain_templates.json` `unlocated` 키 삭제
- `config/rules.json` — 새 키 `text.ui.error.{headline, reason, retry}`, `text.explain.retry`(**사람 `--accept-rules` 대기**)
- `tests/unit/ui8.test.mjs` 새로 씀(UI8-NOTE·ERR·ADDR·UNLOC·AI 19개, 구현 전 실패 12 / 건너뜀 6 확인). `tests/unit/explain.test.mjs` 바뀐 동작 기대값 3곳만 고침(EXPL-1a 필드 목록, EXPL-1d, EXPL-6b 위치 미확인 문장)
- `js/main.js` — TMS 응답 객체가 있어도 `facilities`가 비어 있으면 일반 화면 오류 안내로 가도록 성공 조건 보완. `tests/unit/ui8.test.mjs`에 빈 TMS 회귀 검사 추가(Codex)
- **버그 수정(화면 확인에서 발견, 막음)**: 일반 화면에서 키가 있어도 모든 주소가 오류 안내(NO_KEY)로 감. 원인 `js/main.js` showPlace의 키 단계 호출 `liveFailMode({ hasKey, tmsOk: false, demo })` — 키만 보는 자리인데 `tmsOk: false`라 `?demo`가 아니면 늘 error. → `tmsOk: true`로 고침(굴뚝 실패는 지금 자료를 받은 뒤 `tmsOk: status.tms.ok` 호출에서 따로 판단). `?demo`는 영향 없었음
- `tests/unit/ui8.test.mjs` 회귀 테스트 추가 "UI8-ERR showPlace 호출 순서": showPlace 안 liveFailMode 호출이 2번, 키 단계(fetchLive 앞)는 `tmsOk: true`, 굴뚝 단계(뒤)는 `status.tms.ok`, 키 있음·일반 화면이면 error가 아님

## 테스트
- 버그 수정 뒤 `node --test tests/unit`: 통과 637 / 실패 0 / 할 일 5(기존 V-xx). `ui8.test.mjs` 20개 통과
- 버그 수정 뒤 `node scripts/check.mjs`: rules.json 승인 1개만 실패(사람 `--accept-rules` 뒤 다시 실행), 나머지 통과(경고는 기존 것)
- 새로 통과: UI8-NOTE, UI8-ERR, UI8-ADDR, UI8-UNLOC, UI8-AI

## 검토 (AGENTS 5-1)
- Claude reviewer: 미실행 — 이 교대 세션에서는 reviewer 결과가 전달되지 않음
- Codex 2차: 막음 1건(TMS 빈 응답 성공 처리) 확인 후 `js/main.js`와 UI8 회귀 검사에 반영. 반영 뒤 관련 테스트·전체 단위 테스트 통과
- Codex 2차: 막음 1건(rules.json 승인 해시) — 사람만 `--accept-rules` 실행 가능하여 미반영
- 화면(Claude, Live Server): 1-1·2·3·4 정상, 일반 화면 키 있음 → 오류 안내 버그(위 "버그 수정") 발견·수정

## 결정 필요 (사람이 답할 것)
- [x] 주소 검색어가 **다른 시·도 이름으로 시작하면 "울산"을 붙이지 않게** 하는 현재 방식을 유지(사용자 승인)
- [x] AI 해설 펼치기가 열린 채 새 결과가 오면 **펼치기를 닫게** 하는 현재 방식을 유지(사용자 승인)

## 미룬 것
- `tools/explain-eval.html`·`tools/gemini-probe.html`의 예시 입력·프롬프트 복사본에 `unlocated_facility_count`·규칙 11 뒷문장이 남아 있음 — 카드 범위 밖 도구라 그대로 둠(앱 동작 영향 없음). 다음 도구 정리 때
- PRD v0.8.8 반영(카드 "PRD 반영 목록") — 기획 담당

## 다음 할 일
- 사람: `node scripts/check.mjs --accept-rules`
- 사람: `node scripts/check.mjs --accept-rules` 실행 후 `node scripts/check.mjs` 재실행
- 사람이 Chrome 창을 복원해 UI-8 화면 확인(오류 안내·주소 후보·AI 해설 한 번 호출)
