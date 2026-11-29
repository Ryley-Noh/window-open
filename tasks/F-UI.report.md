# F-UI 작업 보고

- **날짜**: 2026-11-29
- **상태**: 진행 중 — 코드 작성 완료, `check.mjs` 통과, 카카오 키 반영, reviewer 검토 "막음" 0건 / 브라우저 확인(Live Server 360px·PC) 남음

## reviewer 검토 결과 (2026-11-29)
- **반드시 고침(막음): 0건** → 코드 수정 없음
- reviewer가 다시 확인한 것:
  - `check.mjs` 모두 통과
  - 데모 3개 점수·대표점을 `judge()`로 다시 계산해 일치 확인
  - 세 데모의 `decideWindowAdvice` 결과가 W-4 / W-0 / W-2
  - 화면 코드에 φ 숫자 없음, `innerHTML` 없음, 금칙어 없음, 핀 없음
  - 안내 카드 순서와 측정된 값·추정 카드 분리 정상
- 주의: `check.mjs`의 비밀값 검사는 git이 추적 중인 파일만 봄. 새 파일(index.html, data/fallback)은 reviewer가 따로 grep해서 민감정보 없음을 확인함. 커밋하면 카카오 키 **경고**(실패 아님)가 뜸

### 리뷰 반영 (2026-11-29, 사람 지시 — "고치면 좋음" 1~7 모두 + 참고 2건)
- 1 `js/ui/cards.js` 측정소 카드: `grade.js`의 `stationConfirmed`를 import해 안내 카드와 같은 기준으로 "측정소 값 확인 불가" 배지를 붙임. 응답이 없으면(`!ok`) 지금처럼 "불러오지 못했어요", 응답은 있는데 PM 등급이 비면 배지 + 등급표("—")를 같이 보여 줌
- 2 `js/main.js`: 요청 번호(`requestSeq`)를 두어, 마지막으로 누른 예시만 그림. `renderMap`에도 `isCurrent`를 넘겨 SDK를 기다리는 사이 다른 예시를 누르면 그리지 않음
- 3 `js/ui/map.js`: SDK 실패 시 `map = null`·`drawn = []`로 정리하고, 지도를 처음 만들 때 `mapEl.replaceChildren()`으로 대체 문구를 지움
- 4 `index.html`: 카카오 SDK `<script>`에 `defer`를 붙임(모듈 스크립트보다 먼저 실행되는 순서는 그대로)
- 5 `js/ui/cards.js`: 정온이면 근거 표 Δ 칸을 "—"로 표시(점수 내역은 judge 결과 그대로)
- 6 `js/core/rules.js`: `ALIGN_MATCH`·`ALIGN_ADJACENT`에 `export`만 붙임(사람 승인, 다른 줄은 그대로). `cards.js`의 `ALIGN_NAME` 키를 이 상수로 바꿈. 이제 rules.js 변경은 `export` 3줄(`ADJACENT_EXTRA_DEG` 포함)
- 7 `js/ui/map.js` 범례: "지금 바람이 불어오는 쪽(우리 집 기준 ±φ°) · 영향권·농도 예측 아님"에 받은 φ를 표시하고, 바람 화살표를 바람이 가는 쪽(VEC + 180°)으로 돌림
- 참고 `index.html` 하단: "사업장 A~D" → "사업장 A·B·D와 단지 C"(데모 라벨과 맞춤)
- 참고 `index.html`: 안내 카드의 `aria-live`를 뺌(알림은 `#status` 하나만 함)
- 화면 라벨·숫자는 사람 지시대로 그대로 둠
- `npm run check`: 모든 검사 통과, 단위 테스트 85 / 통과 57 / 실패 0(전과 같음). ui 모듈 import 정상

