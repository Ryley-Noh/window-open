# F-28UI 작업 보고

- **날짜**: 2026-12-04
- **상태**: 진행 중 — 검토 반영·재확인 끝(막음 0), 사람 `--accept-rules`·화면 재확인 대기 (Claude Code, 12/04)

## 0단계 — 2023 (나)·v0.6 구분력 5.216 = 합산 (나)·v0.4 5.216 일치 확인

**결론: 우연이다(버그 아님).** 두 표는 시간 수·등급별 칸이 모두 다른 별개의 표이고, 반올림 전 값이 5.21643 / 5.21552로 달라 소수 넷째 자리에서 갈린다.

| 표 | n | 높음 n / 상위10% | 보통 n / 상위10% | 낮음 n / 상위10% | 구분력(반올림 전) | 저장값 |
|---|---:|---:|---:|---:|---:|---:|
| 2023 (나)·v0.6 | 79,010 | 39,752 / 6,284 | 14,806 / 939 | 24,452 / 741 | 5.2164299 | 5.216 |
| 2023 (나)·v0.4 | 79,010 | 39,493 / 6,247 | 14,765 / 958 | 24,752 / 759 | 5.1584580 | 5.158 |
| 합산 (나)·v0.4 | 298,584 | 150,671 / 23,705 | 54,628 / 3,331 | 93,285 / 2,814 | 5.2155248 | 5.216 |

근거
- **원자료 다시 세기 (Codex, 읽기 전용)**: `node tools/run-validation.mjs --batch L --api tools/data/api-20261202`를 `--write` 없이 다시 돌림(임시 폴더 생성 권한 문제로 `--out` 저장 단계는 실패했고, 같은 입력을 메모리에서 다시 계산함). 위 세 표가 `data/validation-L.json`과 모두 일치. 저장소 파일 변경 없음(`git status` 확인).
- **코드 (`tools/lib/validate-core.js`)**: 연도 = 구간 시작 기준(713행), `yearHours[y][run.id]`에 실행 ID 그대로 저장(715행), 같은 ID로 `pooledYear[y][id]` 병합(753–756행), 같은 ID로 출력(845–850행). 연도·표 ID가 섞일 경로 없음.
- **산술 대조 (Claude)**: 연도별 4개 해의 등급별 시간 수 합 = 합산 시간 수(예: (나)·v0.4 높음 39,493+44,345+43,955+22,878 = 150,671). 상위 10% 칸의 합은 합산과 다름 — 연도별은 그 해 측정소 P90을 쓰기 때문(결정 K ①), 설계대로.
- **F-28c 대조**: `E 30° · D 5/10/10km · G 6/3` 행의 연도별 5.22 / 5.86 / 5.11 / 5.72 = `pooledYearly[*]["b-v0.6"]` 5.216 / 5.859 / 5.106 / 5.724. 일치.

→ VIEW-5 연도별 값은 저장값 그대로 쓴다: **5.2 / 5.9 / 5.1 / 5.7** (소수 첫째 자리).

## 계획 (12/4 사람 승인)

### 바꿀 파일
| 파일 | 내용 |
|---|---|
| `tests/unit/validationView.test.mjs` (새로) | VIEW-1~6 먼저 작성 → 실패 확인 |
| `js/core/validationView.js` (새로, 순수) | `buildValidationView(json, { station })`, `roseGeometry(cpfBins, peak, bearings, size)`. DOM·fetch 없음, 같은 폴더 외 import 없음 |
| `js/ui/validation.js` (새로) | `data/validation-L.json`·`validation-R.json`·`config/rules.json`을 읽어 `validationView` 결과만 그림. 숫자 계산 없음 |
| `validation.html` (새로) | S6 페이지. 스타일은 기존 `css/style.css`를 그대로 링크하고, 이 페이지 전용 규칙(장미·표)은 `css/style.css` 끝에 `/* F-28UI 검증 화면 */` 구획으로 추가 |
| `index.html` | 링크 2곳(시작 영역, 결과 근거 표 아래) "이 판정 규칙, 실제로 맞았을까? →" |
| `css/style.css` | 위 구획 추가(기존 규칙은 건드리지 않음) |
| `config/rules.json` | **사람이 넣음**(아래 문구 초안). 허가하면 에이전트가 넣고 diff 제시 → 사람 `--accept-rules` |

