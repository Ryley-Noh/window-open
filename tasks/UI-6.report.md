# UI-6 작업 보고 — 지도 먼저 보이는 한 화면 · 쉬운 말 · 칸 맞추기

- **날짜**: 2026-12-08
- **상태**: 막힘(UI-5 커밋 대기) — 계획 승인됨. Claude Code, 12/08

## 사람 결정(계획 승인, 12/8)
- 결정 2 → A: `itemNames`를 쉬운 이름으로 바꿈(기본 해설도 같이)
- 결정 3 → 보고서의 새 키 이름 그대로
- 결정 4 → B: 화면 확인은 사람이 Live Server로
- rules.json 화면 문구 키는 에이전트가 직접 넣음(UI-5 때처럼) → 사람이 diff 확인 후 `--accept-rules`. `ui.map.initialView = { "lat": 35.50, "lng": 129.27, "level": 9 }`
- 순서: 테스트 먼저(실패 확인) → rules.json 문구 키 → 구현 → check → reviewer → Codex 2차
- 12/8 확인: 사람이 "UI-5 커밋했다"고 했으나 저장소에 UI-5 커밋 없음(HEAD `3414cd3`, 모든 브랜치·stash 없음). `check.mjs`가 rules.json 승인 대기로 실패 → `.githooks/pre-commit`이 커밋을 막은 것으로 보임

## 시작 조건 점검 (카드 0절)
- **UI-5가 아직 커밋되지 않았다.** `git log` 맨 위는 `3414cd3 PRD v0.8.5 …`이고, UI-5 변경(index.html·css·main.js·cards/map/panel.js·rules.json·tests 등 13개 파일)이 작업 트리에 그대로 있다
- `node scripts/check.mjs`: 실패 1 — `config/rules.json` 승인 대기(사람 `--accept-rules`). 단위 테스트는 통과
- 카드 0절: "UI-5를 먼저 커밋하고 시작한다" → 사람이 ① rules.json diff 확인 후 `--accept-rules` ② UI-5 커밋을 한 뒤 시작한다

## 계획 (승인 대기)

### 바꿀 파일 (카드 범위 그대로)
- `tests/unit/ui6.test.mjs`(새로, 먼저) — UI6-FLOW · DIR · TEXT · GRID · DEMO · FOLD
- `index.html` — `#start` 지움, `#result` 늘 보임, B안 배치(머리 띠 흰 바탕 · 답 카드 12칸 안 7|5 · 지도 8 | 측정소·사업장 4 · 펼치기 버튼 3개 + 전체 폭 영역 1개), `?demo` 줄(발표용 예시·시나리오 6개 쉬운 이름, W-번호는 `title`), 주소 검색 불가 때 예시 3개, placeholder·[찾기], Pretendard CDN 링크
- `css/style.css` — 2-1절 토큰, 12칸 격자(간격 18px·최대 1240px), 둘째 줄 높이 맞추기(flex·`auto 1fr`), `.card-head` 하나, 카드별 margin·padding 토큰 정리, 주소 후보 떠 있는 상자, < 900px 한 열(답 → 측정소 → 지도 → 사업장 → 버튼), 페이드 200ms(`prefers-reduced-motion` 없음)
- `js/ui/cards.js` — `emptyView(text)`(처음 상태 기다림 문구), `summaryTiles(vm, text)`(바람·동네 공기·공기 머무름 — vm 값만, 정온·확인 불가·없음), `windDirName(deg, dirNames)`(22.5° 칸, 화면 표시용), 답 카드 B안 모양, 측정소 46px 원 칩
- `js/ui/panel.js` — 상위 3곳 → 오른쪽 열 "지금 살펴볼 사업장" 카드(`topCardData` 그대로), 펼치기 버튼 3개(한 번에 하나, `aria-expanded`·`aria-controls`), 패널 문구 키
- `js/ui/map.js` — 처음 지도(`ui.map.initialView`), 울산 사업장 중립색 테두리 원(D1 B, 이름표·부채꼴 없음) + 지도 위 안내, 같은 지도 객체로 `setCenter`+`setLevel(8)` 이동, 바람 상자 16방위 문구
- `js/main.js` — `showResult`·`scrollTo` 지움, 처음 상태/불러오는 중(`aria-busy`)/결과 전환, 울산 밖 → 처음 상태로, 후보 고르면 목록 닫고 답 카드 큰 글씨로 포커스, `?demo` 판별, 바람 오류 때 지도 칸 유지 + 요약 "바람" 칸 오류 문구, 지도에서 사업장 고르면 "계산 과정 보기" 열기
- 기존 테스트(ui1·ui3·ui5·group·link) — 이 카드에서 바꾼 문구 기대값만

