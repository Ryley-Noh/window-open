# F-UI2 작업 보고

- **날짜**: 2026-12-06
- **상태**: 완료(커밋 대기) — Claude Code, 12/06 · 1~3단계·검토 반영(R-1·R-2·R-3) 끝, 막음 0 · **사람 `--accept-rules` 뒤 커밋**

## 한 일
- `tests/unit/` 테스트 먼저(실패·건너뜀 확인 뒤 구현): `grade.test.mjs`(GRADE-MAXS 2개), `formula.test.mjs`(FORMULA-1~6·W·BAND·SUM, 새 파일), `demo.test.mjs`(DEMO-J 확장 6개), `link.test.mjs`(LINK-1a~d, 새 파일)
- `js/core/grade.js` — `judge()` 반환에 `maxS`(6단계 내부 값 그대로), `bonus.stationItems`(NO₂·SO₂ 중 '나쁨' 이상 항목) 추가. 계산·등급·reasonKey 그대로(가산 계산 `stationBonus`는 손대지 않고 이유만 별도 함수)
- `data/fallback/demo-*.json` 6종 — `max_s`·`bonus`만 추가(judge() 실제 값). **기존 grade·total·reasonKey와 어긋난 파일 없음**(w4·w0·w1·alert 0/0, high 8/8, calm 0+대기정체 1)
- `config/rules.json` — `text.formula.*`만 추가(경로별 틀 11개). 사람 확인 뒤 `--accept-rules` 필요
- `js/ui/cards.js` — `formulaText(vm, text, bounds)`(순수 문장 함수, DOM 없음): total ≠ max_s + 가산이거나 max_s·bonus가 없으면 문장을 만들지 않고 `console.warn` → 근거 표는 예전 한 줄(`종합 점수 … → 판정 …`)로. 구간 줄은 `GRADE_DEFAULTS`에서. 근거 표 사업장 이름을 버튼(`aria-pressed`)으로. 연결 도우미 `createFacilityLink`·`facilityButton`·`markFacilityRows`
- `js/ui/map.js` — 사업장 id → 도형·이름표 기록, `focusFacility(id)`/`focusFacilityOn(state,id)`(지도 이동 + 테두리 2→5 + 이름표 `is-focused`, 지도 없으면 false). 이름표를 `button`(Tab·Enter)으로, 누르면 표의 그 줄 강조·스크롤(`clickable: true`). "지도에 표시한 사업장" 표 이름도 버튼. 도형이 없는 사업장은 이름표를 건너뜀(예전에는 `shapes[0]`에서 오류가 났을 자리)
- `js/main.js` — 뷰 모델에 `max_s`·`bonus`(judge 값 그대로), 사업장 `id`(= tms_name, 시나리오는 label), 표 버튼 클릭을 document에서 한 번 받아 `toggle`, 새 결과를 그리면 강조 초기화. `id`는 AI 해설 입력에 들어가지 않음 확인(`buildExplainInput`은 필드를 골라 씀)
- `css/style.css` — 계산식 줄·구간 줄, 이름 버튼, 고른 줄(위아래 2px 테두리 + 굵은 글씨), 지도 이름표 강조(테두리 3px·굵게·밑줄) — 색만으로 강조하지 않음

### 계산식 표시 예 (formulaText, 테스트 고정)
| 경로 | 문장 |
|---|---|
| default | `사업장 최고 5 + 대기정체 높음 1 = 6 → 높음` |
| 가산 없음 | `사업장 최고 2 = 2 → 낮음` |
| 측정소 가산 | `사업장 최고 4 + 측정소 SO₂ 나쁨 1 = 5 → 보통` (둘 다면 `NO₂ 매우나쁨·SO₂ 나쁨 1`) |
| calm | `바람이 거의 없어 사업장 점수 0 + 대기정체 보통 0 = 0 → 낮음` |
| calmStagnant | `정온 규칙(바람 거의 없음 · 3km 안 사업장 · 대기정체 높음) → 보통` (구간 줄 없음) |
| noFacility | `반경 안 사업장 없음 → 낮음` (구간 줄 없음) |
| W-1 / W-0 | 뒤에 `→ W-1 측정값 기준으로 "닫아 두는 걸 권해요"` / `→ W-0 측정소 값 확인 불가로 "굴뚝 쪽 바람은 아니에요"` |
| 구간 줄 | `높음 6 이상 · 보통 3~5 · 낮음 2 이하` |

