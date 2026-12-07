# UI-2 작업 보고

- **날짜**: 2026-12-07
- **상태**: 완료(커밋 대기) — 사람 결정(12/7) 반영, 재확인 막음 0·고칠 것 0("참고"만). 남은 것: `--accept-rules`, Live Server 확인, 커밋. Claude Code, 12/07

## 한 일
- **0단계** `docs/api-facts.md` 1절 — "단위" 줄을 "단위·측정 주기"로: 기술문서 `open_api_기술문서_cleansys.docx`·포털 출력 항목 표에도 없음(12/7 사람·Claude 확인). **화면에 단위·평균 주기를 쓰지 않는다** — 패널 머리글 "항목", 측정 시각 "23:30 측정"만. 상태는 ❓ 그대로(문서에 없음)
- `tests/unit/ui2.test.mjs` (새 파일, 테스트 먼저 — 처음 실행 실패 2·건너뜀 14 확인) — UI2-ROWS 6 · UI2-WIND 3 · UI2-TOGGLE 2 · UI2-PANEL 3 · UI2-TEXT 2
- `js/ui/panel.js` (새 파일)
  - `panelRows(stacks)` — 항목마다 기준 대비가 가장 높은 배출구 값 한 줄(기준 대비가 없으면 값이 있는 첫 배출구), 값 없는 항목 제외, TMS 7종 순서, 고른 행의 측정 시각
  - `windSentence(f, wind, text)` — 판정 결과를 말로만: 정온 → 구역 안 → 제외 → 일치(`ALIGN_MATCH`) → 인접(`ALIGN_ADJACENT`). 관문 결과가 없으면 null(지어내지 않음)
  - `createPanelState({ open, close, restoreFocus })` — 열린 사업장 하나. `sync(id, opener)`는 표 ↔ 지도 선택을 따라감(같은 사업장 다시 → 닫힘, 포커스 그대로), `dismiss()`(×)·`onKey`(Esc)는 닫고 연 요소로 포커스
  - `renderMapInfo`(정보 상자: 이름 · 대략 위치 · 우리 집에서 거리 · 바람 문장), `renderPanel`(제목 h3 + × · 같은 줄 · "HH:MM 측정" · 표 [항목 · 배출 허용 기준 · 농도 · 기준 대비(막대 + 모양 + 글자 % + 구간 이름)] · "배출구 n개 중 항목마다 가장 높은 값" · 굴뚝 출구 농도 안내 · CleanSYS 링크 새 창 `rel="noopener"`). 자료 없음 / 가상 사업장 문구 따로
- `js/ui/map.js`
  - `mapLayers(detail)` 순수 함수 + `setMapDetail`·`mapDetail` — "지도 자세히" 꺼짐: 집·부채꼴·사업장(중립색 `#57534e`)만, 범례 3개(+ F-27 구역 안내 줄은 그대로). 켜짐: 거리 링·km 글자·인접 부채꼴·배출 수준 색 + 그 범례. 지도를 다시 그리지 않고 층만 붙였다 뗌, 상태는 다시 그려도 유지(메모리)
  - 사업장 도형: 마우스 올림 → 정보 상자, 누름 → 이름표와 같은 길(`onLabel`). 이름표 버튼: 마우스 올림·포커스 → 정보 상자, `aria-describedby="map-info"`. `onLabel(id, el)`로 누른 요소를 넘김
  - F-UI2 이름표·대표점·묶음·강조·포커스 코드는 그대로(이름표 글자색만 기본 화면에서 CSS로 중립색)