### 고치지 않는 것
- `core/*`, 판정·점수·등급·W 규칙, AI 프롬프트, 3단계 근거 표 문구, `config/rules.json`(사람)

### rules.json — 사람이 넣을 키 (에이전트는 목록·diff 제안만)
- 카드 3장 표의 바뀌는 문구 전부
- 새 키(이름은 제안): `ui.map.initialView`(`{ lat, lng, level }` — 울산 전체가 보이는 값, **숫자라 사람이 정함**), `ui.map.startHint`("주소를 넣으면 우리 집 기준으로 보여 드려요"), `ui.summary.{wind, air, stay, waiting}`("바람"·"동네 공기"·"공기 머무름"·"주소를 고르면 보여요"), `ui.empty.{headline, reason}`("우리 집 주소를 넣어 주세요"·"주소를 고르면 지금 창문을 열어도 될지 알려 드려요"), `ui.empty.loading`("불러오는 중이에요…"), `ui.demo.label`("발표용 예시:"), `ui.demo.scenarios.{w4,w0,high,w1,alert,calm}`(3.1 쉬운 이름), `ui.head.radiusTime`("주변 {radius}km · {time} 기준"), `stagnation.hour`("{hour}시 예보"), `panel.approx`("위치는 대략 {r}km 안쪽이에요")
- 구현이 rules.json 키를 읽으므로 **진행 순서 제안**: ① 에이전트가 테스트 + 키 diff 제안을 먼저 보고서에 올림 → ② 사람이 rules.json 반영 → ③ 에이전트 구현

## 결정 필요 (사람이 답할 것)
- [ ] **1. UI-5 커밋** — `--accept-rules` 후 UI-5 커밋(카드 0절). 끝나면 알려 주면 시작
- [ ] **2. `itemNames`를 쉬운 이름으로 바꾸면 AI 쪽도 바뀜** — `text.itemNames`는 화면뿐 아니라 `core/explain.js` `fillTemplate`(AI 실패 때 기본 해설 W-1 문장)과 AI 설정(`main.js` runExplain `itemNames`)에도 들어간다(카드 "확인이 필요한 것" 3번째)
  - A(추천). 같은 키를 그대로 바꿈 — 기본 해설도 "초미세먼지"로 쉬워짐. AI 프롬프트·core 코드는 안 바뀜(입력 값만). 해설 검증(금칙어·숫자)에 영향 없음
  - B. 화면용 키를 따로(`itemNamesEasy`) — AI·기본 해설은 PM2.5 그대로
- [ ] **3. rules.json 키 이름** — 위 "새 키" 이름대로 써도 되는지(다르게 원하면 알려 주기)
- [ ] **4. 화면 확인 방법** — UI-5 때 헤드리스 Chrome이 자동 승인 검사에 막혔음. A. 다시 시도 / B. 사람이 Live Server로(카드 "화면 확인" 표)

## 미룬 것
- (UI-5에서 넘어옴) B6 이름표 겹침, R5 ui.md 문장, R6 칩 날짜

## 다음 할 일
- 결정 1~3 답을 받으면: 테스트 먼저(실패 확인) → rules.json diff 제안 → 사람 반영 → 구현 → check → reviewer → Codex 2차