### 3단계 구현 (사람 결정 12/6 — D-1 A·D-2 A)
- `tests/unit/group.test.mjs` GROUP-1~7 먼저(7개 건너뜀 확인) → 구현 → 통과
- `js/ui/map.js` — `planLabels(facilities, focusedId)`(순수 함수): 이름표 위치가 `LABEL_MERGE_KM`(= 0, "화면 배치용 상수, 판정과 무관" 주석) 안이면 하나로 묶음. 이름 글자는 상위 3곳·고른 사업장이 든 이름표만(`SK에너지 외 1곳` / `● A · 대략 ±0.5km`), 나머지는 모양 아이콘만(`▲`, 묶음은 `▲+1`) — `title`·`aria-label`에 이름 전부. 대표점 ◦는 상위 3곳 + 고른 사업장만. 도형은 모두 그대로
- 이름표·◦는 따로 그려(`drawLabels`) 사업장을 고를 때마다 다시 그림(`focusFacilityOn`이 `state.relabel(id)` 호출). 묶음 이름표는 누르면 묶인 사업장 목록이 펼쳐지고(`aria-expanded`), 각 사업장 버튼이 2단계 연결(표 줄 강조·스크롤). 이름표를 아이콘 위에 그림(zIndex)
- `css/style.css` — 아이콘 이름표·묶음 목록
- `config/rules.json` — D-3 `text.stagnation.formula` 삭제, D-4·D-5 `basis.text` 끝에 "· text.formula = 근거 표 계산식(F-UI2, PRD 9장) — 정온 기준(CALM_NEAR_KM) 바꾸면 text.formula.calmStagnant의 "3km"도 같이". `stagnation.formula`를 쓰는 코드 없음 확인

### 3단계 구현 뒤 다시 잰 겹침 (같은 추정 방법, 64 m/px)
| 위치 | 이름표 (이름 / 아이콘) | 이름끼리 겹침 | 이름-아이콘 겹침 | 아이콘끼리 겹침 | ◦ |
|---|---|---|---|---|---|
| 야음장생포동 | 71 (3 / 68) | 1 | 23 | 273 | 1 |
| 덕신리 | 78 (3 / 75) | 1 | 53 | 322 | 3 |
| 언양읍 | 1 (1 / 0) | 0 | 0 | 0 | 0 |
- 구현 전 이름표끼리 632·671쌍 → 이름 글자 이름표는 3개, 서로 1쌍. 아이콘(폭 약 20px ≈ 1.3km)끼리는 여전히 많이 겹치지만 각 원 중심에 붙은 작은 기호라 도형 위치와 같이 읽힘. 덕신리 ◦ 55 → 3

## 테스트
- `node scripts/check.mjs` 결과: 단위 테스트 통과 475 / 건너뜀 0 / 할 일 5 / 실패 0. 검사 실패 1 = **`config/rules.json 변경 감지`**(예상된 것 — 사람 `--accept-rules` 뒤 통과)
- 새로 통과: GRADE-MAXS ×2, FORMULA-1~6·W·BAND·SUM, DEMO-J(max_s·bonus) ×6, LINK-1a~g, GROUP-1~8, FORMULA-W(PRD 9장 항목·경보 이름)

## 3단계 측정 (지도 겹침) — 구현하지 않음
측정 방법: 앱 코드(`judge`·`facilityRings`·`precisionLabel`)를 그대로 불러 저장 자료(snapshot) 바람으로 판정, 반경 10km 안 사업장의 이름표 위치(`labelPoint`)를 비교. 브이월드 구역 없이(오프라인) = 대형 단지도 원 r 1km. 화면 겹침은 **추정**: 반경 10km를 맞춘 카카오 지도 축척 약 64 m/px(한 단계 확대 32 m/px), 이름표 높이 20px, 폭 = 글자 수로 추정(한글 12px·그 밖 7px + 여백 14px, 보통 140~200px), ◦ 12px.

### 위치별 요약
| 위치 | 반경 안 사업장(이름표) | 같은 좌표 묶음 | 가장 가까운 이름표까지 p25 / p50 | 이름표 겹침 쌍 (64 / 32 m/px) | 겹치는 이름표 수(64) | ◦ 수 | ◦끼리 겹침 (64 / 32) | ◦ 같은 점 | ◦가 다른 이름표 위 (64) |
|---|---|---|---|---|---|---|---|---|---|
| 예시 야음장생포동 | 73 | 2쌍 | 259m / 386m | 632 / 314 | 72 / 73 | 1 | 0 / 0 | 0 | 0 |
| 예시 덕신리 | 80 | 2쌍 | 235m / 356m | 671 / 336 | 80 / 80 | 55 | 150 / 53 | 2 | 556 |
| 예시 언양읍 | 1 | 0 | — | 0 / 0 | 0 | 0 | 0 | 0 | 0 |
| 시나리오 6종(각각) | 4 | 0 | 1971m / 2603m | 1 / 0 | 2 | 0~3 | 0 | 0 | 0~1 |

