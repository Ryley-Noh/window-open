# UI-7 작업 보고 — 울산 밖 지도 가리기 · 울산 지역 안내

- **날짜**: 2026-12-11
- **상태**: 1단계 커밋(f318a7d). 2단계 구현·검토 반영·재확인 끝(막음 0) → 사람 `--accept-rules`·커밋 대기 — Claude Code, 12/13

## 사람 결정 (12/11)
- 브이월드 시도 경계 호출 승인(`js/api/vworld.js` 한 곳, 메모리만)
- rules.json 문구·숫자는 에이전트가 넣고 사람이 `--accept-rules`
- 순서: F-02d를 먼저 끝내고 커밋한 뒤 UI-7
- 지도 안내는 `startHint` 하나만(왼쪽 아래 안내는 넣지 않음)
- 거리 링은 덮개 아래, 부채꼴·사업장·우리 집은 덮개 위
- `ulsanBox`는 카드 제안값 그대로 — 실제 경계가 모두 안에 들어옴(사람 확인)
- 해안가 작은 조각은 면적 기준으로 버리거나 단순화(문턱값은 아래 제안)

## 한 일
- `tools/vworld-probe.html` — "③ 시도 경계 조회" 추가(JSONP 1회). 이름·조각·꼭짓점 수·크기·단순화 결과·울산 상자 안에 들어오는지만 요약하고 좌표는 남기지 않음. 헤드리스 Chrome에서 가짜 응답·가짜 키로 동작 확인(브이월드로는 요청하지 않음)
- `docs/api-facts.md` 11.1절 — 레이어·조회 조건·도형 종류·응답 크기 ✅(프로브 ③ 실제 호출, 사람 실행 12/11), 속성 필드 📄. 조각·꼭짓점 수·앱 응답 시간 ✅(12/13 앱 콘솔: 조각 17 중 2개 사용, 꼭짓점 8,949 → 720, 0.2~0.7초). 울산 `ctp_kor_nm` 정확한 값만 ❓(포함 검사로 대신함 — 12/13 통과)
- **1단계 — 울산 지역 안내(12/13, 사람 요청: 발표 전 문구 먼저 따로 커밋)**
  - `tests/unit/ui7.test.mjs` UI7-TEXT 4개 먼저 작성 → 실패 확인 → 구현 후 통과
  - `config/rules.json` — `ui.empty.reason` "울산 지역 주소를 고르면 지금 창문을 열어도 될지 알려 드려요", `ui.map.startHint` "지금은 울산 지역만 볼 수 있어요. 주소를 넣으면 우리 집 기준으로 보여 드려요"(앞 문장 = `addressUlsanOnly`). 덮개 숫자(`mask`·`maxLevel`·`ulsanBox`)는 2단계에서 따로 넣음
  - `index.html` — 로고 옆 "울산 지역" 칩(`.region-chip`), 입력칸 placeholder "울산 우리 집 도로명 주소 (예: 삼산로 274)". 칩 문구는 placeholder처럼 `index.html`에 바로 씀(rules.json 새 키 없음)
  - `css/style.css` — `.region-chip`(바탕 #ede9fe, 글자 #4c1d95, 0.75rem). 머리 띠가 flex-wrap이라 좁은 화면에서 줄바꿈
  - `tests/unit/ui6.test.mjs` — 문구가 바뀐 기대값 3곳만(empty.reason·startHint·placeholder)
  - 사람 확인(12/13): Live Server에서 칩·placeholder·empty.reason·startHint, 360px 가로 스크롤 없음. `--accept-rules` 완료
- **2단계 — 지도 덮개(12/13)**: 테스트 먼저(UI7-VW 4·MASK 4·CLAMP 1·STORE 1, 미구현 skip·설정 실패 확인) → 구현
  - `js/core/sites.js` — `sidoBoundary(features, cfg)`(1건·이름에 "울산" 포함·조각마다 50m 단순화·0.05km² 미만 버림·넓이 큰 순, 실패 'count'|'name'|'no-rings'), `maskRings(boundary, box, outerBox)`(바깥 시계·구멍 반시계, 경계 없으면 상자), `clampToBox(p, box)`. 판정 함수는 안 건드림
  - `js/api/vworld.js` — `fetchSidoFeatures`: 같은 JSONP·같은 요청 주소에 `data=LT_C_ADSIDO_INFO`, `geomFilter=POINT(경도 위도)` 1회. 오류는 코드만. 캐시·저장 없음
  - `js/ui/map.js` — 덮개(구멍 뚫린 Polygon 1개, #f3f6fb·opacity rules.json)·경계선(Polyline #6d28d9 2px 0.8)을 `clearDrawn`과 따로 관리(결과를 다시 그려도 남음). zIndex: 거리 링(기본) < 덮개 1 < 경계선 2 < 부채꼴·사업장 도형 3. `setMaxLevel`, `dragend`·`zoom_changed` 때 `clampToBox` → `panTo`. 출처 줄 `attributionText`(구역 · 행정 경계 — 경계선을 그렸을 때만). `setMapMask(spec)` 입구
  - `js/main.js` — `startMask()`: 시작 때 상자 덮개 → 키가 있으면 시도 경계 1회 → 성공하면 경계 덮개로 바꿈(판정 다시 안 함). 콘솔에는 개수·시간·코드만
  - `config/rules.json` — `ui.map.maxLevel` 10, `ulsanBox`, `mask { opacity 0.92, attribution, simplifyM 50, minAreaKm2 0.05, sidoName "울산", sidoPoint, outerBox(가정 — 한반도 덮는 사각형 30~43°N·120~136°E), timeoutMs 8000 }` + basis.text 근거 → **사람 `--accept-rules` 필요**
- **검토 반영(12/13, 사람 결정)**
  - R1 `js/ui/map.js` ensureMap SDK 실패 경로에서 `updateAttrib()` — 경계선이 없어지면 행정 경계 출처를 뺌
  - R2·R3 이 보고서 — "한 일" api-facts 줄을 지금 상태로, PRD 반영 목록 칸 추가
  - C2 `tools/vworld-probe.html` — ③ 시도 조회는 요약만: 원문 `<pre>` 표시 막음, 요약을 만든 뒤 원문·JSON·첫 좌표를 메모리에서 버림
  - `docs/api-facts.md` 11.1절 ❓ 채움(조각·꼭짓점·응답 시간 ✅, 이름 정확한 값은 ❓ 유지)
- **화면 확인(12/13, 사람 지시로 Claude가 Live Server에서 확인 — 사람 전달)**: 덮개·경계선·출처 줄·덕신리 결과·이름표 클릭·끌기 되돌림 모두 정상

## 계획
1. 테스트 먼저 `tests/unit/ui7.test.mjs` — UI7-MASK·CLAMP·VW·STORE·TEXT. 문구 기대값이 바뀌는 `ui6.test.mjs`(empty.reason·startHint·placeholder)
2. `config/rules.json` — 카드 3장 문구, `ui.map.mask`(opacity 0.92, attribution, 단순화 50m), `ui.map.maxLevel` 10, `ui.map.ulsanBox` → 사람 `--accept-rules`
3. `js/core/sites.js` — `maskRings`·`clampToBox`·시도 경계 응답 검사(`readPage`·`featureRings`·`simplifyRing` 재사용)
4. `js/api/vworld.js` — `fetchSidoBoundary`(요청 1회, 기존 JSONP 함수). 실패는 코드만 돌려줌
5. `js/ui/map.js` — 덮개·경계선은 `clearDrawn`과 따로 관리(다시 그려도 남음), `setMaxLevel`, `dragend`·`zoom_changed` 되돌림, 출처 줄 합치기
6. `js/main.js` — 단지 조회와 나란히 1회. 늦게 오면 덮개만 바꿈(판정 다시 안 함)
7. `index.html`·`css/style.css` — "울산 지역" 칩, placeholder
8. check → reviewer → Codex 2차(읽기 전용) → 사람 화면 확인

## 카드와 다른 점
- 카카오 `Polygon` 문서에 `clickable` 옵션이 없다(12/11 확인, `zIndex`·구멍은 있음). 덮개에 이벤트를 달지 않고 사업장보다 아래에 두며, 클릭이 막히는지 화면에서 확인한다

## 결정 필요 (사람이 답할 것)
- [x] 1. 프로브 ③ 실행
- [x] 1-1. (결정, 12/11) 울산의 `ctp_kor_nm` 정확한 값은 확인하지 않고 **이름에 "울산"이 들어 있는지로 검사**(포함 검사). 응답이 1건이 아니거나 이름에 "울산"이 없으면 상자 덮개. 조각·꼭짓점 수는 아직 ❓(`docs/api-facts.md` 11.1절)
- [x] 1-2. (제안대로 결정, 12/11) 작은 조각 문턱값 — 50m로 단순화한 뒤 **0.05km² 미만은 버림**(`ui.map.mask.minAreaKm2`). 0.05km²는 한 변 약 224m로, 처음 지도(레벨 9, 1px 약 64m로 계산)에서 약 3~4px. 버린 조각은 덮개에 가려지므로 크게 확대하면 그 섬이 흐리게 보임. 조각 넓이를 아직 못 봐서 몇 개가 빠지는지는 모름
- [x] 2. (A로 결정) F-02d와의 순서 — A: F-02d를 먼저 끝내고 커밋 / B: UI-7 먼저. 추천 A(`js/main.js`·`docs/api-facts.md`가 겹치고, VAL-29 실패가 남으면 UI-7도 check를 통과하지 못함)
- [x] 3. (A로 결정) 지도 안내 — A: 가운데 아래 `startHint` 하나 / B: 왼쪽 아래 안내를 따로 추가. 추천 A(`startHint`에 같은 문장이 이미 들어가 두 번 보임)
- [x] 4. (A로 결정) 거리 링(5·10km) — A: 덮개 아래(울산 밖 부분이 가려짐) / B: 덮개 위. 추천 A(카드 "화면 확인"의 "반경 원은 덮개로 가려짐"). 부채꼴·사업장은 카드대로 덮개 위

## 테스트
- 시작 전 `node scripts/check.mjs`: 실패 1 — VAL-29(F-02d 5단계 대기, UI-7과 무관)
- 1단계 뒤(12/13): 단위 테스트 전체 통과(UI7-TEXT 4개 포함), `--accept-rules` 뒤 `node scripts/check.mjs` 모든 검사 통과
- 2단계 뒤(12/13): 단위 테스트 617개 통과(ui7 14개). `check.mjs` 실패 1 — rules.json 승인 대기만

## 화면 확인 목록 (사람, Live Server)
- 처음 지도: 울산 밖이 거의 안 보이고 보라 경계선 / 끌어서 울산 밖으로 → 되돌아옴 / 레벨 10보다 더 축소 안 됨 / 지도 아래 출처 줄 "행정 경계: 브이월드(공간정보 오픈플랫폼)"
- 콘솔 "울산 경계: 조각 …/… · 꼭짓점 …" 줄(12/13 확인 — api-facts 11.1절에 채움)
- 언양읍·온산읍 결과: 부채꼴·사업장·우리 집·이름표가 덮개 위, "지도 자세히"의 거리 링은 울산 밖 부분이 덮개에 가려짐
- **이름표 버튼·사업장 도형 누르기·마우스 올림이 덮개 때문에 막히지 않는지**(카카오 도형 zIndex와 CustomOverlay 층 관계는 문서로 확인 못 함)
- 브이월드 키를 잠시 비우면: 상자 덮개, 경계선·행정 경계 출처 없음, 앱 정상
- 모바일 폭: 반경 10km 결과에서 maxLevel 10 때문에 반경이 다 안 보일 수 있음(setBounds가 축소 한도에 걸림) — 보이면 알려 주기

## 검토 (AGENTS 5-1)
- 1차 reviewer(12/13, 1단계 f318a7d + 2단계 작업 트리) — 막음 0
  - 고칠 것 R1 `map.js` ensureMap SDK 실패 경로에서 `updateAttrib()`를 안 불러 경계선 출처가 남을 수 있음 → 반영
  - 고칠 것 R2 보고서 "한 일" 둘째 줄(api-facts 11.1 📄·❓)이 지금 상태와 다름 → 반영
  - 고칠 것 R3 보고서에 PRD 반영 목록 칸 없음(카드 완료 조건) → 반영
  - 참고: 색·굵기·zIndex 상수는 카드 값 그대로(그림 값, 막지 않음) / keepInBox 반복 위험 없음 / 구멍 방향·CustomOverlay 층·클릭은 화면 확인 / JSONP 응답의 브라우저 HTTP 캐시는 F-27과 같은 기존 위험 / 프로브 화면에 원문 앞부분이 보이니 보고서에 붙여 넣지 않기(→ C2로 해결) / 프로브 상수가 rules.json과 따로 있음
- 2차 Codex(12/13, 읽기 전용) — 막음 1(반박), 고칠 것 1
  - 막음 C1 `f318a7d`에서 `config/rules.lock`이 바뀜 → **반박, 사람 동의(12/13)**: lock은 사람이 `--accept-rules`로 바꾼 것. 막음 아님
  - 고칠 것 C2 `tools/vworld-probe.html` ③ 시도 조회가 응답 원문(좌표 포함)을 메모리·`<pre>` 화면에 보임(파일·저장소 저장은 없음) — reviewer 참고와 같은 지적. → 반영(사람 결정 12/13)
  - 참고: JSONP 1회·오류 코드만·실패 → 상자 덮개 적절 / 늦게 와도 판정 다시 안 함 / 덮개 분리·SDK 재생성 적절 / 되돌림 반복 위험 낮음 / 구멍 방향 일관, 카카오 공식 도넛 샘플도 [외곽, 구멍] 형식
- 막음 합계 0(C1 반박 동의). 반영 뒤 바뀐 부분 reviewer 재확인(12/13) — 막음 0·고칠 것 0, ui7 14개 통과. 참고: 프로브 "시도 i 속성" 줄은 properties를 그대로 보이므로 실제 응답에 문서 밖 필드가 섞이는지는 원문을 안 봐서 미확인(문서상 좌표 필드 없음)

## PRD 반영 목록 (사람이 PRD에 옮길 것)
- 3장 범위 밖 — 시연·서비스 지역 울산만: 머리 띠 "울산 지역" 칩, 입력칸 placeholder "울산 우리 집 도로명 주소", `ui.empty.reason`·`ui.map.startHint` 문구(앞 문장 = `addressUlsanOnly`)
- 9.4.1 지도 — 울산 밖 덮개(#f3f6fb, 불투명도 rules.json `ui.map.mask.opacity` 0.92)·울산 경계선(#6d28d9 2px 0.8). 그리는 순서: 지도·거리 링 < 덮개 < 경계선 < 부채꼴·사업장·우리 집·이름표. 경계를 못 받으면 울산 범위 상자(`ui.map.ulsanBox`) 덮개. 출처 줄 "행정 경계: 브이월드(공간정보 오픈플랫폼)"(약관 제13조 ⑧). 그림만 — 판정 입력 아님
- 10.2.8 브이월드 — 앱 실행 때 광역시도 경계(LT_C_ADSIDO_INFO, POINT(경도 위도)) 1회 조회, 메모리에서만 50m 단순화·0.05km² 미만 조각 버림. 이름 포함 검사("울산"). 저장 금지(약관 제19조 ④·⑥), 실패·키 없음 → 상자 덮개
- 13장 — 지도 이동 한도: 최대 축소 수준 `ui.map.maxLevel` 10, 중심이 울산 범위 상자 밖이면 `dragend`·`zoom_changed` 때 상자 안 가장 가까운 점으로 되돌림

## 미룬 것
- (발표 뒤, 사람 결정 12/13) 바다 쪽으로 끌면 중심이 상자 모서리에서 멈춰 화면 3/4가 빈 덮개 — 되돌림 기준(상자 크기·화면 크기 반영)을 발표 뒤에 다시 정함
- 1단계 검토(AGENTS 5-1 reviewer·Codex)는 2단계 끝난 뒤 두 단계를 함께 함(발표 일정상 1단계 먼저 커밋)

## 다음 할 일
- reviewer 재확인(반영 부분만) → 사람 `--accept-rules` → `node scripts/check.mjs` → 커밋 `UI-7 울산 밖 지도 가리기·울산 지역 안내`
- PRD 반영 목록을 PRD에 옮기기(사람)
