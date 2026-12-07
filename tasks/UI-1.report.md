# UI-1 작업 보고

- **날짜**: 2026-12-07
- **상태**: 완료(커밋 대기) — 사람 결정 7건 반영, 재확인 막음 0·고칠 것 0("참고"만). 남은 것: 사람 `--accept-rules`·Live Server·Lighthouse 전후·커밋. Claude Code, 12/07

## 한 일
- `tests/unit/ui1.test.mjs` (새 파일, 테스트 먼저) — UI1-STATE·UI1-GRADE·UI1-STATION·UI1-TEXT 17개. 처음 실행: 실패 2·건너뜀 15(미구현) 확인 후 구현
- `js/ui/cards.js`
  - `adviceState(vm)` — 창문 그림 상태(`open`·`short`·`close`·`check`). W-0 + 낮음 → check, 그 밖은 rule: W-1·W-2 → close, W-3 → short, W-4 → open(W-0 + 보통·높음은 grade로 short·close — 사람 결정 12/7 B). rule이 없을 때만 grade(높음 → close, 그 밖 → short). **열림 그림은 W-4 + 낮음에서만**(AGENTS 3.4, 검토 R2). 예전 `adviceTone`과 결과 같음(W-0 + 낮음만 open → check)
  - `gradeKey(name)` — 좋음·보통·나쁨·매우나쁨 → good·normal·bad·verybad, 그 밖 → none
  - `stationLineParts(station, text)` — 답 카드 "근처 측정소 공기: [칩] 등급" 한 줄. 새 계산 없이 측정소 등급 중 가장 나쁜 것을 고르기만(아래 "등급 값의 출처")
  - `gradeChip(key)` — 인라인 SVG 칩: 색(`--grade-*`) + 채움 모양(좋음 빈 원 · 보통 반 · 나쁨 ¾ · 매우나쁨 꽉 참 · 없음 점선) + 바깥 얇은 진한 테두리. 글자는 진한 색
  - `windowArt(state)` — 인라인 SVG 창문 그림 4종(열림: 양쪽 창 밖으로 + 바람 줄 · 짧게: 오른쪽 창 반쯤 + 바람 줄 1 · 닫힘: 걸쇠 · 확인: 점선 창 + 물음표). `aria-hidden`, 큰 초록 체크·"안심" 아이콘 없음
  - `renderAdviceCard` 다시 짬 — 위치 이름(`vm.home.label`) → [그림 | 큰 글씨 → 배지 → 작은 글씨] → 측정소 한 줄(점선으로 나눔) → 경보 확인 불가 → 대기정체 → 기준 시각·참고용 + W-0 [왜?] → W-1 두 정보 → 위치 미확인. 카드에 `data-advice`·`data-rule`, 칩에 `data-grade`. 문구는 모두 `decideWindowAdvice` 결과·`rules.json` 그대로
  - `renderStationCard` — `GRADE_CLASS`(`g-*`) 지우고 `data-grade` + 칩, 등급 글자는 `--ink`
  - `ITEM_ORDER`를 파일 위쪽으로 옮김(값 그대로)
- `css/style.css`
  - `:root` 토큰: `--grade-*` 5색(카드 표 값), `--advice-ink`·`--advice-accent`·`--advice-glass`, `--alert`(예전 `--close` 값), `--space-*`·`--fs-*`(rem)·`--radius`·`--radius-sm`·`--flow-max: 760px`. `--open`·`--short`·`--close` 지움(쓰던 곳은 답 카드·경보 배너뿐 — 배너는 `--alert`로)
  - 결과 화면 좌우 2단 → 가운데 한 줄 흐름(최대 760px). 지도 높이 PC 460px(좁은 화면 50vh, 최대 480px)
  - 답 카드·창문 그림(짧은 등장 0.5s 한 번, `prefers-reduced-motion`이면 정지)·측정소 한 줄·칩·하단 안내 바(`position: sticky; bottom: 0` — 흐름 안이라 본문 끝을 가리지 않음)·면책 전문 `:focus`
  - `.disclaimer-short`·`.col-info`·`.g-*`·`.tone-*` 규칙 지움. `.note`는 주소 검색 안내 줄(main.js)이 써서 남김