- 같은 좌표 2쌍(두 예시 공통): `(주)에스케이에너지 = SK지오센트릭(주)`(r 1km), `에스케이멀티유틸리티(주) = 에스케이에코프라임㈜`(r 0.5km). 브이월드 구역을 받으면 대형 단지 구성원은 같은 구역 → 이름표 같은 점(SK 울산 단지 2곳, 고려아연·현대차는 1곳씩이라 해당 없음)
- 이름표끼리 거리 분포(쌍 수): 야음 0m 2 · ≤300m 15 · ≤500m 38 · ≤1km 119 · ≤2km 290 · >2km 2164 / 덕신 0m 2 · ≤300m 21 · ≤500m 43 · ≤1km 143 · ≤2km 344 · >2km 2607
- ◦는 풍향이 맞는(제외 아닌) 사업장만 그려서 바람에 따라 크게 달라짐(같은 저장 바람으로 야음 1개, 덕신 55개)

### 묶는 거리 후보별 결과 (이름표 수 · 최대 묶음 · 묶은 뒤 남는 겹침 쌍, 64 m/px)
| 묶는 거리 | 야음장생포동 | 덕신리 |
|---|---|---|
| 0m(같은 좌표) / 50m | 71개 · 2 · 595 | 78개 · 2 · 636 |
| 300m | 58개 · 3 · 389 | 59개 · 5 · 376 |
| 500m | 34개 · 15 · 102 | 34개 · 15 · 93 |
| 1km | 9개 · 55 · 2 | 5개 · 51 · 1 |
| 2km | 4개 · 65 · 0 | 3개 · 58 · 0 |

**해석**: 기본 축척에서 이름표 한 개 폭(약 150px)이 지도 위 약 10km(64 m/px)라서, 실제 예시 위치에서는 70~80개 이름표가 거의 모두 겹친다. 카드의 제안(같은 좌표·아주 가까운 것 묶기)은 2쌍만 줄여 문제를 거의 풀지 못하고, 겹침이 사라지는 1km 이상으로 묶으면 "○○ 외 54곳"이 되어 의미가 없다. 시나리오 6종(4곳, 최소 거리 약 2km)은 지금도 거의 겹치지 않는다.

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer: 막음 0 / 고칠 것 0 / 참고 8
- 2차 Codex(읽기 전용): 막음 2 / 고칠 것 0 / 참고 6 — 테스트 471 통과 확인
- 두 검토 종합 (같은 지적은 묶음, 반영 여부는 사람이 정함 — 아직 아무것도 반영하지 않음)
  - **막음(Codex) C1 — relabel 뒤 옛 이름표에 `is-focused`가 붙는다** (`map.js` focusFacilityOn): **오탐으로 판단.** `drawLabels`(map.js 242줄)는 entry 객체를 바꾸지 않고 같은 객체의 `label`만 새 요소로 바꾸므로, relabel 뒤 `e.label`은 새 이름표다. 가짜 지도로 확인: 새 이름표 `is-focused` true / 옛 이름표 false. reviewer도 "오래된 label 참조 문제 없음"으로 봄. 원하면 이 흐름을 LINK 테스트로 고정(제안 R-0)
  - **막음(Codex) C2 — 지도 이름표 버튼에 `aria-pressed`가 없다**: 사실. 고른 상태는 지금 `is-focused`(굵기·테두리·밑줄)로만 보이고 접근성 API로는 전달되지 않음. 표 버튼에는 `aria-pressed`가 있어 같은 정보를 얻을 수 있으므로, 우리 판단은 막음보다 "고칠 것" 수준. 고친다면 한 곳짜리 이름표에 `aria-pressed`(l.focused) — 묶음 이름표는 `aria-expanded`가 있어 대신 목록 안 사업장 버튼에 `aria-pressed`
  - 참고(reviewer 1) 아이콘·묶음 이름표에는 "대략 ±r km"/"구역"이 지도에 안 보임 — 범례·근거 표·사업장 표에는 있음(PRD 9.4.1-4 충족). 고친다면 title에 precisionLabel
  - 참고(reviewer 2) 한 곳짜리 이름표 aria-label이 보이는 글자를 덮어 스크린리더가 배출 수준·정확도를 못 읽음 — aria-label에 levelName·정확도 넣기 권장(C2와 같이 고치면 좋음)
  - 참고(reviewer 3) 도형이 없는 사업장(entries에 없음)을 고르면 앞 강조는 풀리지만 relabel을 부르지 않아 이름 글자·◦가 앞 사업장에 남음(지도·표 잠깐 어긋남). `id != null && !e`일 때도 `state.relabel?.(null)` 한 줄
  - 참고(reviewer 4) W-1 이음 문장은 카드 형식(항목 이름 없음). PRD 9장 예시는 `측정소 PM2.5 나쁨 → W-1`. 정온 + W-0이면 `→ W-0 측정소 값 확인 불가로 "바람이 거의 없어요"` 문장이 어색할 수 있음 — 화면 확인
  - 참고(reviewer 5) 측정소 가산(SO₂·NO₂)이 추정 카드 계산식에 들어감 — PRD 8.3 (8) 판정 항목이고 9장 예시도 같은 형식, 기록만
  - 참고(reviewer 6) 구간 줄 `high−1`·`mid−1`은 점수가 정수라는 가정(주석 있음)
  - 참고(reviewer 7) "3km" — D-4로 결정, basis 메모 있음
  - 참고(reviewer 8) `cards.js` 근거 표 줄의 `data-fac-row` 속성을 쓰는 곳 없음 — 지워도 됨
  - 참고(Codex) judge 계산·경계·reasonKey 불변, formulaText 재계산 없음, demo는 max_s·bonus만, AI 입력에 id 없음, rules.json 변경 범위 맞음 — reviewer와 같은 결론