### 고치면 좋음 (reviewer 원문 — 위 "리뷰 반영"에서 모두 처리함)
1. `js/ui/cards.js` 측정소 카드 — 측정소 카드는 `!st.ok`로, 안내 카드는 `stationConfirmed`로 '확인 불가'를 판단함. 그래서 `ok:true`인데 PM2.5가 null이면 안내 카드에는 W-0 배지가 뜨지만 측정소 카드는 정상 카드처럼 보임 → `stationConfirmed`를 import해 같은 기준으로 맞춤(PRD 8.4.1, 13장)
2. `js/main.js` — 예시 버튼을 빠르게 연달아 누르면 늦게 온 응답이 마지막 결과를 덮어쓸 수 있음 → 요청 토큰을 두고 최신 요청만 그림
3. `js/ui/map.js` — SDK가 시간 초과된 뒤 다음 클릭에서 준비되면 대체 문구와 지도가 같이 보임 → 지도를 만들기 전에 `mapEl.replaceChildren()`
4. `index.html` — SDK `<script>`가 동기로 불러와져서 카카오가 느리면 페이지 전체가 늦어짐 → `defer` 추가(PRD 13장 독립 실패)
5. `js/ui/cards.js` Δ 칸 — 정온이면서 집이 도형 안이면 "구역 안 ()"으로 나옴 → 정온이면 Δ 칸을 "—"로(지금 데모에는 정온이 없음)
6. `js/ui/cards.js` `ALIGN_NAME {3, 1}` — rules.js의 점수 상수를 다시 적은 것 → `ALIGN_MATCH`·`ALIGN_ADJACENT`를 export(사람 승인 필요)하거나 judge 출력에 정렬 종류를 추가
7. `js/ui/map.js` 범례 — ±φ 값이 없고 바람 화살표가 늘 '↓' → `±{wind.phi}°`를 표시하고 화살표를 방향에 맞게 돌리거나 방향 없는 기호로 바꿈

### 참고
- `config/rules.json:39`에 `"footer"` 키가 한 줄에 두 번 붙어 있음(붙여넣기 실수로 보임. 값이 같아 동작은 같음). 사람이 고치면 `--accept-rules`를 다시 실행해야 함
- 데모 원 도형의 `origin: "demo"`는 check.mjs의 facilities 허용값(permit|kakao|manual|vworld)에 없음 → 실제 facilities.json으로 바꿀 때 맞춤
- 실제 연결 때 `judge()`가 상위 3곳만 돌려줘서, 지도 목록에 쓸 전체 사업장 점수가 없음 → judge 출력을 넓혀야 함(Q-22 범위)
- 9.5 면책 전문은 페이지 아래에 있고, 결과 위에는 짧은 면책 한 줄만 있음. 전문이 첫 화면에 보여야 한다고 해석하면 고칠 대상
- `index.html` 하단 문구는 "사업장 A~D"인데 데모 라벨은 "단지 C"
- 스크린리더가 같은 내용을 두 번 읽을 수 있음(안내 카드 `aria-live` + `#status`) → 안내 카드의 `aria-live`를 빼는 쪽 검토
- `body { overflow-x: hidden }`은 넘침을 숨기기만 하므로, 360px 확인할 때 잠시 끄고 보기
- reviewer도 브라우저로는 보지 못함(레이아웃·카카오맵 그리기·명도 대비 실측은 확인 전)

## 추가 반영 (2026-11-29, 사람 지시)
- `index.html`: 카카오 JavaScript 키를 SDK 주소에 넣음(브라우저에 공개되는 키, 등록 도메인 `http://localhost:5500`으로 제한). 커밋하면 `check.mjs`가 "카카오 키(도메인 제한 확인)" **경고**를 띄움 — 실패는 아님
- 데모 측정소 이름을 `tests/fixtures/airkorea_sido.sample.json`의 실제 이름으로 바꿈. 집 위치와 가까운 쪽으로 짝지음: W-4(삼산동 집) → **선암동**, W-0(신정동 집) → **신정동**, 높음(야음장생포동 집) → **여천동(울산)**. 점수는 이름과 상관없어서 그대로
- `js/ui/cards.js`: W-2~W-4(`badge = "stackWind"`)이면 `text.badges.stationOk` 배지를 하나 더 그림. `rules.json`에 이 키가 없으면 그 배지만 빠짐
- `rules.json` 초안(사람이 직접 추가 → `node scripts/check.mjs --accept-rules`): `text.badges`에 `"stationOk": "측정소 확인"`