- `index.html`
  - 시작 화면 `.note` 지움, 결과 상단 `.disclaimer-short` 지움(하단 바로 옮김). `#source-badge`는 그대로
  - 결과 순서: 경보 배너 → 답 카드 → 지도(범례·지도 표 `#map-list` 포함, `.col-map` 그대로) → 측정소 카드 → AI 해설 → 근거 표. `.col-info` 감싸개 지움
  - 면책 `<footer id="disclaimer" tabindex="-1">`, 하단 `<aside class="notice-bar">`(문구는 `rules.json text.noticeBar`와 같아야 함 — UI1-TEXT가 검사)
- `js/ui/map.js` — 지도를 처음 만들 때 `ResizeObserver`로 컨테이너 크기가 바뀌면 `map.relayout()`(숨김 → 보임, 창 크기 변경 포함). 기존 `renderMap` 끝의 `relayout()`·`setBounds`는 그대로
- `config/rules.json` — `text.stationLine`(`label` "근처 측정소 공기:", `levelItem` "{level} ({item})"), `text.noticeBar`(`text` = 사람 결정 R7 문구, `more` "자세히"), `basis.text`에 두 키 근거 한 줄. **사람 `--accept-rules` 필요**
- `js/main.js` 고치지 않음 — 위치 이름은 `vm.home.label`을 카드가 직접 그리고, relayout은 map.js 안에서 처리. 하단 바 문구는 HTML 정적(규칙 파일 못 읽어도 보임 — F-10) + 테스트로 rules.json과 같은지 확인
- `AGENTS.md` 3.4·`.claude/rules/ui.md` "화면 구성" — 측정값 한 줄 예외 문장 한 줄씩. **카드 "바꿀 파일" 밖이지만 사람 지시(12/7 R8 승인)**
- `core/*` 고치지 않음. `assets/` 새 파일 없음(그림은 모두 인라인 SVG)

### 창문 안내 색 (카드 요구: 후보와 대비)
| 후보 | 값 | 흰 바탕 대비 | 등급 5색과의 구분 | 쓰임 |
|---|---|---|---|---|
| A 슬레이트(채택, 주색) | `#334155` | **10.35:1** | 채도가 낮은 남회색 — 등급 파랑 `#1163ec`(대비 5.22)·없음 회색 `#646464`(5.92)보다 훨씬 진함 | 카드 위 테두리·창틀·창·걸쇠 |
| B 보라(채택, 강조) | `#6d28d9` | **7.10:1** | 색상각 263° — 파랑 218°와 45° 차이. 적색약에서는 파랑과 비슷해 보일 수 있음 → 바람 줄·물음표에만 쓰고 뜻은 그림 모양으로 | 바람 줄·물음표 |
| (참고) 진한 보라 | `#5b21b6` | 8.98:1 | B보다 파랑과 더 멀어 보임 | 쓰지 않음 — B가 너무 파랗게 보이면 바꿀 후보 |
- 상태(열림·짧게·닫힘·확인)는 **색이 아니라 그림 모양**으로 구분한다(네 상태 모두 같은 2색). 두 색 모두 글자에 써도 4.5:1 이상
- 등급 5색 흰 바탕 대비(측정 · 참고): 좋음 5.22 · 보통 3.68 · 나쁨 1.97 · 매우나쁨 5.09 · 없음 5.92 → 카드 결정대로 등급 글자는 `--ink`(17.7:1), 색은 칩에만. 나쁨 주황 칩은 그래픽 대비 3:1이 안 돼 칩 바깥에 진한 테두리(0.75px `--ink`)를 둠