- 사람 결정(12/6, Live Server 확인 뒤): C1 오탐으로 닫고 R-0 추가 · C2 반영 · reviewer 1(title에 정확도)·2·3·4(W-1 이음에 항목·경보 이름, PRD 9장)·8 반영 · 5·6·7 기록만 · 정온+W-0 문장 그대로
- 반영한 것
  - R-0 `link.test.mjs` LINK-1e: relabel 뒤 새 이름표에만 `is-focused`(코드 고치기 전에도 통과 — C1 오탐 재확인)
  - C2 `map.js` labelNode: 한 곳짜리 이름표 `aria-pressed`, 묶음은 목록 안 사업장 버튼 `aria-pressed`(묶음 버튼은 `aria-expanded`)
  - reviewer 1·2 `planLabels` `members[{ id, name, levelName, precision, focused }]` → 이름표 `title`·`aria-label` = "이름 · 배출 수준 · 정확도"(GROUP-8)
  - reviewer 3 `focusFacilityOn`: id는 있는데 entry가 없으면 `relabel(null)` 뒤 false(LINK-1f)
  - reviewer 4 `formulaText` W-1 이음: `· 측정소 PM2.5 나쁨 → W-1 측정값 기준으로 "…"`, 경보면 `· {경보 이름} 발령 중`, 둘 다면 둘 다, 근거가 없으면 `· ` 없이. `w1Reasons`는 측정소 카드의 '나쁨' 이상 항목·발령 중 경보 이름을 적기만(W-1 여부는 `advice.rule`). `rules.json` `text.formula["W-1"]` 수정 + `W-1item`·`W-1alert` 추가(FORMULA-W)
  - reviewer 8 근거 표 `data-fac-row` 삭제
- 재확인 — reviewer(바뀐 부분만): 막음 0 / 고칠 것 0 / 참고 3 · Codex: **C2 해소됨**(group·link 테스트 14개 통과)
  - 참고 R2-1 **지도 이름표는 다시 눌러도 선택이 풀리지 않는데 `aria-pressed`(토글)로 읽힘** — `fromMap`은 고정(표 버튼 `toggle`은 해제). 고칠 방향: 지도도 같은 id면 해제 / 또는 `aria-pressed` 대신 `aria-current` → 결정 필요 R-2
  - 참고 R2-2 `cards.js` `BAD_LEVELS`가 `grade.js` `BAD`와 같은 목록을 따로 가짐 — 판정 경계 역할은 없음(W-1 여부는 advice.rule), 지금은 어긋날 수 없음. 다음 core 카드에서 `BAD` export 검토(미룬 것)
  - 참고 R2-3 W-1 문장 표기가 PRD 예시(`판정 낮음(2) · 측정소 PM2.5 나쁨 → W-1 → …`)와 조금 다름 — 요소·순서 같음, 12/6 결정 범위. 기록만
