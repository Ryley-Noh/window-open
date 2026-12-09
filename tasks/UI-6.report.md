# UI-6 작업 보고 — 지도 먼저 보이는 한 화면 · 쉬운 말 · 칸 맞추기

- **날짜**: 2026-12-08
- **상태**: 구현·검토·화면 확인 반영 끝(막음 0) — 사람 `--accept-rules`·커밋 대기. Claude Code, 12/09

## 사람 결정(계획 승인, 12/8)
- 결정 2 → A: `itemNames`를 쉬운 이름으로 바꿈(기본 해설도 같이)
- 결정 3 → 보고서의 새 키 이름 그대로
- 결정 4 → B: 화면 확인은 사람이 Live Server로
- rules.json 화면 문구 키는 에이전트가 직접 넣음(UI-5 때처럼) → 사람이 diff 확인 후 `--accept-rules`. `ui.map.initialView = { "lat": 35.50, "lng": 129.27, "level": 9 }`
- 순서: 테스트 먼저(실패 확인) → rules.json 문구 키 → 구현 → check → reviewer → Codex 2차
- UI-5 커밋 `0a02c14` 확인 후 시작(앞서 한 번은 pre-commit 검사가 rules.json 승인 대기로 커밋을 막았던 것)

## 한 일
- **테스트 먼저**: `tests/unit/ui6.test.mjs` 26개(FLOW 4 · DIR 2 · GRID 7 · DEMO 4 · FOLD 3 · TEXT 6) — 구현 전 **실패 14 · 건너뜀 12 · 통과 0**. 구현 중 GRID 카드 머리 검사를 "공통 `cardHead()` 하나"로 바꿈(같은 뜻, 구현 방식에 맞춤)
- `config/rules.json`(문구 키만, 26곳 — 아래 "rules.json 바뀐 것") — **사람 `--accept-rules` 필요**
- `index.html`: `#start` 지움, `#result` 늘 보임. 흰 머리 띠(로고 32px 보라 칸 · 입력칸 "우리 집 도로명 주소 (예: 삼산로 274)" · [찾기] · 가−/가+ · 어떻게 판단하나요?), `#addr-out`은 검색 칸 아래 떠 있는 상자. `#demo-row`(?demo일 때만, 실제 예시 3 + 시나리오 6 쉬운 이름, W-번호는 title), `#addr-fallback`(주소 검색 불가 때만, 실제 예시 3). 결과: 배지 → 경보 → 답 카드(`#advice-body` 7칸 + `#summary` 5칸) → 지도 카드(8칸, 머리 "우리 집 주변 지도" + [지도 더 보기], `#map-hint`) | 오른쪽 열(측정소 + `#top-card`) → 펼치기 버튼 3개 → `#fold-area`(fold-why · fold-explain · fold-calc, 처음 숨김). Pretendard CDN(판 v1.3.9 고정), 면책 전문의 "'시나리오 보기'" → "발표용 가상 예시"
- `css/style.css`: 2-1 토큰(B안), 12칸 격자 하나(간격 18px, 최대 1240px), 카드 모양 하나(흰 · 18px · 그림자 · 20px), `.card-head` 하나, 답 카드 안 12칸(7 | 5), 지도 카드 세로 flex(`min-height: 430px`) + 오른쪽 열 `auto 1fr`(아래 끝선 맞춤), 요약 칸(32px 아이콘 칸 · 18px 값), 측정소 46px 원 + 24px 칩, 펼치기 버튼(4·4·4칸), 떠 있는 주소 상자, 흰 하단 띠, < 900px 한 열(답 → 측정소 → 지도 → 사업장 → 버튼, `order` + `display: contents`), < 600px 버튼 세로, 페이드 0.18s(`prefers-reduced-motion`이면 없음). 안 쓰게 된 시작 카드·아래 3칸·`<details>` 펼치기 CSS 지움
- `js/ui/cards.js`: `windDirName`(22.5° 칸, 화면 표시용) · `isDemoMode` · `nextFold`·`openFold`·`currentFold` · `worstStationItem`(stationLineParts에서 뽑아냄, 결과 같음) · `precisionKind`(precisionLabel에서 뽑아냄, 결과 같음) · `cardHead` · `renderAdviceEmpty` · `renderSummary` · `renderStationEmpty`. 답 카드는 `#advice-body`에 그림(위 띠 "주변 10km · ○시 기준" = `ui.head.radiusTime`, 큰 글씨 `tabindex=-1`). 측정소 카드 머리 = `cardHead` + "○시 측정" 칩. `markFacilityRows` reveal → 숨긴 펼침이면 `openFold`, `isFolded`에 `.fold-panel[hidden]` 추가
- `js/ui/panel.js`: `summaryTiles`(바람 · 동네 공기 · 공기 머무름 — vm 값만), `emptyView(text, loading)`, `renderTopCard`(예전 `renderBottomCards`의 상위 3곳 부분, 같은 `fac-link` 버튼), `panelPlace`(패널만 "위치는 대략 r km 안쪽이에요"), `windCardData`는 16방위, `stagCardData` 작은 글씨 = "{hour}시 예보"
- `js/ui/map.js`: `renderPlainMap`(처음 지도 = initialView + 사업장 중립색 옅은 테두리 + 안내 / 바람 오류 = 우리 집만), `ensureMap`(지도 객체 하나 — 처음 지도와 결과가 같은 객체, 결과는 기존 `setBounds`로 이동), `clearDrawn`, 바람 알약 16방위, 부채꼴 보라 `#7c3aed` 0.15(인접 0.07)
- `js/main.js`: `showResult`·`scrollTo` 지움. `showStart`(처음 상태·울산 밖) · `renderWaiting(text, loading)`(불러오는 중 `aria-busy`) · `renderStartMap` · `fresh`(페이드) · 펼치기 버튼 클릭(`nextFold`) · `?demo` 줄 · 주소 검색 불가 줄 · 떠 있는 주소 상자(Esc·바깥 누르기로 닫힘, 후보 `ul > li > button`) · 후보를 고르면 상자 닫고 답 카드 큰 글씨로 포커스 · 바람 오류 = 요약 "바람" 칸 오류 + 지도는 우리 집만(UI-5 R3) · 처음 상태에서 브이월드 구역이 오면 처음 지도 다시 그림
- 기존 테스트 기대값(이 카드에서 바꾼 문구·배치만): `ui1`(항목 이름 2곳), `ui3`(SAME 3 · 배지 · 이유 · 대기정체 줄 · 저장 자료 배지 · 펼치기 버튼 글자 · WHY 문장), `ui5`(바람 16방위 · 예보 시각 · 배치 · 머리 띠 · 범례 꼬리 · 키 목록), `stagnation`(STAG-LINE 1~3 문구), `formula`(항목 이름 4곳), `explain`(EXPL-6b 항목 이름 1곳)