데이터 파일(`data/validation*.json`)은 읽기만 한다. 런타임 API 호출 없음(정적 JSON `fetch`만 — `js/ui/`에서, `js/util/http.js` 경유 여부는 아래 결정 필요).

### 화면용 값(`buildValidationView`) 모양 초안
- `conclusion`: `conclusion.text` 그대로, `headline`: `batch.headline`
- `pooled`: `pooled["b-v0.6"].all` → 행 3개 `{ grade, hours: "151,475", share: "15.7%" }`, `discrimination: "5.3"`, `orderHolds`
- `compare`: `{ v04: "5.2", v06: "5.3" }` (`pooled["b-v0.4"]`·`["b-v0.6"]`)
- `stations`: 목록 순서 그대로(기본 선택 = 첫 번째 `부곡동(울산)`), 선택 측정소의 (나)·v0.6 표 3행 + 구분력 + 판단 불가 이유(`conclusion.undetermined`), 빈 칸 "—"
- `yearly`: 2023~2026 `pooledYearly[y].tables["b-v0.6"].all.discrimination` 소수 첫째 자리(0단계 결과 반영)
- `reference`: `validation-R.json`의 `conclusion.text`("…비교 불가")
- `limits`: `"상관관계이며 원인을 뜻하지 않습니다"` 맨 위 + `limitTexts`
- `source`: 에어코리아 최종확정, 기상청 ASOS(지점 152), `generatedAt` KST

### `roseGeometry` 약속
- 각도 → 화면: x = c + r·sin θ, y = c − r·cos θ (0° = 위/북, 90° = 오른쪽/동, 시계 방향)
- 부채꼴 폭 = `binDeg`(22.5°, 입력에서 받음 — 새 숫자 없음), 반지름 = CPF / 최대 CPF × 최대 반지름
- CPF 0 → 반지름 0 경로, null → `{ empty: true }`(회색 테두리만), 봉우리 구간 `peak: true`
- 바늘: 사업장마다 `deg` 방향, 길이 일정(최대 반지름), 거리·이름은 쓰지 않음(익명)

### 테스트 (먼저 쓰고 실패 확인)
- VIEW-1 결론·합산 3행(151,475 / 55,119 / 91,990, 15.7% / 6.0% / 3.0%)·구분력 5.3·순서 지켜짐
- VIEW-2 덕신리 3행·구분력 2.8, 부곡동 → "'낮음' 0시간", 빈 칸 "—"
- VIEW-3 반올림·표기(비율 소수 첫째 %, 구분력 소수 첫째, 천 단위 쉼표)
- VIEW-4 `roseGeometry`: 0° 위, 90° 오른쪽, CPF 0·null, 최대 CPF = 반지름 끝, 바늘 각도
- VIEW-5 연도별 4개(0단계 결과 반영)
- VIEW-6 R 결론 = "비교 불가", `weak` 판단 없음

### 화면 문구 초안 (`config/rules.json`에 사람이 넣을 것)
- 제목: "이 판정 규칙, 실제로 맞았을까?"
- 링크(메인 2곳): "이 판정 규칙, 실제로 맞았을까? →"
- 합산 표 머리글: "판정 등급" | "시간 수" | "SO₂ 상위 10% 비율"
- 구분력 문장: "구분력 {d}배(높음 ÷ 낮음) · 순서 {지켜짐|안 지켜짐}"
- 비교 한 줄: "허용각 기본값(v0.4) {a}배 → 안정도 반영(v0.6) {b}배"
- 측정소 고르기 제목: "측정소별로 보기"
- 장미 제목: "SO₂가 높았던 시간의 바람 방향(CPF)" / 범례: "막대 길이 = 그 방향 바람일 때 SO₂ 상위 10% 비율 · 회색 테두리 = 표본 부족 · 선 = 반경 10km 안 사업장 방향"
- 장미 표 머리글: "방위" | "표본 수(시간)" | "CPF"
- 연도별 제목: "해마다 같았을까?" / 칸: "2023" "2024" "2025" "2026(상반기)"
- 보조 자료 제목: "실시간 자료(최근 90일)"
- 한계 제목: "이 결과의 한계" / 첫 줄: "상관관계이며 원인을 뜻하지 않습니다"
- 출처: "출처: 에어코리아 최종확정 측정자료 · 기상청 ASOS(울산, 지점 152) · 결과 생성 {KST}"