### 측정소 한 줄에 쓴 등급 값의 출처
- 값: `vm.station.grades`(측정소 카드와 `decideWindowAdvice`가 받는 것과 같은 객체 — 에어코리아 응답의 한글 등급, 등급 변환은 `api/airkorea.js`). 새 계산 없음 — 등급 순서(좋음 < 보통 < 나쁨 < 매우나쁨)로 가장 나쁜 것을 고르기만
- **항목: 지금은 W-1 판단과 같은 6개(PM10·PM2.5·O₃·NO₂·SO₂·CO) — 임시.** 카드 원안은 "PM10·PM2.5 중 나쁜 쪽(이미 W-1 판단에 쓰는 값)"이었는데, 실제 W-1(`decideWindowAdvice`)은 6개 항목 중 하나라도 '나쁨'이면 적용된다. PM 두 항목만의 대표 등급은 vm 어디에도 없다 → 카드 "멈추고 묻기"에 해당해 사람에게 물었고, **"보고서에 남기고 추후 판단"**(12/7). 그동안은 큰 글씨와 절대 어긋나지 않는 쪽(6개)을 쓴다. 항목 목록은 `cards.js` `STATION_LINE_ITEMS` 한 줄이라 바꾸기 쉽다
- 고르는 순서도 W-1 → W-0과 같게: '나쁨' 이상 항목이 있으면 확인 여부와 무관하게 그 등급 + 항목 이름("나쁨 (PM2.5)"), 없고 측정소 확인 불가(`stationConfirmed`)면 none, 아니면 가장 나쁜 등급(항목 이름 없음). 테스트 UI1-STATION "큰 글씨와 같은 편"이 W-1 ↔ 나쁨 이상, W-0 ↔ none을 검사
- 확인 불가 문구: 카드 원안은 `text.noStation`("측정소 공기 상태는 확인하지 못했어요")이었으나 W-0 작은 글씨에 같은 문장이 이미 있어 화면에 두 번 보였다 → **이미 있는 배지 문구 `text.badges.noStation`("측정소 값 확인 불가")** 를 씀(새 문구 없음)

## 테스트
- `node scripts/check.mjs`: 단위 테스트 **통과 500 / 실패 0 / 건너뜀 0 / 할 일 5** (기존 481 + 새 19 — 검토 반영 회귀 테스트 2개 포함)
- 검사 실패 1개: "config/rules.json 변경 감지" — 사람 승인 대기(예상한 실패)
- 새로 통과: UI1-STATE(시나리오 6종 + 네 경로 + open은 W-4에서만 + W-4라도 낮음 아니면 open 아님), UI1-GRADE, UI1-STATION(확인됨·나쁨 이상·확인 불가·한 항목만·확인 불가 + 나쁨·큰 글씨와 같은 편·예상 밖 등급 문자열), UI1-TEXT(새 키·금칙어·index.html 하단 바 = rules.json)
- 화면 확인(에이전트, 헤드리스 Chrome으로 Live Server 5500 · 1440px·360px — 캡처는 저장소 밖, 사람 캡처를 대신하지 않음):

| 화면 | data-advice / rule | 측정소 한 줄 | 확인한 것 |
|---|---|---|---|
| 시나리오 W-4 | open / W-4 | 보통 | |
| 시나리오 W-0 | check / W-0 | 측정소 값 확인 불가(none) | [왜?] 있음 |
| 시나리오 높음 | close / W-2 | 보통 | |
| 시나리오 측정소 나쁨 | close / W-1 | 나쁨 (PM2.5) | W-1 두 정보("굴뚝·바람 판정: 낮음 (점수 0)") |
| 시나리오 모의 경보 | close / W-1 | 보통 | 경보 배너 + 모의 표시, W-1 두 정보 |
| 시나리오 정온 | short / W-3 | 보통 | 대기정체 "높음 · 06시 발표" |
| 예시 덕신리 | close / W-2 | 좋음 | 대기정체 줄 |
- 모든 화면: 가로 스크롤 없음, 하단 바가 화면 맨 아래에 보임(1440×900·360×900), 지도 760×460 그려짐(회색 없음), 근거 표 버튼 → `aria-pressed=true` + 지도 이름표 강조, [자세히] → `#disclaimer`. 360px에서 답 카드 아래 끝 290~515px(첫 화면 안)
- 콘솔: 브이월드 `INCORRECT_KEY` 경고만(이번 변경과 무관, 기존 환경)

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer: 막음 0 / 고칠 것 2 / 참고 7
- 2차 Codex(읽기 전용, codex-rescue): 막음 4 / 고칠 것 2 / 참고(문제 없음 확인 5)
- 두 검토 종합(같은 지적은 묶음):

