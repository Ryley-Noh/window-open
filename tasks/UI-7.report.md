# UI-7 작업 보고 — 울산 밖 지도 가리기 · 울산 지역 안내

- **날짜**: 2026-12-11
- **상태**: 1단계(울산 지역 안내 문구·칩) 끝 — 사람 화면 확인·`--accept-rules` 완료, 커밋 대기. 2단계(지도 덮개)는 1단계 커밋 뒤 시작 — Claude Code, 12/13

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
- `docs/api-facts.md` 11.1절 — 공식 문서로 확인한 레이어·필드(📄). 실제 응답 항목은 ❓
- 프로브 ③ 실제 호출(사람 실행, 12/11) — 성공. 결과는 `docs/api-facts.md` 11.1절(✅). 울산 이름 값과 조각·꼭짓점 수는 아직 ❓
- **1단계 — 울산 지역 안내(12/13, 사람 요청: 발표 전 문구 먼저 따로 커밋)**
  - `tests/unit/ui7.test.mjs` UI7-TEXT 4개 먼저 작성 → 실패 확인 → 구현 후 통과
  - `config/rules.json` — `ui.empty.reason` "울산 지역 주소를 고르면 지금 창문을 열어도 될지 알려 드려요", `ui.map.startHint` "지금은 울산 지역만 볼 수 있어요. 주소를 넣으면 우리 집 기준으로 보여 드려요"(앞 문장 = `addressUlsanOnly`). 덮개 숫자(`mask`·`maxLevel`·`ulsanBox`)는 2단계에서 따로 넣음
  - `index.html` — 로고 옆 "울산 지역" 칩(`.region-chip`), 입력칸 placeholder "울산 우리 집 도로명 주소 (예: 삼산로 274)". 칩 문구는 placeholder처럼 `index.html`에 바로 씀(rules.json 새 키 없음)
  - `css/style.css` — `.region-chip`(바탕 #ede9fe, 글자 #4c1d95, 0.75rem). 머리 띠가 flex-wrap이라 좁은 화면에서 줄바꿈
  - `tests/unit/ui6.test.mjs` — 문구가 바뀐 기대값 3곳만(empty.reason·startHint·placeholder)
  - 사람 확인(12/13): Live Server에서 칩·placeholder·empty.reason·startHint, 360px 가로 스크롤 없음. `--accept-rules` 완료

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

## 미룬 것
- 1단계 검토(AGENTS 5-1 reviewer·Codex)는 2단계 끝난 뒤 두 단계를 함께 함(발표 일정상 1단계 먼저 커밋)

## 다음 할 일
- 사람: 1단계 커밋(`docs/api-facts.md`·`tools/vworld-probe.html`은 2단계 커밋에 담음)
- 1단계 커밋 뒤 2단계: UI7-MASK·CLAMP·VW·STORE 테스트 먼저 → rules.json 덮개 숫자(사람 `--accept-rules`) → `sites.js`·`vworld.js`·`map.js`·`main.js`
