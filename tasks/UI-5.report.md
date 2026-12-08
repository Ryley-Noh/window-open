# UI-5 작업 보고 — 대시보드형 화면 개편(UI-4 합침)

- **날짜**: 2026-12-07
- **상태**: 완료(커밋 대기) — 사람 결정(12/8) R2·R4·R8 반영, ui-before 사본 삭제, 단위 557 통과. 커밋 전 사람 `--accept-rules` 필요. 화면 확인·Codex 2차·캡처는 하지 않고 커밋(사람 결정 12/8 — 아래 "미룬 것"). Claude Code, 12/08

## 사람 결정(계획 승인, 12/7)
- 결과가 나오면 시작 카드 숨김 + 머리 띠 로고 = 처음으로
- 머리 띠 [판정 기준] = `validation.html` 링크
- check.mjs를 실패시키던 git 무시 폴더 `tools/data/ui-before/`(UI-3 '전' 캡처용 옛 코드 복사본)는 저장소 밖으로 옮김
- 7절 여유 항목은 B1~B5, B6(이름표 겹침 밀기)은 미룸

## 계획에서 에이전트가 정한 기본값(바꾸려면 사람)
- 시각 칩은 "판정 계산 자세히" 안으로, 단 **경고 칩**(저장 자료로 대체·자료 없음)과 자료 종류 배지는 첫 화면 `#source-badge`에 남김
- 브이월드 출처(`siteAttribution`)는 범례 항목이 아니라 범례 아래 작은 줄로 늘 보임(약관 표시)
- 대기정체 값이 없는 시나리오도 대기정체 카드에 "대기정체지수 확인 불가"(3칸이 비지 않게)
- 바람 오류 화면: 바람 카드 = 오류 문구, 상위 3곳 카드 숨김, 측정소 타일·대기정체 카드 그대로("왜 그런가요?" 자동 열기는 필요 없어짐)