## rules.json 바뀐 것 (사람 diff 확인용)
- 바뀜: `높음.reason`·`보통.reason`·`reasons.noFacility`·`calmNote`·`itemNames.*`(6)·`badges.measured`·`badges.stationOk`·`footer`·`mapDetailToggle`·`panel.colStd`·`colValue`·`colPct`·`multiStack`·`stagnation.line`·`stagnation.unknown`·`addressUnavailable`·`ui.fold.calc`·`ui.why.nearTitle`·`ui.head.criteria`·`ui.tiles.chip`·`ui.bottom.windSpeed`·`windFrom`(`{vec}` → `{dir}`)·`ui.map.legendWind`(꼬리만)·`windBox`(`{dir}`)·`legendSectorShort`·`ui.main.snapshotBadge`·`liveBadge`·`noKey`·`demoBadge`
- 새로: `panel.approx` · `stagnation.hour` · `ui.fold.explain` · `ui.head.radiusTime` · `ui.summary.{wind, air, stay, waiting, airUnknown, stayHint}` · `ui.empty.{headline, reason, loading}` · `ui.demo.{label, fallbackLabel, scenarios.*}` · `ui.map.{title, startHint, initialView}`
- 지움: `ui.head.radius`(→ radiusTime), `ui.bottom.windTitle`·`stagTitle`(→ `ui.summary`)
- 남김(코드에서 안 씀): `ui.cards.topTime`(UI5-TEXT가 검사) — UI-5의 `stationTitle`·`stationFailed`처럼 키 정리는 사람