| # | 지적 | 출처 | 처리 |
|---|---|---|---|
| R1 | `stationLineParts` — PM10·PM2.5가 null은 아니지만 등급 순서 밖 문자열("측정자료확인중" 등)이면 `worst.level`에서 TypeError → 답 카드 전체가 안 그려짐(재현함) | Codex 막음 1 · reviewer 참고 3 | **반영** — `worst == null`이면 none. 테스트 UI1-STATION 예상 밖 등급 |
| R2 | `adviceState({ grade: null, advice: { rule: 'W-4' } })` → open(깨진 vm에서 열림 그림) | Codex 고칠 것 1 | **반영** — open은 grade '낮음'일 때만, 아니면 short. 테스트 UI1-STATE W-4 + 낮음 아님 |
| R3 | ResizeObserver를 끊지 않아 SDK 실패 → 재시도 때 쌓임 | Codex 막음 2 · reviewer 참고 5 | **반영** — `resizeObs` 하나로, 새로 만들 때 `disconnect()` |
| R4 | sticky 바가 Tab으로 옮긴 요소를 가릴 수 있음 · `.disclaimer:focus`가 마우스 클릭에도 테두리 | reviewer 참고 6 | **반영** — `html { scroll-padding-bottom: 4rem }`, `:focus-visible` |
| R5 | 하단 바가 문서 끝 sticky라 결과가 길면 첫 화면에 안 보일 수 있음 | Codex 막음 4 | **반영 안 함(측정으로 반박)** — `position: sticky; bottom: 0`은 원래 자리가 화면 아래에 있으면 화면 아래 끝에 붙는다. 헤드리스 Chrome 1440×900·360×900, 결과 7화면 모두 처음부터 바가 864~900px(360px은 844~900)에 보임 |
| R6 | 하단 바 문구가 HTML에 고정 — rules.json을 바꾸면 화면과 어긋남 | Codex 막음 3 · reviewer 참고 7 | **사람 결정** (아래 "결정 필요") — 지금은 UI1-TEXT가 두 문구가 같은지 검사해 어긋나면 `check.mjs`(커밋 전)가 실패 |
| R7 | F-10 필수 내용 중 "배출농도 ≠ 대기농도"·"사업장 위치는 대략 위치"가 하단 바에 없어 스크롤해야 보임(예전 상단 짧은 면책에는 있었음) | reviewer 고칠 것 1 | **사람 결정** (rules.json 문구 — 아래) |
| R8 | 측정값 한 줄이 추정 카드 안(AGENTS 3.4 절대 규칙과 부딪침) | reviewer 고칠 것 2 | **사람 결정** (이미 "결정 필요"에 있음 — 승인하면 AGENTS·ui.md에 예외 한 줄 필요) |
| R9 | 예상 밖 등급 문자열을 측정소 카드에 그대로 표시("측정자료확인중", 객체면 "[object Object]") | Codex 고칠 것 2 | **반영 안 함** — UI-1 전부터 같은 동작(`g ?? '—'`). 파서(`api/airkorea.js`)는 한글 등급·null만 냄. 미룬 것에 기록 |
| R10 | W-0 + 높음·보통에서 그림(물음표)과 큰 글씨(닫아 두는 걸 권해요)가 다름 | reviewer 참고 1 | 이미 "결정 필요" |
| R11 | 측정소 한 줄(가장 나쁜 항목)과 W-1 작은 글씨(처음 만난 나쁨 항목)가 다른 항목을 가리킬 수 있음(예: PM10 나쁨 + O₃ 매우나쁨) — 둘 다 W-1 쪽이라 어긋나지는 않음 | reviewer 참고 2 | 기록 — "측정소 한 줄 항목" 결정 때 함께 |
| R12 | 바람 오류 화면(`main.js renderWindError`)에 이전 결과의 `data-advice`·`data-rule`이 남음(지금 CSS는 이 속성으로 꾸미지 않아 화면 같음) | reviewer 참고 4 | 미룬 것 — main.js는 범위 밖, UI-2·3에서 data 속성으로 꾸미기 전에 |
| R13 | body `15px` vs 새 토큰 rem(16px 기준) | reviewer 참고 7 | 미룬 것 — UI-3 |