- `js/ui/cards.js` — `displayPct`(P% 내림 표시)를 main.js에서 옮겨 export(값·규칙 그대로) — 패널 표와 판정 `level_pct`가 같은 규칙
- `js/main.js`
  - `tmsView` — 판정에 쓴 같은 TMS 응답(`parseTms`)에서 배출구별 `stackCode`·`time`·항목별 `value`·`std`·`pct`만 `facility.tms`로 넘김(새 호출 없음, 민감 항목 없음)
  - 패널 연결: 표 버튼·지도 이름표·도형 → `panelState.sync(facilityLink.toggle/fromMap(...), 누른 요소)`, ×·Esc → 강조 해제 후 닫고 포커스 돌려줌(이름표가 다시 그려져 사라졌으면 그 사업장 이름표 → 표 버튼). 새 결과를 그리면 패널 닫힘. 지도 이름표·도형으로 열면 패널 제목으로 포커스(`PANEL_FOCUS_ON_OPEN = true`, `focusPanelTitle` — 좁은 화면에서 지도 아래 패널이 보이게 스크롤 허용), 표 버튼으로 열면 누른 버튼 유지(S4 A, 사람 결정 12/7)
  - "지도 자세히" 버튼 `aria-pressed`, 문구 `text.mapDetailToggle`
  - `showJudgeParts`가 `#map-list`도 숨김(결과 맨 아래로 옮겼으므로), UI-1 미룬 R12: `renderWindError`에서 `data-advice`·`data-rule` 지움
  - `displayPct`는 cards.js에서 import
- `index.html` — `.map-wrap`(지도 + `#map-info` 정보 상자 + `<aside id="fac-panel" aria-labelledby="fac-panel-title">`), 지도 아래 "지도 자세히" 버튼, `#map-list`를 근거 표 뒤(결과 맨 아래)로
- `css/style.css` — `--fac-neutral`, 지도 감싸개·정보 상자(왼쪽 아래, `pointer-events: none`)·패널(오른쪽 위, 둥근·그림자·손잡이 막대, `transform` 0.2s, `prefers-reduced-motion`이면 없음, 599px 이하 지도 아래로 붙음)·막대·토글 버튼
- `config/rules.json` — `text.mapDetailToggle`, `text.mapInfo.*`(match·adjacent·away·calm·inside·distance), `text.panel.*`(머리글·측정 시각·배출구 안내·자료 없음·가상 사업장·출구 농도 안내·원문 링크·닫기·caption·항목 이름 7종), `basis.text` 한 줄. **사람 `--accept-rules` 필요**
- S4 A 반영(사람 결정 12/7): `js/ui/cards.js` `fromMap`이 표 줄 강조만 하고 스크롤·표 버튼 포커스 안 함(`apply(false)`), `js/ui/map.js` 이름표 aria-label "— 자세히 보기", `tests/unit/link.test.mjs` LINK-1b mark 기대값 scroll false
- 고치지 않음: `core/*`, demo 파일, 새 API 호출 없음

### 카드와 다르게·더 한 것
- 바람 문장에 **"구역 안"** 하나 더(`text.mapInfo.inside` "우리 집이 이 구역 안에 있어요"). 집이 도형 안이면 판정은 일치 3점(Q-14)이라 카드의 네 경로대로면 "지금 바람이 그쪽에서 불어와요"가 되는데, 정온이 아닌데도 바람과 무관하게 일치로 본 것이라 문장이 맞지 않음. 근거 표 Δ 칸 "구역 안 (일치)"와 같은 뜻 — **사람 승인 12/7**
- 정보 상자·패널 첫 줄에 바람 문장도 넣음(카드 "정보 상자와 같은 줄")
- 패널 표 "기준 대비" 칸: 구간 이름을 둘째 줄로(한 줄이면 패널 폭을 넘어 패널 안에서 가로 스크롤)

## 테스트
- `node scripts/check.mjs`: 단위 테스트 **통과 517 / 실패 0 / 건너뜀 0 / 할 일 5** (기존 500 + 새 17 — 검토 반영 1개 포함). 검사 실패 1개: `config/rules.json` 변경 감지(사람 승인 대기)
- 새로 통과: UI2-ROWS(여러 배출구 최고값·값 없음 제외·전부 없음·기준 없음·측정 시각·**실제 저장 응답 92곳 전부 패널 최고값 = 판정 `level_pct`**·입력 불변), UI2-WIND(네 경로 + 구역 안 · 관문 결과 없음 → null · 시나리오 6종 모두 문장 나옴), UI2-TOGGLE(꺼짐·켜짐), UI2-PANEL(sync 열기·옮기기·닫기 / × 포커스 / Esc), UI2-TEXT(새 키·금칙어 / 단위·"평균" 없음)
- 기존 LINK·GROUP·UI1 등 그대로 통과(LINK 기대값 바꾸지 않음)
- 화면 확인(에이전트, 헤드리스 Chrome · Live Server 5500 · 1440px·360px — 사람 Live Server 확인을 대신하지 않음):