## 테스트
- 구현 뒤 `node --test tests/unit`: **583 통과 · 실패 0 · todo 5** (ui6 26개 모두 통과)
- `node scripts/check.mjs`(12/8): 실패 1 — rules.json 승인 대기(사람 `--accept-rules`). 나머지 통과(경고는 예전과 같음)

## 확인한 것 · 알릴 것
- **itemNames(결정 2 A)의 영향**: ① W-1 이유 "근처 ○○ 측정소의 초미세먼지 등급이 '나쁨'으로…" ② 3단계 계산식 "측정소 아황산가스 나쁨 1"도 쉬운 이름이 됨(같은 키) ③ AI 실패 때 기본 해설(`data/explain_templates.json`)이 "초미세먼지이(가)"가 됐던 것은 12/9 템플릿을 "{item} 등급이 '{level}'으로"로 고침(아래 "검토 반영"). AI 입력·프롬프트·core 코드는 안 바뀜
- `precisionLabel`(근거 표·AI 입력)은 그대로 "대략 ±1km" — 쉬운 표기는 사업장 패널에만
- 지도 이동: 처음 지도와 결과가 **같은 지도 객체**(`ensureMap`). 결과는 카드 1.2의 `setLevel(8)` 대신 예전처럼 `setBounds`(반경 10km가 다 보이게) — 보이는 확대 수준은 거의 같음
- 처음 지도의 사업장 원은 이름표·누르기 없음 → 지도 표(`#map-list`)도 처음 상태에서는 비움(표로 줄 정보가 없음)

## 결정 필요 (사람이 답할 것)
- [ ] **1. 규칙 파일 승인** — `git diff config/rules.json` 확인 후 `node scripts/check.mjs --accept-rules`(에이전트 실행 금지)
- [ ] **2. 화면 확인(결정 4 B — 사람 Live Server)** — 카드 "화면 확인" 표: 1280×800·1440×900·360×800, 글자 100%·130%, 처음 상태 · 덕신리 · `?demo` 시나리오 6종 · 울산 밖 주소. 끝선 맞춤은 콘솔에서 `document.querySelector('.map-card').getBoundingClientRect().bottom - document.querySelector('.col-side').getBoundingClientRect().bottom`(≤ 1px)
- [ ] **3. `.claude/rules/ui.md` 문장 고치기 제안(D2·D4)** — 에이전트는 제안만:
  - "금칙어 … 영향권(범례 "영향권·농도 예측 아님"만 허용)" → "영향권" 예외 문구를 지움(범례는 이제 "퍼지는 범위 예측 아님")
  - "부채꼴 범례 이름은 **"지금 바람이 불어오는 쪽"**, 옆에 "영향권·농도 예측 아님"을 표시한다" → "부채꼴 범례 이름은 **"바람이 불어오는 쪽"**, 옆에 "퍼지는 범위 예측 아님"을 표시한다(UI-6 D2)"
  - "답 카드의 '근처 측정소 공기' 한 줄은 예외(…UI-1)" → "답 카드 오른쪽 요약 '동네 공기' 칸은 예외(흰 칸으로 나누고 머리말로 측정값임을 밝힘, UI-6 D4)"
  - "배지는 항상 표시한다: … "측정소 확인" … "측정소 공기·경보 때문이에요"" → 배지 이름을 rules.json 새 문구로("동네 공기도 확인했어요" · "동네 공기 측정값 때문이에요")
  - `scripts/check.mjs` ALLOWED_PHRASES의 "영향권·농도 예측 아님"은 이제 쓰는 곳이 없음 — 지울지 사람(검사 파일이라 에이전트가 안 고침)