## 사람이 정한 것 (2026-11-29, 계획 승인 시)
1. **인접 부채꼴 φ+30°**: ① 선택 — `js/core/rules.js`의 `ADJACENT_EXTRA_DEG`에 `export`만 붙이고 `map.js`가 import. rules.js의 다른 부분은 바꾸지 않음(`git diff`: 1줄)
2. **뷰 모델 필드 추가**(`judge()` 출력을 그대로 옮김): `facilities[].score.distance_km`, `facilities[].score.delta_deg`, `facilities[].top`(상위 3곳 여부). **방위 열은 뺌.** 관문 제외 사업장은 Δ 칸에 "제외(바람 방향 아님)"로 표시
3. **데모 파일**: `advice` 없이 `reasonKey`·`alert`를 둠 → `main.js`가 `decideWindowAdvice` + `rules.json` `text`로 `advice`를 만듦
4. **`precision`** = `"A"|"B"|"C"|"D"`. 위치 정확도 표시는 PRD 8.5 기준: A이고 r ≤ 0.2km면 "정확", A·B는 "대략 ±r km", C·D는 "구역", `score.inside`면 "구역 안"(구역은 `origin`에 따라 "구역(직접 작성)"/"구역(지적도 기준)")

## 한 일
- `js/core/rules.js`: `ADJACENT_EXTRA_DEG`에 `export`만 붙임(결정 1)
- `js/util/http.js` (새 파일): 최소 함수 `getJSON(url, { timeoutMs })` — 타임아웃만 있고, 재시도·캐시·오류 코드 변환은 api 작업 때
- `js/main.js` (새 파일): 예시 버튼 3개 → `rules.json` + 데모 JSON을 `Promise.allSettled`로 읽음 → `decideWindowAdvice`로 `advice`를 만들고 `{radius}`를 채움, `w1Reason(item, alert)` 함수를 만들어 `text`에 넣음(F-08 결정 C) → `ui/*` 호출
- `js/ui/cards.js` (새 파일, **F-08 3단계**):
  - 창문 안내 카드: 큰 글씨 → 배지(항상, `stackWind+noStation`은 2개로 나눔) → 작은 글씨 → footer 순서, W-0이면 [왜?](`w0Why`), W-1 + 판정 낮음이면 `w1LowNote`, `alert.unknown`이면 `alertUnknown`, `unlocated > 0`이면 `unlocatedNote`
  - 측정소 카드("측정된 값", 판정 카드와 분리)
  - 근거 표: φ 머리글(폴백이면 "기본값 · 안정도 미반영"), 제외 행은 회색, W-1이면 `w1TableNote`
  - 큰 글씨 앞 아이콘은 색과 모양을 함께 바꿈(○ 열기 / △ 짧게 / ✕ 닫기)
- `js/ui/map.js` (새 파일):
  - 집 표시, 3/7/10km 링, 사업장은 원·구역(핀 없음) + ○●◆▲■ 아이콘·이름·정확도, 대표점 ◦
  - 집 기준 부채꼴 1개(중심 `wind.vec`, 반각 `wind.phi`, 반경 `radius_km`, `geo.js` `destination`으로 호 16등분)를 그리고, 그 아래에 인접 구간(φ + `ADJACENT_EXTRA_DEG`, 불투명도 0.1)을 겹침. 정온이면 그리지 않음
  - 범례 "지금 바람이 불어오는 쪽 · 영향권·농도 예측 아님"
  - 지도에 그린 사업장 전체를 표로도 제공(`<details>`)
  - 카카오 SDK가 없거나 5초 안에 준비되지 않으면 "지도를 불러오지 못했어요" 문구를 띄우고 표는 그대로 보여 줌
- `index.html` (새 파일): S1(주소칸은 비활성 자리, 반경 10km 고정, 예시 버튼 3개) + S3(안내 카드 → 측정소 카드 → 지도 → 근거 표), 상단 짧은 면책 + 하단 9.5 전문, SDK `<script>`(카카오 JS 키 반영, `autoload=false`), 상태 알림 `aria-live`
- `css/style.css` (새 파일): 360px 1열(지도 50vh), 900px 이상이면 좌 지도 60%(3fr) / 우 카드 40%(2fr), 근거 표는 전체 폭. 표가 넓으면 표 안에서만 가로 스크롤됨
- `data/fallback/demo-w4.json`, `demo-w0.json`, `demo-high.json` (새 파일):
  - 가상 사업장 A~D. 점수·거리·Δ·대표점·순서는 **실제 `judge()` 결과를 옮긴 값**(저장소 밖 스크래치 스크립트로 생성, φ는 `legacyHalfAngle`)
  - 결과: W-4 → T 0 낮음 / W-0 → T 2 낮음(D 인접 1+1+0, 측정소 `ok:false`, 위치 미확인 1곳) / 높음 → T 8(A 3+3+2, B 3+3+1, C 3+2+0)