## 한 일
- **테스트 먼저**: `tests/unit/ui5.test.mjs`(UI5-TILES 6 · CARDS 6 · PLACE 9 · TEXT 2 · TARGET 1 · B2·B4 2) — 구현 전 실패 9 · 건너뜀 16 · 통과 1(B4 kind는 이미 있는 동작)
- `index.html`: 어두운 머리 띠(창문 SVG + 이름 = 처음 화면 링크 · 주소 입력·검색 · "반경 10km" · 가−/가+ · [판정 기준] → validation.html), 머리 띠 아래 `#addr-out`(주소 안내 줄·후보). 시작 본문은 가운데 카드 하나(예시·시나리오·검증 링크, 입력칸 없음). 결과: `#source-badge` → 경보 배너 → `.dash`(DOM 순서 답 카드 → 측정소 타일 → 지도) → 아래 3칸(`#wind-card`·`#top-card`·`#stag-card`) → ▸ 왜 그런가요? → AI 해설 → ▸ 판정 계산 자세히(`#source-times` 시각 칩 · 근거 표 · 지도 표 · 검증 링크). 지도 위 `#map-wind`, 범례 아래 `#map-attrib`
- `css/style.css`: 1절 토큰 7종(+ `--foot-ink`·`--foot-link`·`--result-max`), body 세로 flex + `min-height: 100dvh`·`main { flex: 1 0 auto }`(하단 띠가 늘 맨 아래), 카드 그림자·14px 모서리, 900px 이상 `grid-template-areas: "map side"`(지도 왼쪽, 오른쪽 열 340~400px), 아래 3칸 → 좁으면 1칸, 지도 470px, 6타일 `repeat(3, minmax(0,1fr))`, 하단 띠 `--foot-bg`, 머리 띠 버튼·입력·summary·예시 버튼 44px, `.map-hit` 24×24px(투명 버튼 + 안쪽 `.map-fac-chip`이 보이는 모양 — 보이는 크기 그대로)
- `js/ui/cards.js`: `stationTiles(station, text)`(6항목 · 등급 키 · 모르는 값 "자료 없음" · 응답 없음 → 타일 없이 `badges.noStation` · 확인됨 아님 → 타일 + 문구), `siteFailedText(sites, text)`(main.js에서 옮김), 답 카드 위 띠(⌂ 위치 · "○시 기준"), 창문 그림 104×83, **답 카드의 측정소 한 줄·대기정체 줄 지움**, 측정소 카드 → 6타일 카드(머리 "근처 측정소 공기" + 측정소 이름·거리 + "측정값 · ○시" 칩, 34px 칩, 등급 범례, 측정 시각·출처, 측정망 안내)
- `js/ui/panel.js`: `windCardData`·`topCardData`·`stagCardData` + `renderBottomCards`(상위 3곳 이름 = 같은 `fac-link` 버튼), `renderWhy`는 쉬운 이유 + 구역 안내 한 줄만(상위 3곳·등급 범례는 아래 카드·타일로), 측정값 목록 `aria-label`(B4)
- `js/ui/map.js`: `legendItems(vm, text, detail)`(기본 3개, 자세히 = 예전 범례 + 구역 조회 중 안내 + 배출 수준 5종, 구역 실패 문장 없음), `windBoxText`·`renderWindBox`(범례와 같은 값, 화살표 VEC+180°, 정온 `mapInfo.calm`), 출처는 `#map-attrib` 작은 줄, 이름표 버튼 `map-hit` + 안쪽 칩, `planLabels(facilities, focusedId, text)` "외 {n}곳" → `text.ui.map.labelMore`(B2)
- `js/main.js`: 배지를 첫 화면(자료 종류 + 경고)과 `#source-times`(시각 칩)로 나눔, 결과가 나오면 시작 카드 숨김(`showResult`) + 맨 위로 스크롤, 구역 실패 문장은 근거 표 **아래**(`siteFailedText`), 아래 3칸 그리기, 바람 오류 화면은 6타일·아래 카드로(“왜 그런가요?” 자동 열기 지움), `appendStationPlace` 지움(타일 카드 안으로), 주소 안내 줄은 `#addr-out`, B3(패널을 못 연 사업장 → `focusLabel(cur)`)
- `config/rules.json`(문구 키만): `text.ui.head`·`tiles`·`bottom`, `ui.map.windBox`·`legendSectorShort`·`legendHomeShort`·`legendFacilityShort`·`labelMore`, `ui.why.measuredAria`, `ui.cards.topTime` — **사람 `--accept-rules` 필요**
- `validation.html`·`js/ui/validation.js`(B5): 같은 어두운 머리 띠 + 가−/가+(메인과 같은 배율 값)
- 기존 테스트 기대값: `ui3.test.mjs` 측정소 카드 위치(펼치기 안 → 첫 화면), `group.test.mjs` planLabels에 text 넘김(기대 문장 그대로). `ui1.test.mjs`는 이번에 고치지 않음 — 작업 시작 때 이미 있던 커밋 안 된 변경(UI-3 D2 B 기대값)
- B1 확인만: `renderWindError`는 이미 `data-advice`·`data-rule`을 지움. B3의 `markFacilityRows` scroll 분기는 UI-3에서 이미 지워짐(`createFacilityLink`가 넘기는 `scroll:false`는 link.test가 보므로 그대로)
- `tools/data/ui-before/`(git 무시) → 저장소 밖 `ax-webprogramming/ui-before/`로 복사(같음 확인) 뒤 저장소 안 사본 삭제(12/8)
- **리뷰 반영(사람 결정 12/8 — R2·R4·R8)**
  - R2 `main.js` `showJudgeParts`: 바람 오류 화면에서 "▸ 왜 그런가요?" 펼치기째 숨김(측정소 카드는 첫 화면 6타일), 주석 고침
  - R4 `cards.js` `renderStationCard`: 측정소 응답이 없으면 배지(`badges.noStation`) 하나만 — 같은 뜻의 `stationFailed` 문장 줄 지움
  - R8 `panel.js` whyItems 주석(답 카드 한 줄·확인 불가 줄을 지운 뒤의 설명). 안 쓰게 된 `ui.cards.stationTitle`·`stationTitleBare` 키는 UI3-SAME 테스트가 검사하므로 rules.json에 그대로 둠