- 반영 뒤 재확인(바뀐 부분만, reviewer): **막음 0 / 고칠 것 0 / 참고 5** — R1~R4 반영 확인, 회귀 테스트 기대값 PRD·카드와 맞음. 참고:
  - pm10 '좋음' + pm25 '모름'(등급 순서 밖 문자열)이면 core `stationConfirmed`가 참(null만 봄)이라 W-4 가능, 한 줄은 "좋음" — 화면과 판정은 서로 맞고, 어긋남은 core "확인됨" 정의 쪽. 파서가 한글 등급·null만 내서 실제로는 안 나옴 → 미룬 것
  - W-4 + 낮음 아님(깨진 vm)은 short — 정상 경로 결과·시나리오 기대값은 그대로
  - SDK 실패로 `map = null`인 동안 옛 옵저버는 남지만 `map === m` 조건으로 아무 일 안 하고, 다음 지도 생성 때 끊김
  - `scroll-padding-bottom: 4rem` ≥ 바 높이(360px 두 줄 약 3.5rem). [자세히]는 위쪽 정렬이라 영향 없음
  - R7·R8은 커밋 전 사람 결정 필요(재확인에서도 지적)
- 사람 결정 반영 뒤 재확인(바뀐 부분만, reviewer): **막음 0 / 고칠 것 0 / 참고 5** — 기록:
  - `adviceState` W-0: 낮음 check · 보통 short · 높음 close · 등급 없음 short. open은 W-4 + 낮음에서만, W-0 경로에서 open 불가. W-0 + 낮음 + 정온(w0LowCalm)도 check
  - 작업 카드 `tasks/UI-1.md` 표는 아직 "W-0 → check"로만 적혀 있음 — 결정 B는 이 보고서에 남김(카드 표 수정은 사람 몫)
  - 하단 바 문구에 F-10 노출 항목 네 가지(실시간 미확정·배출농도 ≠ 대기농도·건강 판단 아님·대략 위치) 모두 있음 → R7 해소. 금칙어·단정 표현 없음, index.html과 같음
  - AGENTS·ui.md 예외 문장 두 파일 같음 → R8 해소. PRD 9.2 W-1·W-0 와이어프레임과도 부딪히지 않음. 범위 밖 변경은 "한 일"에 사람 지시로 적음
  - scroll-padding: 360px 바 약 95px < 6.5rem(104px), 1440px 56px < 4rem. 421~899px은 4rem(바 두 줄 약 3.5rem 계산 — 화면 확인 안 함)
  - UI1-STATE W-0 보통·높음 기대값은 사람 결정 B에 따른 변경(시나리오 w0 check 그대로)
- 커밋 조건(AGENTS 5-1 ④): 재확인 막음 0. Codex 막음 1·2는 반영, 3은 사람 결정(R6), 4는 측정으로 반박(R5) — 반박을 받아들일지도 사람이 정함

## 결정 필요 (사람이 답할 것)
- 없음 — 아래 7건 모두 사람 결정(12/7)으로 닫음