- R-2 A 반영(사람 결정 12/6): `cards.js` `createFacilityLink.fromMap` — 같은 사업장을 다시 누르면 해제(표 버튼과 같은 동작). `link.test.mjs` LINK-1b 기대값 변경(사람 허용, A → null → A → B, 표에서 고른 것을 지도에서 누르면 해제). 테스트 474 통과
- R-2 재확인 — reviewer: 막음 0 / 고칠 것 1 / 참고 — **R2-1 해소됨**(aria-pressed와 실제 동작 일치, 해제 때 지도·표 강조 함께 풀림)
  - 고칠 것 G1 **지도 이름표로 해제하면 키보드 포커스가 사라짐**(이번 변경으로 새로 생김): 해제 → `relabel(null)`이 이름표를 지우고 새로 그려 방금 누른 버튼이 DOM에서 빠짐 → `markFacilityRows(null)`은 포커스를 옮기지 않음 → 포커스가 body로. 묶음 목록 안 버튼으로 해제하면 목록도 접힌 채 다시 그려짐. 선택할 때는 표 버튼으로 포커스가 가서 문제없음. PRD 13장 키보드 조작. 고칠 방향: 지도에서 해제했으면 relabel 뒤 새로 그린 그 사업장 이름표 버튼(묶음이면 묶음 버튼)에 focus → 결정 필요 R-3
  - 참고: 해제 때 panTo 없음(지도 그 자리) · id 없는 이름표는 기존 경로, 화면 어긋남 없음
- R-3 A 반영(사람 결정 12/6): `cards.js` `createFacilityLink`에 선택 인자 `refocusLabel` — 지도 이름표로 해제하면 다시 그린 뒤 그 사업장 이름표 버튼(묶음이면 묶음 버튼, 목록 접힌 채)에 포커스. `map.js` `focusLabelOn`·`focusLabel`, `main.js` 연결. `link.test.mjs` LINK-1g. 테스트 475 통과
- R-3 재확인 — reviewer: 막음 0 / 고칠 것 0 / 참고 3 — **G1 해소됨**(다시 그린 뒤 포커스 순서 맞음, 묶음은 묶음 버튼, 표 버튼 해제·선택 때 포커스 빼앗지 않음, 지도 없을 때 오류 없음). 참고 3건은 사람 지시대로 반영하지 않고 "미룬 것"에 기록
- 커밋 조건(막음 0): **충족** — 1차·2차·재확인 3회 모두 막음 0(C1 오탐 닫음, C2 해소, G1 해소)

## 결정 필요 (사람이 답할 것)
- [x] **R-3 지도에서 해제할 때 포커스 (재확인 G1)** — A(추천): 지도 이름표로 해제하면 다시 그린 그 사업장 이름표 버튼(묶음이면 묶음 버튼, 목록은 접힌 채)에 포커스를 돌려준다. `map.js`·`cards.js` 몇 줄 + LINK 테스트 1개, 반영 뒤 reviewer 재확인 / B: 지금대로 두고 "미룬 것"에 기록(F-POLISH 등)
- [x] R-2 → A로 결정·반영(12/6)
- 12/6 검토 반영 결정 완료: R-1 → 위 "검토" 칸
- [x] **R-1 검토 반영** — 추천: C2 + reviewer 2·3·8 반영(작은 수정, map.js·cards.js), reviewer 1은 title에 정확도만, C1은 오탐으로 닫고 R-0(LINK 테스트로 relabel 흐름 고정) 추가. 반영 뒤 바뀐 부분만 reviewer 재확인
- 12/6 결정 완료: D-1 A · D-2 A · D-3 삭제 · D-4 문구 그대로 + basis 메모 · D-5 basis 추가 (아래는 결정 전 기록)
- [ ] **D-1 지도 이름표 겹침 처리** — 측정 결과 거리 묶기만으로는 부족
  - A(추천): **같은 좌표(0m — 50m와 결과 같음) 묶기** + **이름 글자는 근거 표 상위 3곳과 지금 고른 사업장만**, 나머지는 모양 아이콘(○●◆▲■)만 있는 작은 버튼(누르면 2단계 연결로 표 줄 강조·이름 표시, `title`·`aria-label`에 이름). 도형은 지금처럼 모두 그림. 이름은 "지도에 표시한 사업장" 표에 모두 있음(PRD 13장 표 제공). 묶는 거리는 화면 배치용 상수로 주석에 "판정과 무관" 명시
  - B: 카드 원안 — 묶는 거리 1개(예: 300m → 이름표 58~59개, 겹침 380쌍 남음)만
  - C: 지도 확대 수준에 따라 이름 표시(확대하면 모두, 기본 축척에서는 A처럼) — 카카오 `zoom_changed` 처리 추가