## 한 일
- 카드·`data/validation-L.json` 구조 확인
- 0단계: 원자료로 다시 세기·코드 확인 → 우연으로 결론 (Codex)
- 0단계: 산술 대조·F-28c 값 대조
- `tests/unit/validationView.test.mjs` (새로): VIEW-1~6 + 출처·시각 1개, 9개. 빈 함수 파일로 9개 실패 확인 후 구현
  - 장미 아래 표(방위·표본 수·CPF·봉우리)도 core에서 받도록 VIEW-2에 단언을 더함 → 실패 확인 → 구현. 이때 덕신리 0° 기대값을 부곡동 값으로 잘못 적어 실제 데이터 값(1,215시간·3.1%)으로 고침(제 입력 실수, PRD 기대값 아님)
- `js/core/validationView.js` (새로, 순수): `buildValidationView(json, { station, reference })`, `roseGeometry(cpfBins, peak, bearings, size)`, 표기 함수 `formatShare`·`formatRatio`·`formatHours`. 검증 값은 다시 계산하지 않고 파일 값을 반올림·표기만 함
  - 카드 모양에서 늘어난 것: 옵션 `reference`(R 결론 문장), 결과에 `station.rose.table`(장미 표), `radiusKm`(범례 "반경 {km}km"를 `method.radiusKm`에서), `generatedAtKst`
  - 봉우리 범위가 북쪽을 넘는 경우(예: 337.5°~22.5°)도 처리
- `js/ui/validation.js` (새로): `getJSON`(http.js)으로 L·R·rules.json을 `Promise.allSettled`로 읽고 그리기만. R을 못 읽으면 보조 자료 칸만 숨김, L·rules를 못 읽으면 실패 문구. 측정소 고르기 = `<select>`(기본 목록 첫 번째 부곡동). 장미 SVG: 테두리 원 2개, 바늘(방위만, 익명), 부채꼴(봉우리는 진한 색 + 굵은 테두리), 표본 부족은 회색 점선 테두리, 북·동·남·서 글자. `cards.js`의 `el`은 내보내지 않아 같은 도우미를 파일 안에 둠(`cards.js`는 범위 밖)
- `validation.html` (새로): 빈 칸(섹션 8개)만 두고 JS가 채움. 불러오는 중·실패 문구는 설정을 읽기 전에 보여야 해서 HTML에 고정
- `css/style.css`: 끝에 `/* F-28UI 검증 화면 */` 구획 추가(기존 규칙 변경 없음)
- `index.html`: 링크 2곳(시작 영역 맨 아래, 결과의 근거 표 아래 `#result` 안). `main.js`는 범위 밖이라 문구를 HTML에 고정으로 넣음(`text.validation.link`와 같은 문장)
- `config/rules.json`: `text.validation` 문구 추가 + `basis.text` 한 줄 보강 (사람 승인 12/4). diff는 아래