### 사람 결정 (12/7) 과 반영
- [x] **R7 하단 바 문구(F-10)** → `text.noticeBar.text` = "참고용 정보예요(건강 상태는 판단하지 않아요). 굴뚝 배출농도는 우리 집 공기 농도가 아니고, 사업장 위치는 대략적이에요. 실시간 굴뚝 자료는 확정 전 자료예요." — `config/rules.json`과 `index.html` 바 같이 바꿈(UI1-TEXT 통과). 360px에서 바가 세 줄(약 95px)이 되어 420px 이하 `scroll-padding-bottom: 6.5rem`(PC 1440은 바 56px ≤ 4rem)
- [x] **R6 바 문구 출처** → A(HTML 정적 + 테스트 검사) 그대로
- [x] **측정소 한 줄 항목** → A(6개 중 가장 나쁜 등급) 확정 — `cards.js`·테스트 주석의 "임시"를 "사람 결정 12/7 A"로
- [x] **W-0 그림** → B: W-0은 판정 낮음일 때만 check, 보통·높음은 short·close(큰 글씨 headline과 같은 행동). `adviceState` 고치고 UI1-STATE 기대값 W-0·보통 short, W-0·높음 close로(사람 결정 기대값). 시나리오 w0(낮음)은 check 그대로
- [x] **배지 위치** → 규칙 파일 순서(큰 글씨 바로 아래) 그대로
- [x] **측정값 한 줄이 추정 카드 안(R8)** → 승인. `AGENTS.md` 3.4와 `.claude/rules/ui.md` "화면 구성"에 예외 한 줄: "답 카드의 '근처 측정소 공기' 한 줄은 예외(점선 구분 + 머리말로 측정값임을 밝힘, 사람 결정 12/7 UI-1)"
- [x] **R5 sticky 반박** → 받아들임
- 전후 캡처는 생략(사람 결정)

## 미룬 것 (리뷰 지적, 나중에 할 일)
- core `stationConfirmed`가 등급 순서 밖 문자열도 "확인됨"으로 봄(재확인 참고 1) — core 카드에서. 지금 파서로는 생기지 않음
- R9 측정소 카드의 예상 밖 등급 문자열 그대로 표시 — UI-1 전부터 같은 동작. 파서가 바뀌면 그때
- R12 바람 오류 화면에 남는 `data-advice`·`data-rule` — `main.js renderWindError`에서 지우기(UI-2·3, data 속성으로 꾸미기 전에)
- R13 body 15px ↔ rem 토큰 기준 맞추기 — UI-3
- 지도 표(`#map-list`)는 지도 바로 아래(`.col-map` 안) 그대로 — 카드 "측정소 카드·AI 해설·근거 표·지도 표 순서"대로 맨 아래로 옮기려면 `main.js showJudgeParts`도 고쳐야 해서(바람 오류 때 숨김) 카드 범위 밖. UI-2(지도·상세 패널)에서
- 기존 화면 문구의 px 글자 크기 → rem 토큰 전환은 새로 쓴 스타일만 함. 나머지는 UI-3 글자 크기 조절 때

## 사람이 할 것
- `node scripts/check.mjs --accept-rules`(diff: `text.stationLine`·`text.noticeBar`·`basis.text` 한 줄)
- Live Server 확인, 작업 전·후 캡처, **Lighthouse 접근성 점수 작업 전·후** 기록(에이전트는 측정하지 않음)

## 다음 할 일 (갱신 12/07)
- 사람: `node scripts/check.mjs --accept-rules`(diff: `text.stationLine`·`text.noticeBar`·`basis.text` 한 줄), Live Server 확인, Lighthouse 접근성 전·후 기록, 커밋 `UI-1 색 토큰·한 줄 흐름·답 카드·하단 안내 바`(`AGENTS.md`·`.claude/rules/ui.md`·`tasks/UI-1.md`·보고서·새 테스트 포함)
- (선택) 카드 `tasks/UI-1.md` 3절 표의 W-0 행을 결정 B로 고칠지

### 앞 버전의 다음 할 일(기록)
- 사람: "결정 필요" 답(특히 R7 하단 바 문구 — A면 rules.json `text.noticeBar.text`와 index.html 바를 같이 바꿔야 UI1-TEXT 통과), `--accept-rules`, Live Server·Lighthouse 전후·캡처
- 결정이 코드 변경을 부르면(R7 A·W-0 그림 B·측정소 항목 B/C) 바뀐 부분만 reviewer 재확인 후 커밋: `UI-1 색 토큰·한 줄 흐름·답 카드·하단 안내 바`
- UI-2(지도·상세 패널)에서 지도 표 위치·R12 함께