## PRD 반영 목록 (기획 담당이 PRD에 옮길 것)
- 9.2 S1 시작 화면 없어짐 → S3 한 화면(B안 배치: 답 카드 12 = 7 | 5 요약 3칸, 지도 8 | 측정소·사업장 4, 펼치기 버튼 3개), 처음 상태(1.1)·불러오는 중
- 8.4 이유 문구(높음·보통 reason, noFacility, calmNote), footer "({time} 기준 · 참고용)", 배지 2개, itemNames 쉬운 이름
- 9.4 범례 "바람이 불어오는 쪽 (퍼지는 범위 예측 아님)", 부채꼴 색 보라 #7c3aed 0.15, 바람 방향 16방위 이름(각도는 3단계에만), 색 토큰(2-1)
- 9.5 대기정체 → "공기 머무름"
- F-01 주소 후보 떠 있는 상자, `?demo` 발표용 줄, 주소 검색 불가 때 예시 3곳
- AGENTS 3.4 예외 문장(사람 12/8 반영 끝)

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer(12/8, 파일·diff만): **막음 0 · 고칠 것 3 · 참고 9**. 테스트 583 통과, check는 rules.json 승인 대기만 실패. core·tools·data·rules.lock 변경 없음, rules.json은 문구 키와 initialView만, 기존 테스트 기대값은 문구·배치만 바뀜
- **막음**: 없음(reviewer·Codex 모두)
- **고칠 것** (반영 여부는 사람이 정함)
  - R1 `rules.json` 높음·보통 `reason`이 단정 표현("…우리 집 쪽으로 불고 있어요"). 집이 구역 안이면 풍향과 무관하게 높음(PRD 8.3 (10))이라 반대 바람에서도 이 문구가 나오고, "우리 집이 이 구역 안에 있어요"와 어긋남. 인접 구간 + 가산으로 보통·높음일 때도 같은 문제(AGENTS 3.4 단정 금지 · 카드 "뜻은 그대로"). **이 문구는 카드 3절 표(UI-6.md:126-127)를 그대로 옮긴 것** → 사람이 정할 것: 예) "지금 바람으로 보면 주변 사업장 쪽에서 우리 집 쪽으로 불어올 수 있어요" / 그대로 둠
  - R2 `ui.map.legendSectorShort`에서 "지금"이 빠짐 — AGENTS 3.4·PRD 9.4는 이름이 "지금 바람이 불어오는 쪽". **카드 표(UI-6.md:147)는 "바람이 불어오는 쪽 (퍼지는 범위 예측 아님)"** → 카드와 AGENTS가 다름. 사람이 정할 것: "지금 바람이 불어오는 쪽 (퍼지는 범위 예측 아님)"으로 되돌림(ui5 테스트 검사도 되돌림) / 카드대로 둠(AGENTS·PRD 고침)
  - R3 `js/main.js` showPlace에서 rules·snapshot 읽기 실패 분기 — aria-busy만 풀리고 칸은 "불러오는 중이에요…"로 남음(PRD 13장). 고칠 방법: 실패 분기에서 처음 상태(`showStart`)나 실패 문구로 되돌림