### `config/rules.json` diff (사람 `--accept-rules` 필요)
```diff
-    "addressNotFound": "그 주소를 찾지 못했어요. 도로명과 건물번호를 확인해 주세요."
+    "addressNotFound": "그 주소를 찾지 못했어요. 도로명과 건물번호를 확인해 주세요.",
+    "validation": {
+      "title": "이 판정 규칙, 실제로 맞았을까?",
+      "link": "이 판정 규칙, 실제로 맞았을까? →",
+      "back": "← 창문 열래? 말래?로 돌아가기",
+      "loadFailed": "검증 결과 파일을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.",
+      "pooledTitle": "모든 측정소 합산",
+      "colGrade": "판정 등급",
+      "colHours": "시간 수",
+      "colShare": "SO₂ 상위 10% 비율",
+      "discrimination": "구분력 {d}배(높음 ÷ 낮음) · 순서 {order}",
+      "orderHeld": "지켜짐",
+      "orderNotHeld": "안 지켜짐",
+      "orderUnknown": "판단 불가",
+      "compare": "허용각 기본값(v0.4) {a}배 → 안정도 반영(v0.6) {b}배",
+      "stationTitle": "측정소별로 보기",
+      "stationPick": "측정소",
+      "undetermined": "판단 불가: {reason}",
+      "roseTitle": "SO₂가 높았던 시간의 바람 방향(CPF)",
+      "roseLegend": "막대 길이 = 그 방향 바람일 때 SO₂ 상위 10% 비율 · 회색 테두리 = 표본 부족 · 선 = 반경 {km}km 안 사업장 방향",
+      "roseTableSummary": "그림 내용을 표로 보기",
+      "colDir": "방위",
+      "colN": "표본 수(시간)",
+      "colCpf": "CPF",
+      "peakMark": "봉우리",
+      "dirNames": ["북", "북북동", "북동", "동북동", "동", "동남동", "남동", "남남동", "남", "남남서", "남서", "서남서", "서", "서북서", "북서", "북북서"],
+      "yearlyTitle": "해마다 같았을까?",
+      "yearPartial": "{year}(상반기)",
+      "yearlyCorner": "연도",
+      "yearlyRowRatio": "합산 구분력",
+      "yearlyRowOrder": "순서",
+      "yearlyCell": "{d}배",
+      "referenceTitle": "실시간 자료(최근 90일)",
+      "limitsTitle": "이 결과의 한계",
+      "limitsFirst": "상관관계이며 원인을 뜻하지 않습니다",
+      "source": "출처: 에어코리아 최종확정 측정자료 · 기상청 ASOS(울산, 지점 152) · 결과 생성 {time}"
+    }
   },
 ...
   "basis": {
-    "text": "PRD 8.4·8.4.1·8.5·6장 예외 흐름 문구 (Q-3 결정, v0.8.1) — 판정 임계값 아님",
+    "text": "PRD 8.4·8.4.1·8.5·6장 예외 흐름 문구 (Q-3 결정, v0.8.1) · text.validation = S6 검증 결과 화면 문구(F-28UI, 사람 승인 12/4) — 판정 임계값 아님",
```
초안과 달라진 점: 화면을 그리며 필요해진 키를 더함(`back`, `loadFailed`, `pooledTitle`, `orderHeld/NotHeld/Unknown`, `stationPick`, `undetermined`, `peakMark`, `dirNames`, `yearly*`). 범례의 "10km"는 `{km}`으로 바꾸고 검증 파일 `method.radiusKm`에서 채움. 연도별 칸 "2026(상반기)"은 `yearPartial` 틀 + core의 `partial`(기간 끝 달이 12월이 아님)로 만듦.

## 테스트
- `node scripts/check.mjs` 결과: 단위 테스트 통과 262 / 건너뜀 0 / 할 일 5 / 실패 0. 하네스 검사는 **1개 실패 — `config/rules.json 변경 감지`(사람 `--accept-rules` 대기, 예상된 것)**. 경고 2개(카카오 키 도메인 제한, 위치 확보 88%)는 전부터 있던 것
- 새로 통과: VIEW-1, VIEW-2(2개), VIEW-3, VIEW-4(2개), VIEW-5, VIEW-6, 출처·시각
- 추가 확인: `validation.html`·검증 결과 문장(결론·한계·R 결론)에 금칙어 없음(`check.mjs` 금칙어 검사 대상 밖이라 따로 확인), `node --check js/ui/validation.js` 통과. **브라우저에서는 아직 열어 보지 않음**

## 검토 (AGENTS 5-1)
- 사람 확인 이후 `node scripts/check.mjs`: **모두 통과**(단위 테스트 262 통과 / 실패 0 / 할 일 5, rules.json 변경 감지 통과). 경고 2개는 전부터 있던 것
- 1차 Claude reviewer: 막음 0 / 고칠 것 2 / 참고 10
- 2차 Codex(읽기 전용): 막음 0 / 고칠 것 2 / 참고 5. 파일 수정 없음, `js/config.js` 읽지 않음, rules.lock = rules.json SHA-256 확인

### 막음 — 0건 (두 검토 모두)