- `AGENTS.md`(사람이 고침, 12/8 UI-6 D2·D4 결정 반영)도 이 커밋에 함께 넣음 — 범례 꼬리 "퍼지는 범위 예측 아님", 답 카드 '동네 공기' 예외. **UI-5 코드는 아직 "영향권·농도 예측 아님"(`ui.map.legendSectorShort`·`legendWind`)을 씀 — UI-6에서 바꿀 것**

## 테스트
- `tests/unit/ui5.test.mjs` 먼저 씀: 구현 전 실패 9 · 건너뜀 16 · 통과 1(B4 kind는 이미 있는 동작)
- 구현 뒤 `node --test tests/unit`: 557 통과 · 실패 0 · todo 5 (R2·R4·R8 반영 뒤에도 같음)
- `node scripts/check.mjs`(12/8): 실패 1 — rules.json 승인 대기(사람 `--accept-rules`). ui-before 사본 삭제로 "φ 단일 출처" 통과

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer: **막음 0 / 고칠 것 2 / 참고 8** (단위 557 통과, check 실패 2는 알려진 것 — rules 승인·ui-before 사본)
- 2차 Codex(읽기 전용): **하지 않음** — 사람이 R2·R4·R8 반영 뒤 바로 커밋하기로 정함(12/8). 다음 카드(UI-6) 커밋 전에 UI-5 변경도 함께 보게 할 것
- 반영 뒤 재확인(reviewer, 바뀐 부분만, 12/8): **막음 0 / 고칠 것 0 / 참고 2** (단위 557 통과)
  - R2: 바람 오류 때 `#fold-why`째 숨김, `renderAll`의 `showJudgeParts(true)`로 다시 보임, 연결·포커스 복원 영향 없음, 측정값(6타일·경보·대기정체)은 그대로 보임
  - R4: 응답 없음 → 제목·장소·배지 하나, `u`는 아직 쓰임 / R8: 주석이 동작과 맞음
  - 참고 1 `ui.cards.stationFailed` 키도 이제 코드에서 안 씀(ui3 테스트만) — 키 정리는 사람(rules.json) → 미룬 것
  - 참고 2 `cards.js` 항목 순서 주석의 "답 카드 한 줄", `ui5.test.mjs` 실패 메시지 말이 거꾸로 — 둘 다 고침(주석·메시지만)