## 테스트
- `node scripts/check.mjs` 결과: 모든 검사 통과(facilities 형식 검사는 대상 없음으로 건너뜀). 단위 테스트는 전체 85 / 통과 57 / 건너뜀 18 / 할 일 10 / 실패 0 — 작업 전과 같음(이번 작업에서 새 T-x 없음)
- 브라우저 없이 확인한 것:
  - 데모 3개를 `decideWindowAdvice`에 넣은 결과 = W-4 "창문 열어도 좋아요" / W-0 "굴뚝 쪽 바람은 아니에요" + 배지 2개 / W-2 "지금은 닫아 두는 걸 권해요"
  - `precisionLabel`(정확 / 대략 ±r / 구역(직접 작성) / 구역 안), `levelStyle`(29.9→● · 30→◆ · 70→▲ · 100→■), `hourLabel`
  - ui 모듈 문법·import 정상
- **아직 안 함**: Live Server에서 360px·PC로 데모 3개 화면 확인, 360px에서 안내 카드가 스크롤 없이 보이는지 확인 → 키는 반영됨, 브라우저 확인만 남음

## 결정 필요 (사람이 답할 것)
- [x] **카카오 JavaScript 키** — 반영함(위 "추가 반영"). 카카오 개발자 콘솔에 `http://localhost:5500`이 등록됐는지는 사람이 확인. GitHub Pages 주소는 배포할 때 추가
- [x] **`badges.stationOk` 추가** — 사람이 `rules.json`에 넣고 lock도 갱신함(`check.mjs` 통과)
- [x] **reviewer "고치면 좋음" 1~7** — 모두 고침(6은 rules.js export 승인 받음)
- [ ] **화면 라벨·숫자** — 사람 지시로 그대로 둠(이 항목은 닫아도 됨)
- [ ] **화면 코드에 넣은 표시용 문구·숫자** — 창문 안내 문구가 아닌 라벨이라 코드에 둠. 이대로 둘지 확인 부탁:
  - 문구: "측정된 값 (○○ 측정소)", "측정소 값을 불러오지 못했어요.", "저장된 데이터(○시 기준)"(카드에 적힌 문구), 근거 표 머리글의 "연기 퍼짐"·"풍향 불확실성"·"기본값 · 안정도 미반영", 범례 문구
  - 숫자: 링 3/7/10km(카드), 0.2km(PRD 8.5), 100%(기준값 자체), 불투명도 0.25/0.1(PRD 9.4), 16등분(PRD 10.8)
  - 색 구간 30%·70%는 숫자를 쓰지 않고 `rules.js`의 `levelScore`를 따름
  - 관문 점수 이름은 `{3: '일치', 1: '인접'}`으로 돌려받은 점수 값을 이름으로 바꾸기만 함(관문을 다시 판단하지 않음)

## 미룬 것 (리뷰 지적, 나중에 할 일)
- **측정소 마커** — 뷰 모델 `station`에 좌표가 없어 지도에 그리지 않음. api(airkorea) 작업 때 `station.lat/lng`를 추가할지 결정
- **근거 표 hover/탭 → 지도 연결선·각도 호**(PRD 8.5 지도 연동) — 범위 밖, 다음 UI 작업
- "가깝지만 지금 바람이 그쪽에서 오지 않아요"(PRD 8.5) — '가까움' 기준이 PRD에 없어 넣지 않음
- 반경 선택(5/10/15km, F-03), 주소 검색(F-01), 상세 패널(S4), 계산식 펼치기 — 이번 카드 밖
- 바람 표시가 각도(°)뿐임. 16방위 이름("북서→남동")은 나중에
- W-1·정온 데모는 없음(카드는 3개만 요구). PRD 12.2 폴백 "W-1 상황 1종"은 F-19 때 추가

## 다음 할 일
- 사람: `rules.json` 39번째 줄 footer 중복 정리 → `--accept-rules`
- Live Server에서 360px·PC로 데모 3개 확인(높음 데모: 부채꼴 안의 A·B·C = 근거 표 "일치")
- 커밋(사람): `F-UI 화면 틀(저장 데이터 기반) + F-08 창문 안내 카드` — `js/core/rules.js`(export 3줄), `config/rules.json`·`rules.lock`도 같이 커밋