- **참고**
  - R4 울산 밖 주소에서 앞 결과 지우기가 `loadRules()` 성공에 달려 있음(rules 캐시라 일어날 일은 드묾)
  - R5 `refreshForSites` 처음 상태 분기가 requestSeq를 안 봄 → 첫 로드 중 주소를 고르면 처음 지도가 잠깐 끼어들 수 있음(마지막엔 renderMap이 덮어서 무해). 고친다면 seq를 잡아 둠
  - R6 지도 대체 문구·`#map` aria-label이 "표에 있어요"라고 하지만, 처음 상태·바람 오류 때는 펼치기 버튼이 숨겨지고 표도 비어 있음
  - R7 "바람이 바뀌면 판정도 바뀌어요"·`stayHint`가 요약 칸 `title`에만 있어 터치·키보드 사용자는 볼 수 없음(카드 1.1·3.3은 "'왜 그런가요?'에도")
  - R8 "지도 더 보기" 범례에 "250°"·"m/s"·"±29.7°"가 남음(카드 "각도 숫자는 3단계에만") — 상세 보기라 남겨 둔 것이라면 그대로
  - R9 `map.js` `ADJ_OPACITY = 0.07`은 카드 2-1에 없는 새 숫자(화면 표시용, AGENTS 7)
  - R10 `renderPlainMap`이 "지도 더 보기" 켜짐 상태(`.is-detail`, aria-pressed)를 초기화하지 않음 → 켠 채로 울산 밖 주소나 바람 오류가 나면 다음 결과가 자세히 보기로 시작함
  - R11 rules.json을 에이전트가 넣음 — 사람 승인(12/8)에 따른 것. `--accept-rules` 전에 사람이 diff 확인
  - R12 itemNames가 계산식·기본 해설까지 바꿈(결정 2 A, 위 "확인한 것"에 적음)
- 확인하지 못한 것: 실제 화면(끝선, 360px, 대비 실측), 카카오 SDK 위에서 지도 객체 재사용, Esc는 포커스가 검색 칸 안에 있을 때만 닫힘
- 2차 Codex(읽기 전용, 12/8 — UI-5 커밋 `0a02c14`도 함께 봄): **막음 0 · 고칠 것 0**
  - 참고: requestSeq/lastPlace 경쟁에서 이전 응답이 최신 결과를 덮지 않음, 실패 경로에서 aria-busy 풀림, W-4 외 "창문 열어도 좋아요" 없음, 지도 객체·ResizeObserver 재사용 문제 못 찾음, 주소 후보는 textContent라 XSS 경로 없음, rules.json에 판정 숫자 변경 없음, 테스트 583 통과 · check는 rules.json 승인 대기 1건만 실패. 실제 화면은 안 봄(사람 Live Server)