### 고칠 것
- **G1. 장미에서 바늘이 부채꼴에 가려짐** (reviewer·Codex 같은 지적) — `js/ui/validation.js:64-68`(바늘을 먼저, 불투명한 부채꼴을 나중에 그림), `css/style.css` `.rose-needle`(0.6px·투명도 0.35)
  - 덕신리 90° 칸은 CPF가 가장 커서 r = R이고, 그 칸의 바늘 7개가 모두 안 보임. 봉우리 범위 안 바늘은 13개. PRD F-28 "산단 방위 바늘 겹침"의 핵심 장면
  - 바늘·표본 부족 점선(#9ca3af, 흰 바탕에서 약 2.5:1)이 그래픽 대비 3:1(WCAG 1.4.11)에 못 미칠 수 있음
  - 고칠 방향: 바늘을 부채꼴 위에 그리기(또는 부채꼴 반투명), 바늘 굵기·대비 올리기, 점선 색 진하게. 숫자 계산 변경 없음(UI·CSS만)
- **G2. PRD 8.6 한계 15가 화면에 없음** (reviewer) — 화면 한계 목록은 `limitTexts`(데이터 파일, 읽기만)를 그대로 씀. 측정소 위치 근사(덕신리 725m), 거리 구간을 "결과를 본 뒤 고름", 다른 지역·해로 검증 안 함이 빠져 있음. 화면의 5.3은 v0.8.2 거리 구간으로 계산한 값
  - 고칠 방향: `text.validation`에 한계 15 문구를 더해 `limitTexts` 앞(또는 뒤)에 붙임 → `config/rules.json` 변경이라 **사람 승인·`--accept-rules` 필요**. 문구 초안: "측정소 위치는 근사값이에요(덕신리 좌표가 725m 달라지면 1차 구분력 1.95 → 1.78). 거리 구간(5/10km)은 같은 자료 안에서 결과를 보고 고른 것이며, 다른 지역·다른 해로 검증하지 않았어요."
- **G3. 부채꼴이 1개면(binDeg 360) 경로가 깨짐** (Codex; reviewer는 참고로 같은 내용) — `js/core/validationView.js:133-139`. 실제 데이터는 16방위라 생기지 않음 → 참고로 낮출지 사람이 정함. 고친다면 360°면 원 두 반쪽으로 그리고 VIEW-4에 경우 1개 추가

### 참고 (반영 여부는 사람 결정)
- R1 "상관관계이며 원인을 뜻하지 않습니다"가 7번째 칸(한계)에만 있음. PRD 9.2 와이어프레임은 합산 표 바로 아래 → 합산 카드에도 한 번 더 둘지 (reviewer)
- R2 `limitTexts`에 "상관관계…(PRD 8.6 한계 14)."가 이미 있어 비슷한 문장이 두 번 나오고, "PRD 8.6"·"결정 K"·"(가)/(나)" 같은 내부 기호가 화면에 보임 — 데이터 문장이라 이 카드 범위 밖 (reviewer)
- R3 결론 문장은 "합산 구분력 5.31", 합산 줄은 "5.3배" — 카드가 둘 다 "그대로"를 요구해서 생긴 차이 (reviewer)
- R4 판단 불가 측정소에서 "구분력 —배(높음 ÷ 낮음) · 순서 판단 불가"의 "—배"가 어색함 → 판단 불가면 구분력 줄 대신 안내 줄만 보이기 (reviewer)
- R5 장미 범례에 봉우리 설명이 없음(표에는 "▲ 봉우리" 글자 있음) (reviewer)
- R6 장미 표에 바늘 정보(방위별 사업장 수)가 없음 — 카드가 정한 열은 지킴 (reviewer)
- R7 장미 표·연도별 표에 caption 없음, SVG aria-label에 측정소 이름 없음, `aria-live`가 표 16행·SVG 영역 전체에 걸려 읽는 양이 많음 → 측정소 이름 한 줄만 알리기 (reviewer)
- R8 `yearPartial` "(상반기)"는 고정인데 core `partial`은 "끝 달이 12월이 아니면" 참 — 지금 데이터(2026-06)에서만 맞음 (reviewer)
- R9 링크·제목·불러오기 문구가 HTML에 고정(이유: `main.js` 범위 밖, 설정 읽기 전 표시) (reviewer)
- R10 VIEW-4가 arc 경로 모양(sweep-flag)을 시험하지 않음 — reviewer가 손으로 확인: 0° 칸 `A… 0 0 1`, 시계 방향 맞음 (reviewer)
- R11 표기 함수는 음수를 값으로 표시(`formatShare(-1)` → "-100.0%"), `roseGeometry`는 CPF 문자열·NaN을 결측으로 처리하지 않음 — 실제 데이터엔 없음 (Codex)

### 두 검토가 문제 없다고 본 것
- 숫자 표기·빈 칸·판단 불가, UI가 직접 계산하지 않음, 장미 방향(0°=위·90°=오른쪽·시계 방향)·봉우리 북쪽 넘김·CPF 0/null, 바늘 익명, VIEW 기대값 = 카드·데이터, core 순수성, 런타임 외부 호출 없음(http.js·allSettled), 기본 측정소 = 첫 번째, R은 결론 문장만, 금칙어 0, XSS(`textContent`만, `innerHTML` 없음), 카드 범위 안 파일만 바뀜

### 반영 (12/4 사람 결정)
- **G1 반영**: 바늘을 부채꼴 위에 그림(`js/ui/validation.js` roseSvg), `.rose-needle` #111827·1.2px·투명도 없음, `.rose-empty` var(--muted) #4b5563·1.5px 점선 (`css/style.css`)
- **G2+R2 반영**: 화면 한계 목록을 `limitTexts` 대신 `config/rules.json` `text.validation.limits`(사람 승인 7개)로 바꿈. `limitsFirst` 삭제(1번과 겹침). `validationView.js` 결과에서 `limits` 뺌
  - 테스트 먼저: "한계 목록" 테스트 추가(7개·첫 줄 상관관계·725m·사후 선택·`limitsFirst` 없음·view에 `limits` 없음) → 실패 확인 → 반영 → 통과. 이전의 "한계 목록은 파일 그대로" 단언(제가 쓴 것, 카드 VIEW 아님)은 결정이 바뀌어 뺌
- **R1 반영**: 합산 카드 맨 아래 "ⓘ 상관관계이며 원인을 뜻하지 않습니다."(한계 1번 문구를 그대로 씀)
- **R4 반영**: 판단 불가 측정소는 구분력 줄 대신 "판단 불가: …" 안내만
- **R5 반영**: `roseLegend`에 봉우리 설명 추가, 색 이름도 CSS와 맞춤("회색 점선", "검은 선")
- **R7 반영**: 장미 표·연도별 표 sr-only caption, SVG aria-label 앞에 측정소 이름, `aria-live`는 측정소 이름 한 줄(`role="status"`)에만
- **G3**: 참고로 낮춤(반영 안 함)
- `node scripts/check.mjs`: 단위 테스트 263 통과 / 실패 0 / 할 일 5. 하네스 1개 실패 = `config/rules.json 변경 감지`(사람 `--accept-rules` 대기, 예상됨)

### 반영 뒤 reviewer 재확인 (바뀐 부분만)
- 막음 0 / 고칠 것 0 / 참고 3
- 결정대로 반영됨, 7개 문구는 승인 문구와 글자 그대로(NFC 포함), `limitsFirst` 흔적 없음, 금칙어 0
- 대비(계산값): 바늘 #111827 — 봉우리 칸 #2563eb 위 3.43:1, 일반 칸 #93c5fd 위 9.84:1, 흰 17.74:1 / 점선 #4b5563 흰 7.56:1 → 모두 3:1 이상
- N1 `text.validation.limits`가 없는 설정이면 `render`가 도중에 멈춰 "불러오는 중"에 머묾(`validation.js` `t.limits[0]`·`t.limits.map`). 지금 rules.json·테스트로는 생기지 않음 → 사람 결정(아래)
- N2 봉우리 칸 위 바늘 3.4:1은 기준 통과지만 여유가 적고, 봉우리 테두리(#1e3a8a)와 겹치는 짧은 구간은 구분이 어려움 → 사람 결정(아래)
- N3 CSS 주석에 가장 낮은 대비 값(봉우리 칸 3.4:1)이 없음 → **반영**(주석만 보강, 동작 변경 없음)

## 커밋할 파일 (사람이 커밋: `F-28UI 판정 규칙 검증 결과 화면(S6)`)
- 새로: `js/core/validationView.js`, `js/ui/validation.js`, `validation.html`, `tests/unit/validationView.test.mjs`, `tasks/F-28UI.report.md`
- 수정: `config/rules.json`, `config/rules.lock`, `css/style.css`, `index.html`
- (`tasks/F-28UI.md`는 처음에 스테이징만 돼 있었고 지금은 `git status`에 나오지 않음 — 이미 커밋된 것으로 보임)
- 넣지 않음: `js/config.js`, `tools/data/` (변경 없음)
- **커밋 조건**: 막음 0은 충족. 다만 G1~G3를 반영하면 그 뒤 reviewer 재확인 후 커밋

## 결정 필요 (사람이 답할 것)
- [x] 계획 승인 (12/4)
- [x] 화면 문구: 에이전트가 넣고 diff 제시 (12/4) → 위 diff 확인 후 `node scripts/check.mjs --accept-rules`
- [x] 정적 JSON 읽기: `http.js` 경유 (12/4)
- [x] 화면 확인 1차: 모두 정상 (12/4, 사람)
- [x] `--accept-rules` 1차 (12/4, 사람)
- [x] 검토 반영: G1·G2(+R2)·R1·R4·R5·R7 반영, G3 참고로 낮춤, 나머지 R 미룸 (12/4, 사람)
- [ ] `config/rules.json` 반영분(`limits` 7개, `limitsFirst` 삭제, `roseLegend`, basis.text) diff 확인 후 `node scripts/check.mjs --accept-rules`
- [ ] 화면 재확인: 장미 바늘이 봉우리 칸 위에 보이는지, 합산 카드 맨 아래 상관관계 줄, 한계 7개, 부곡동·여천동에서 구분력 줄 없이 안내만, 범례 봉우리 설명
- [ ] N1 `limits` 없는 설정 방어 — 추천: 이번엔 안 함(rules.json은 사람만 바꾸고 테스트가 7개를 지킴), 미룬 것에
- [ ] N2 바늘 흰 외곽선(halo) — 추천: 화면 재확인 때 봉우리 칸 바늘이 잘 보이면 안 함

## 미룬 것 (리뷰 지적, 나중에 할 일)
- G3 부채꼴 1개(binDeg 360)면 경로가 깨짐 — 실제 데이터는 16방위 고정. 다른 검증 자료를 붙일 때
- R2 `limitTexts`의 내부 기호·중복 문장 — 화면은 이제 `text.validation.limits`를 써서 화면 문제는 사라짐. 데이터 파일 문구 정리는 F-28 계열에서(사람이 범위 정함)
- R3 결론 "합산 구분력 5.31" vs 합산 줄 "5.3배" — 카드가 둘 다 "그대로"를 요구. 결론 문장을 바꾸려면 검증 결과 파일(F-28 계열)
- R6 장미 표에 방위별 사업장 수(바늘) 열 — 다음 S6 카드에서
- R8 `yearPartial` "(상반기)" 고정 — 검증 기간이 바뀔 때(core `partial` → 끝 달 표기로)
- R9 링크·제목·불러오기 문구가 HTML에 고정 — `main.js`를 고치는 카드에서 링크 문구를 rules.json으로
- R10 VIEW-4에 arc 경로 모양(sweep-flag) 단언 추가 — 다음에 roseGeometry를 고칠 때
- R11 표기 함수의 음수·CPF 문자열/NaN 결측 처리 — 실제 데이터엔 없음. 입력 형식이 바뀔 때
- N1 `text.validation.limits`가 없는 설정 방어(사람이 "안 함"으로 정하면) — rules.json 구조를 바꿀 때

## 다음 할 일
- 사람: rules.json diff 확인 → `--accept-rules` → `node scripts/check.mjs` 모두 통과 확인 → 화면 재확인 → N1·N2 결정 → 커밋 `F-28UI 판정 규칙 검증 결과 화면(S6)`