| 화면 | 기본 지도 | 정보 상자 | 표 버튼 → 패널 | Esc | 같은 버튼 두 번 | 토글 |
|---|---|---|---|---|---|---|
| 덕신리(이름표 78) | 중립색, 범례 3줄 + F-27 구역 안내 1줄(검토 반영 뒤) | 마우스·포커스 보임, 떠나면 숨김, `aria-describedby` | 대한유화 온산공장: 4행, 질소산화물 98% = 근거 표 ▲ 98%, "배출구 18개 중…" | 닫힘 + 포커스 표 버튼, 강조 해제 | 열림 → 닫힘 | `aria-pressed=true`, 범례 11줄 |
| 야음(이름표 71) | 같음 | 같음 | 울산알루미늄 1행 65% = 근거 표 ◆ 65% | 같음 | 같음 | 같음 |
| 시나리오 높음 | 같음 | "사업장 D … 지금 바람은 그쪽에서 오지 않아요" | "가상 사업장이라 측정 자료가 없어요" | 같음 | 같음 | 범례 10줄 |
- 모든 화면 가로 스크롤 없음. 지도 표는 근거 표 뒤. 360px에서 패널은 지도 아래
- 콘솔: 브이월드 `INCORRECT_KEY`만(기존)

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer: 막음 0 / 고칠 것 4 / 참고 10
- 2차 Codex(읽기 전용): 막음 1 / 고칠 것 1 / 참고 5
- 두 검토 종합:

| # | 지적 | 출처 | 처리 |
|---|---|---|---|
| S1 | 지도 이름표 클릭이 document 위임 핸들러로 전파돼 `toggle()`이 다시 해제 → 패널 즉시 닫힘 | Codex 막음 1 | **반영 안 함(재현 안 됨) — 사람이 반박 받아들임 12/7** — 위임 핸들러는 `button.fac-link[data-fac-id]`만 잡고 지도 이름표는 `map-fac`·`map-fac-item`. 헤드리스 덕신리: 이름표 클릭 → 패널 열림 유지("㈜범우"), 표 버튼 `aria-pressed=true` |
| S2 | 바람 오류 화면에 앞 결과의 선택·패널이 남아 Esc가 숨은 패널을 닫고 숨은 버튼으로 포커스 | reviewer 고칠 것 1 · Codex 고칠 것 1 | **반영** — `renderWindError`에서 `facilityLink.reset()`·`panelState.sync(null)`·`panelView = null`·정보 상자 숨김 |
| S3 | F-27 구역 재판정(`refreshForSites` → `renderAll`)이 열린 패널을 닫으며 포커스가 body로 | reviewer 고칠 것 2 | **일부 반영** — 포커스가 패널 안이었으면 `renderMap` 동기 구간(근거 표·지도 표 다시 그림) 뒤 그 사업장 표 버튼으로(지도 이름표는 await 뒤 다시 그려져 건너뜀), 새 결과에 없으면 "지도 자세히" 버튼. 패널을 다시 열지는 않음 → 미룬 것. (재확인 두 번: ① 처음 구현이 옛 이름표로 보냄 ② 근거 표 밖 사업장이면 옛 지도 표 버튼 → 둘 다 고침) |
| S4 | 패널을 열 때 포커스를 옮기지 않음 · 지도 누름은 표로 스크롤해 패널이 화면 밖 | reviewer 고칠 것 3 | **반영 — 사람 결정 A(12/7)**: 지도 누름 → 패널 열고 제목 포커스, 표 줄은 강조만(스크롤 안 함), 이름표 aria-label "— 자세히 보기". 표 버튼은 그대로 |
| S5 | 기본 범례 4줄(바람 화살표 줄) — 카드 "3개 이하" | reviewer 고칠 것 4 | **반영** — 풍향·풍속·화살표를 부채꼴 줄에 합침. 시나리오 높음 3줄, 덕신리 3줄 + F-27 구역 안내 |
| S6 | Esc가 페이지 어디서나(입력칸 포함) 패널을 닫고 포커스를 가져감 | reviewer 참고 5 | **반영** — 포커스가 패널·지도·사업장 이름 버튼·본문일 때만 |
| S7 | `onKey`가 실제 경로에서 안 쓰임(테스트가 실제 Esc 경로를 안 봄) | reviewer 참고 6 | **반영** — keydown이 강조 해제 뒤 `panelState.onKey(e)` |
| S8 | 지도에 없는 사업장 id면 패널은 안 그려지는데 상태는 열림 → Esc 한 번 먹음 | reviewer 참고 14 | **반영** — `open`이 false면 열린 상태로 두지 않음. 테스트 UI2-PANEL 추가 |
| S9 | 이름표를 누른 뒤 relabel로 버튼이 바뀌어 정보 상자가 남을 수 있음 | reviewer 참고 8 | **반영** — 누르면 정보 상자 숨김 |
| S10 | 터치 화면에서 탭이 mouseenter·focus를 흉내 내 정보 상자가 뜰 수 있음(카드 "터치는 상자 없이") | reviewer 참고 7 | 사람 Live Server(모바일) 확인 항목 — 미룬 것 |
| S11 | 패널 숫자 `String(v)`라 원문 "26.90"이 "26.9"로 | reviewer 참고 9 | 기록 — 값은 같음. 원문 자릿수를 보이려면 tmsParse가 원문 문자열을 넘겨야 해 core 범위 |
| S12 | 한 패널에 배출농도 표와 바람 판정 문장 | reviewer 참고 10 | 기록 — 카드 "정보 상자와 같은 줄", 측정소 값이 아닌 굴뚝 출구 농도 + 출구 농도 안내 |
| S13 | PRD S4 그림 열 순서(항목·현재·기준·기준대비)와 다름 | reviewer 참고 11 | 기록 — 카드(CleanSYS 순서)를 따름 |
| S14 | 배출 수준 5색이 css `.lv-bg-*`와 cards.js `LEVEL_STYLES.color` 두 곳, `--fac-neutral`·`FAC_NEUTRAL` 두 곳 | reviewer 참고 12 | 기록 — 주석으로 짝 표시. UI-3에서 하나로 |
| S15 | hidden 정보 상자를 `aria-describedby`로 가리킴 — 계산 시점에 따라 빈 설명 | reviewer 참고 13 | 사람 스크린리더 확인 항목 — 미룬 것 |
| S16 | 계약 밖 입력(상태 문자열이 value에)이면 패널에 표시 | Codex 참고 | 기록 — parseStack은 상태를 `status`에, value는 null |