## 검토 반영 (사람 결정 12/9)
- 결정: R1·R2·R3 반영, 참고 R5·R6·R7·R10 반영(R7은 "왜 그런가요?" 안에도), 기본 해설 W-1 틀 고침(카드 범위에 `data/explain_templates.json` 추가 허락), R4·R8·R9 그대로, 결정 3 ui.md 제안 4개 반영 + check.mjs ALLOWED_PHRASES 옛 문구 삭제 허락
- 테스트 먼저: ui3·ui6 문구 기대값, ui5 범례, explain EXPL-6b, ui6 새 검사 4개(UI6-R1·R2 / R7 whyNotes / R3·R5·R10 / R6) — 구현 전 실패 6 · 건너뜀 1 확인
- `config/rules.json`: 높음 reason "지금 바람으로 보면 주변 사업장 쪽에서 우리 집 쪽으로 불어올 수 있어요", 보통 reason "지금 바람으로 보면 일부 사업장 쪽 바람이 우리 집 가까이로 올 수 있어요", `ui.map.legendSectorShort` "지금 바람이 불어오는 쪽 (퍼지는 범위 예측 아님)", 새 `ui.map.fallbackPlain`·`ariaStart`·`ariaHome`·`ariaResult`(R6) — **사람 `--accept-rules` 다시 필요**
- `data/explain_templates.json` `summary.w1`: "{item}이(가) '{level}'으로" → "{item} 등급이 '{level}'으로"
- R3 `js/main.js` showPlace 읽기 실패 → `showStart`(규칙 문구가 있을 때. 규칙도 못 읽으면 상태 줄 안내만)
- R5 `startSeq`(처음 상태를 그린 요청 번호) — refreshForSites 처음 지도 분기는 `startSeq === requestSeq`일 때만, 그리기 직전 다시 확인
- R6 `js/ui/map.js` 판정 없는 지도는 aria-label `ariaStart`/`ariaHome`, SDK 실패 문구 `fallbackPlain`(표 안내 없음). 결과 지도는 `ariaResult`. `index.html` 처음 aria-label = ariaStart
- R7 `js/ui/panel.js` `whyNotes(vm, text)` — 바람 꼬리(바람 자료 있을 때) + 공기 머무름 설명(값 있을 때)을 "왜 그런가요?" 추정 목록 바로 아래 `p.advice-note`로(측정값 칸과 안 섞음). `whyItems`는 그대로
- R10 `renderPlainMap`이 `detail = false` + `.map-wrap.is-detail` 지움, `showJudgeParts(false)`가 "지도 더 보기" aria-pressed false
- `.claude/rules/ui.md` 4곳(금칙어 예외 없음 · 배지 새 문구 · 범례 꼬리 · D4 예외), `scripts/check.mjs` ALLOWED_PHRASES에서 '영향권·농도 예측 아님' 지움, ui1·ui3·ui5 테스트 안 ALLOWED도 빈 목록
- 결과: `node --test tests/unit` **587 통과 · 실패 0 · todo 5**, check는 rules.json 승인 대기 1건만 실패
- 재확인(reviewer, 바뀐 부분만, 12/9): **막음 0 · 고칠 것 0 · 참고 6**. 경쟁 조건 5가지(첫 로드 중 선택·처음 지도 중 다른 요청·울산 밖·시나리오·실패 뒤 재시도)에서 처음 상태가 결과를 덮는 경로 없음. R7은 측정값 칸과 섞이지 않음. rules.json 이번 반영분은 문구만
  - P1 R1 문구는 "…수 있어요"로 단정은 풀렸지만, 구역 안(풍향 무관 높음)·가산만으로 보통·높음일 때도 같은 문장 — `reasonKey`에 구역 안 경로가 따로 없음(core, 판정 코드 → 바꾸지 않음). 남은 차이로 기록
  - P2 R3 실패 분기: 주소 선택(`focus`) 때 포커스를 준 큰 글씨가 `showStart`로 바뀌어 포커스가 body로 빠짐, 예시 버튼 aria-pressed가 남음 → 고친다면 `pressed(null)` + focus면 다시 `focusHeadline()` (몇 줄)
  - P3 `#map`이 `role="img"`라 SDK 실패 때 안의 대체 문구는 읽히지 않고 aria-label만 읽힘. 결과 지도 `fallback`("아래 표에서")과 `ariaResult`("계산 과정 보기의 표")의 표현도 다름 → 고친다면 대체 문구를 넣을 때 aria-label도 그 문구로, `fallback`을 "계산 과정 보기의 표에서…"로(rules.json)
  - P4 `ariaStart`·`ariaResult`에 "지금"이 없음(범례 이름 아님, 참고)
  - P5 `check.mjs` ALLOWED_PHRASES에 '영향권이 아니'·'영향권 아님'이 남아 ui.md "예외 없음"과 다름. `check.mjs:71` 주석, `ui5.test.mjs:5` 머리 주석도 옛 문구 — 지울지 사람
  - P6 UI6-R3·R5·R10·R6 테스트는 소스 글자 검사(정규식)라 실제 경쟁 동작은 보장 못 함(DOM 없는 node --test 한계)