- [ ] **D-2 대표점 ◦** — 덕신리처럼 풍향이 맞는 사업장이 많으면 ◦ 55개, 서로 150쌍·이름표 위 556건 겹침
  - A(추천): ◦는 **근거 표 상위 3곳 + 고른 사업장만** 그린다(PRD 8.5 "점수가 가장 높게 나온 대표점"은 근거 표의 거리·Δ 기준점 설명용). 그 밖 사업장은 고르면 보임
  - B: 지금처럼 모두 그림(겹쳐도 그대로) / C: 같은 점 ◦만 하나로
- [ ] **D-3 `text.stagnation.formula`("대기정체 {level} +{bonus}")** — 새 틀은 PRD 9장 예시대로 `대기정체 높음 1`(`text.formula.stagnation`)이라 이 키는 쓰지 않음. 추천: 지우기(사람이 rules.json에서). 남겨도 동작에는 영향 없음
- [ ] **D-4 `text.formula.calmStagnant`의 "3km"** — `grade.js` `CALM_NEAR_KM`(3)을 문구에 다시 적은 것(카드 표 문구 그대로). 바꾸려면 grade.js에서 상수를 내보내야 해서 카드 범위(maxS·stationItems만) 밖. 추천: 지금은 문구 그대로, 정온 기준을 바꿀 때 같이 고치도록 PRD/basis에 메모
- [ ] **D-5 `basis.text`에 F-UI2 언급 추가할지** — 지시대로 `text.formula.*` 밖은 고치지 않음. 추천: 사람이 승인할 때 `basis.text` 끝에 "· text.formula = 근거 표 계산식(F-UI2, PRD 9장)" 추가

## 미룬 것 (리뷰 지적, 나중에 할 일)
- reviewer → Codex 2차는 지시대로 3단계 결정·구현 뒤 한 번에
- R-3 재확인 참고 1: `map.js` `focusLabelOn`의 `label.focus()`에 `{ preventScroll: true }` 없음(표 버튼 포커스에는 있음) — 지도 가장자리 이름표면 컨테이너가 스크롤될 수 있음(화면 확인 못 함). F-POLISH에서 확인
- R-3 재확인 참고 2: LINK-1g가 `need(cards, …)`만 가드하고 `mapMod.mod.focusLabelOn`도 씀 — map.js를 못 읽으면 건너뛰지 않고 TypeError로 실패(실패가 드러나 해는 없음, 형식만 다름). 다음 테스트 정리 때
- R-3 재확인 참고 3: 묶음 버튼이 `entries[id].label`로 들어가는 경로(`drawLabels`)는 카카오 객체가 필요해 단위 테스트 없음 — 코드 읽기로만 확인. 사람 Live Server 확인으로 대신
- `cards.js` `BAD_LEVELS` ↔ `grade.js` `BAD` 중복 — 다음 core 카드에서 `BAD` export 검토(재확인 참고 R2-2)
- (참고) `grade.test.mjs` `FIVE()`의 주석 "B 3+3+2 = 8"은 실제 7(거리 정확히 5km 점이 부동소수로 5km를 살짝 넘어 거리 2점). 기존 테스트는 순서만 확인해 통과. 새 GRADE-MAXS 테스트는 처음에 8로 썼다가 내 가정이 틀린 것이라 `top[0].total`과 비교하도록 바꿈(PRD 기대값 아님). 주석 정정은 다음 core 카드에서
- 화면 확인(Live Server, 마우스·키보드, 카카오맵 실제 클릭 동작 — `clickable: true` 오버레이 안 버튼)은 사람이

## 다음 할 일
1. 사람: `config/rules.json` diff 확인 → `node scripts/check.mjs --accept-rules` → `node scripts/check.mjs` 통과 확인
2. 사람 커밋 `F-UI2 근거 표 계산식·지도 연결·겹침 정리` (새 파일 `tests/unit/formula·link·group.test.mjs`, `tasks/F-UI2.md`·`F-UI2.report.md` 포함)