| # | 지적 | 출처 | 구현자 의견(반영은 사람) |
|---|---|---|---|
| **R1** | 예시·시나리오 버튼으로 결과를 열면 `#start`가 숨어 누른 버튼이 사라지고 포커스가 body로 떨어짐(`main.js` showResult·scrollTo) | reviewer 고칠 것 1 | 맞음(이번에 생긴 것). **추천**: 결과를 그린 뒤 답 카드 큰 글씨(h2 `tabindex=-1`)로 `focus({preventScroll})` — 주소 후보로 열 때는 후보 버튼이 남으므로 그대로 |
| **R2** | 바람 오류 화면에서 `#why-body`만 숨겨 "▸ 왜 그런가요?"가 빈 펼치기로 남음 + `showJudgeParts` 옛 주석 | reviewer 고칠 것 2 | 맞음. **추천**: 바람 오류 때 `#fold-why` 전체 숨김, 주석 고침 |
| R3 | PC 바람 오류 화면: 지도를 숨겨도 `"map side"` 영역이 남아 왼쪽이 비고, 상위 3곳 카드를 숨기면 3칸 중 한 칸이 빔 | reviewer 참고 1 | 화면 확인 때 보고 고칠 것 제안: 바람 오류 때 `.dash`·`.mini-cards`에 한 열 class |
| R4 | 측정소 응답 없음 → 경고 배지 + `stationFailed` 문장이 같은 뜻 두 번 | reviewer 참고 2 | 카드 3.3은 배지 문구 하나. **추천**: `stationFailed` 줄 빼기 |
| R5 | `siteLoading`은 "지도 자세히"에서만, 출처는 범례 아래 작은 줄 — `.claude/rules/ui.md` 문장("범례에")과 다름 | reviewer 참고 3 | 카드 3.1·에이전트 기본값대로. ui.md·PRD를 맞출지 사람 |
| R6 | "측정값 · ○시" 칩에 날짜 없음(저장 자료가 오늘처럼 읽힘) | reviewer 참고 4 | 아래 줄에 날짜·"저장 자료"가 있음. 원하면 칩도 `dayHourLabel` |
| R7 | 답 카드 위 띠 "○시 기준"과 footer 시각이 두 번 | reviewer 참고 5 | 카드 3.2대로(기록만) |
| R8 | 옛 주석(panel.js whyLines "답 카드 한 줄과 같은 값")·안 쓰는 키 `ui.cards.stationTitle`·`stationTitleBare` | reviewer 참고 6 | 주석은 고침 제안. 키 지우기는 rules.json(사람) |
| R9 | 24px 누르기 영역이 지도에서 이웃과 겹치는지·이름표 기준점이 밀리는지 화면 미확인 | reviewer 참고 7 | 화면 확인 항목 |
- reviewer가 확인한 것: W-0·W-1 근거는 측정소 한 줄을 지워도 첫 화면에 남음(배지·[왜?]·타일 안내 / w1ReasonMeasured·나쁨 타일 / 경보 배너), 표 ↔ 지도 ↔ 패널 연결·Esc·포커스 복원(상위 3곳 카드 버튼이 첫 후보), 배지 나누기, 금칙어·φ 숫자 없음, 범위 밖 파일 없음

## 결정 필요 (사람이 답할 것) — 지금 사람이 할 일
- **12/8 사람 결정**: R2·R4·R8 반영(R1·R3·R5·R6 반영 안 함 → 미룬 것), rules.json 승인, ui-before 삭제, 화면 확인·Codex 2차 없이 커밋. 아래 1·4는 끝, 3은 사람 실행 대기, 2는 미룸
1. [x] **리뷰 반영 여부** — 1차 리뷰 막음 0, 고칠 것 2(둘 다 이번 작업에서 생긴 것)
   - R1 예시 버튼을 누르면 시작 카드가 숨으면서 키보드 포커스가 사라짐 → 답 카드 제목으로 포커스 옮기기(추천)
   - R2 바람 자료를 못 받은 화면에서 "▸ 왜 그런가요?"가 빈 채로 남음 → 이때는 통째로 숨기기(추천)
   - 같이 고치면 좋은 참고: R3 PC 바람 오류 화면의 빈 지도 자리, R4 측정소 자료 없을 때 같은 뜻 문장 두 번, R8 옛 주석(추천 반영). R6은 그대로(추천), R5는 ui.md 문장을 고칠지 사람
   - "추천대로 반영해 줘"라고 하면 에이전트가 고친 뒤 바뀐 부분만 reviewer 재확인
2. [ ] **화면 확인 방법** — 에이전트의 헤드리스 Chrome 실행이 자동 승인 검사 오류(판정 없음)로 계속 막혀 화면은 아직 아무도 못 봄
   - A. 에이전트가 다시 시도(덕신리 예시는 실제 API 호출 — UI-3 때와 같은 방식)
   - B. 사람이 Live Server로 직접: ① 1280×800에서 스크롤 없이 머리 띠·답 카드·측정소 타일·지도가 다 보이는지 ② 360px에서 답 카드가 먼저 나오고 가로 스크롤이 없는지