- 반영 뒤 재확인(바뀐 부분만, reviewer) 3회:
  1. 막음 0 / 고칠 것 1(S3 포커스가 옛 이름표로 → 곧 사라짐) / 참고 2 — 반영
  2. 막음 0 / 고칠 것 1(근거 표 밖 사업장이면 옛 #map-list 버튼) — 반영(포커스 이동을 `renderMap` 호출 뒤로)
  3. **막음 0 / 고칠 것 0 / 참고 1** — 마무리
- 사람 결정(S4 A) 반영 뒤 재확인(reviewer, 바뀐 부분만): **막음 0 / 고칠 것 0 / 참고 4** — 마무리. 헤드리스 1440·360: 지도 누름 → 포커스 `fac-panel-title`(360은 패널까지 스크롤), Esc·같은 이름표 다시 누름 → 그 이름표, 표 버튼 → 버튼 유지. 단위 517 통과·실패 0
- 재확인 참고(기록):
  - (S4 뒤) 고를 때도 `focusFacility`가 이름표를 다시 그려 누른 버튼이 사라짐 → `openPanel`이 false(지도엔 있는데 패널용 vm에 없는 사업장)면 포커스가 body로. 이름표와 패널이 같은 vm이라 재판정이 겹치는 순간에만. 고친다면 패널이 안 열렸을 때 `focusLabel(cur)`
  - (S4 뒤) `markFacilityRows`의 `scroll: true` 분기(접힌 details 열기·스크롤·표 버튼 포커스)를 부르는 곳이 없어짐 — 지도에서 고른 줄이 접힌 지도 표 안이면 강조만 되고 펼쳐지지 않음(결정 "스크롤 안 함"과 맞음). 지울지는 UI-3 정리 때
  - (S4 뒤) `focusPanelTitle`에 preventScroll 없음 — 넓은 화면에서도 패널 제목이 화면 밖이면 스크롤(헤드리스 1440 덕신리는 scrollY 그대로)
  - (S4 뒤) `PANEL_FOCUS_ON_OPEN`·`focusPanelTitle` 경로는 main.js라 단위 테스트 없음 — 헤드리스로만 확인
  - 바람 오류 화면으로 바뀔 때 포커스가 패널 안이었으면 body로 — 지도 영역 전체가 숨는 화면이라 돌려줄 곳이 마땅치 않음
  - `open`이 false(지도에 없는 사업장)면 패널은 닫히지만 표 줄 강조(`facilityLink.current`)는 남음 — 지도에 없는 사업장이라 영향 작음
  - 사용자가 지도 표(`<details>`)를 직접 접어 둔 뒤 재판정이 돌면, 상위 3곳 밖 사업장의 표 버튼이 접힌 곳 안이라 포커스가 body에 남음(대체 경로도 안 탐). 지도 누름·지도 표 버튼으로 고를 때 `markFacilityRows`가 details를 열어 두므로 일부러 접었을 때만

## 결정 필요 (사람이 답할 것)
- [x] 지도 이름표·도형을 누를 때 포커스·스크롤 → **A**(사람 12/7) 반영
- [x] 바람 문장 "구역 안" 추가 → 승인(사람 12/7)
- [x] S1(Codex 막음 1) 반박 → 받아들임(사람 12/7)

## 미룬 것 (리뷰 지적, 나중에 할 일)
- S4 뒤 참고: 패널을 열 수 없는 사업장을 지도에서 고를 때 `focusLabel(cur)`로 대체 · 쓰이지 않게 된 `markFacilityRows` scroll 분기 정리(UI-3)
- 재확인 참고: 접힌 지도 표 안 버튼이면 "지도 자세히"로 넘기기(`closest('details:not([open])')`) — 원하면 한 줄
- S3 F-27 구역 재판정 때 열린 패널을 새 결과로 다시 열기(지금은 닫고 포커스만 지킴)
- S10 터치 화면 정보 상자, S15 스크린리더의 aria-describedby 읽기 — 사람 기기 확인 뒤
- S14 배출 수준 색·중립색 값 한 곳으로 — UI-3
- 범례·지도 aria-label 등 map.js 하드코딩 문구 → UI-3 문구 통일

## 사람이 할 것
- `node scripts/check.mjs --accept-rules`(diff: `text.mapDetailToggle`·`text.mapInfo`·`text.panel`·`basis.text` 한 줄)
- Live Server: 덕신리·야음·시나리오 높음에서 기본 지도·토글·정보 상자(마우스·Tab)·패널(열기·다시 눌러 닫기·×·Esc·포커스)·표 버튼 → 패널. 지도 누름 → 패널 제목 포커스(휴대폰에서 패널까지 스크롤되는지)

## 다음 할 일
- 사람: `--accept-rules` → Live Server 확인 → 커밋 `UI-2 지도 단순화·정보 상자·공장 상세 패널`