## 재확인 참고 반영 (사람 결정 12/9)
- 결정: P2·P3·P5 반영(P3 fallback "계산 과정 보기의 표에서…"), P1은 미룬 것, P4·P6 그대로
- 테스트 먼저: ui6 UI6-P2·P3·P5 — 구현 전 실패 3 확인
- P2 `js/main.js` 읽기 실패 분기: `showStart` 뒤 `pressed(null)`, 주소 선택(focus)이면 `focusHeadline()`
- P3 `js/ui/map.js` ensureMap SDK 실패 때 `#map` aria-label = 대체 문구. `config/rules.json` `ui.map.fallback` "지도를 불러오지 못했어요. 계산 과정 보기의 표에서 같은 정보를 볼 수 있어요." — **사람 `--accept-rules` 필요**. UI3-SAME 기대값도 같은 문구로(주석 "UI-6 P3")
- P5 `scripts/check.mjs` `ALLOWED_PHRASES = []`(설명 주석도 고침), `ui5.test.mjs` 머리 주석 옛 문구 고침
- 결과: `node --test tests/unit` **590 통과 · 실패 0 · todo 5**, check는 rules.json 승인 대기 1건만 실패
- 재확인(reviewer, 바뀐 부분만, 12/9): **막음 0 · 고칠 것 0 · 참고 2**. P2 포커스는 새로 그린 큰 글씨로 가고 눌림 풀림(실패 분기 안에 await 없음), P3 SDK 실패 → 성공 때 aria-label이 호출 쪽 이름으로 돌아옴, P5 검사 대상에 '영향권' 없음(금칙어 목록 줄은 check-ignore)
  - 참고: 규칙·자료를 둘 다 못 읽으면 그릴 문구가 없어 포커스를 돌려줄 곳이 없음(P2 전부터, 그대로) · UI6-P2·P3도 소스 글자 검사(P6과 같은 한계)

## 화면 확인 (사람 Live Server, 12/9)
- 1280·글자 130%: 끝선 0px, 세로선 일치, 요약 3칸 높이 같음, 가로 스크롤 없음, 지도 버튼 24px 미만 0 → 통과
- 버그: < 900px에서 `#station-card`·`#top-card`가 32px 폭 — `.col-side`가 `display: contents`라 자식이 격자 직접 칸이 되는데 `.result > *`(전체 폭)는 손자에 닿지 않음
- 고침: `css/style.css` < 900px 블록에 `.col-side > * { grid-column: 1 / -1; }`(사람이 브라우저에서 넣어 보고 336px 확인한 규칙 그대로)
- 테스트 먼저: `ui6` UI6-S — < 900px 블록에서 `display: contents`로 푼 상자마다 `> * { grid-column: 1 / -1 }`가 있는지(구현 전 실패 확인)
- 재확인(reviewer, 바뀐 부분만, 12/9): **막음 0 · 고칠 것 0 · 참고 3**. 규칙은 < 900px 블록 안, ≥ 900px·order 배치와 충돌 없음, `display: contents`는 `.col-side` 하나뿐. UI6-S는 규칙을 지우거나 옮기면 실패함(변이 확인, 거짓 통과 없음)
  - 참고: ① 뜻이 같은 CSS(앞 주석, `.col-side>*` 공백 없음)도 실패할 수 있음(선택자 글자 비교) ② 같은 블록에 더 구체적인 규칙이 덮어써도 못 잡음(소스 글자 검사 한계, P6과 같음) ③ 이 보고서 36줄 옛 문장 → 고침

## 미룬 것
- P1 높음·보통 작은 글씨가 구역 안(풍향 무관 높음)·가산만으로 오른 경우에도 "지금 바람으로 보면 … 불어올 수 있어요" — 구역 안 전용 `reasonKey`는 core 카드로 나중에(사람 12/9)
- (UI-5에서 넘어옴) B6 이름표 겹침, R5 ui.md 문장(위 결정 3에 묶음), R6 칩 날짜
- 안 쓰는 키 정리(`ui.cards.topTime`·`stationTitle`·`stationTitleBare`·`stationFailed`) — 사람(rules.json)

## 다음 할 일
- reviewer·Codex 결과를 "막음 / 고칠 것 / 참고"로 정리 → 사람이 반영 여부 결정 → 반영 뒤 바뀐 부분만 reviewer 재확인
- 사람: `--accept-rules`, Live Server 화면 확인·캡처(`docs/screens/ui-개선/07 처음 화면 - UI-6.png`, `08 결과 첫 화면 - UI-6.png`), Lighthouse 접근성, 커밋 `UI-6 지도 먼저 보이는 한 화면·쉬운 말·칸 맞추기`