3. [ ] **규칙 파일 승인** — `config/rules.json`은 화면 문구 키만 추가. `git diff config/rules.json` 확인 후 `node scripts/check.mjs --accept-rules`(에이전트 실행 금지)
4. [ ] **옛 코드 사본 삭제** — `tools/data/ui-before/`가 check.mjs "φ 단일 출처" 검사를 실패시킴. 저장소 밖 `ax-webprogramming/ui-before/`로 복사·내용 같음 확인은 끝, 저장소 안 사본 삭제 명령이 같은 승인 검사 오류로 막힘 → 사람이 폴더를 지우거나 에이전트에게 다시 시도하라고 함
- 위가 끝나면 에이전트: Codex 2차 리뷰(읽기 전용) → 화면 캡처(`docs/screens/ui-개선/06 결과 첫 화면 - UI-5.png` 등) → 보고서 마무리. 커밋은 사람

## 미룬 것
- B6 상위 3곳 이름표끼리 겹침(덕신리 "고려아연") — 지도 화면 좌표 변환 필요(사람 12/7 미룸)
- R1 예시·시나리오 버튼을 누르면 시작 카드가 숨으면서 포커스가 body로 떨어짐(키보드·스크린리더) — 답 카드 큰 글씨로 포커스 옮기기 추천
- R3 PC 바람 오류 화면의 빈 지도 자리·상위 3곳 카드 빈칸 — 바람 오류 때 한 열 class
- R5 `.claude/rules/ui.md` siteLoading·siteAttribution "범례에" 문장, R6 측정값 칩 날짜
- 화면 확인(1280·1440·360, 100·130%, 시나리오 6종 + 덕신리, 지도 버튼 24px 미만 0개)·캡처·Codex 2차 — 헤드리스 Chrome이 자동 승인 검사 오류로 막혔고, 사람이 화면 확인 없이 커밋하기로 함(12/8)
- 범례 꼬리 "영향권·농도 예측 아님" → "퍼지는 범위 예측 아님"(AGENTS 12/8, UI-6 D2) — UI-6 카드
- 안 쓰게 된 문구 키 `ui.cards.stationTitle`·`stationTitleBare`·`stationFailed`, `ui.main.stationDistance` 정리(rules.json·ui3 테스트 — 사람)

## 화면 확인
- 아직 못 함(위 결정 2). 확인할 것: 1280×800·1440×900·360×800, 글자 100%·130%, 시나리오 6종 + 덕신리 / 첫 화면에 머리 띠 + 답 카드 + 타일 + 지도 / 콘솔 `[...document.querySelectorAll('.col-map button')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.width<24||r.height<24)}).length` → 0 / 시작 화면 하단 띠가 맨 아래·가로 스크롤 없음 / 카카오맵 relayout·패널 위치 / R3·R9
- 에이전트용 CDP 스크립트는 세션 임시 폴더에만 있음(저장소 밖)

## 다음 할 일
- 사람: 위 "결정 필요" 1~4
- 에이전트(결정 뒤): 리뷰 반영 → 바뀐 부분 reviewer 재확인 → 화면 확인 → Codex 2차(읽기 전용) → 캡처 → 보고서 마무리
- 사람: Lighthouse 접근성(덕신리, 펼치기 모두 열기) 점수, 커밋 `UI-5 대시보드형 화면 개편(UI-4 합침)`

## PRD 반영 목록 (사람이 PRD를 고칠 때)
- 9.2 S1·S3 와이어프레임: 대시보드형 배치(머리 띠에 주소 입력·반경·글자 크기·판정 기준, 지도 | 답 카드 + 측정소 6타일, 아래 바람·상위 3곳·대기정체 3칸, 펼치기 2개 + AI 해설), 답 카드 측정소 한 줄 지움
- 9.4 색: 머리 띠·하단 띠·검색 버튼 토큰(카드 1절)
- 13장: 누르기 영역 24×24px(지도 사업장 버튼), 머리 띠 버튼·입력 44px
- `.claude/rules/ui.md`·AGENTS 3.4 "답 카드의 '근처 측정소 공기' 한 줄은 예외" 문장은 이제 해당 없음(지움 여부 사람), ui.md siteLoading·siteAttribution "범례에" 문장(R5)
