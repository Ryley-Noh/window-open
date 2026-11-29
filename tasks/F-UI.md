# F-UI 화면 틀 (중간 발표용 · 저장 데이터 기반)

- **우선순위**: MVP (11/30 중간 발표)
- **담당 에이전트**: 기본 에이전트(ui) → reviewer
- **PRD 근거**: 7장 F-01·F-03·F-06·F-08·F-10·F-11·F-18·F-19, 9.2 와이어프레임, 9.4 색·부채꼴, 9.4.1 위치 표시, 9.5 면책, 13장 반응형
- **평가 기여**: 완·발

## 목표
판정 계산(`js/core`)과 상관없이 **결과 화면의 틀**을 먼저 만든다. 화면은 "이미 계산된 결과 객체(뷰 모델)"를 받아 그리기만 한다. 지금은 뷰 모델을 `data/fallback/*.json`에서 읽고, core·api가 끝나면 `main.js`가 같은 모양의 객체를 계산해서 넘긴다. 화면 코드는 바꾸지 않는다.

## 뷰 모델 모양 (화면이 받는 객체 — 이 이름으로 고정)
```js
{
  base_time: "2026-11-29T15:00+09:00",
  source: "fallback",              // "fallback"이면 "저장된 데이터(○시 기준)" 배지
  home: { lat, lng, label },        // label은 동 단위
  radius_km: 10,
  wind: { vec, wsd, calm, phi, phi_source, phi_plume, phi_wind, cls },  // phi는 halfAngle() 결과 그대로
  advice: { rule, headline, sub: [], badge },                          // decideWindowAdvice() 결과 그대로
  grade: "낮음|보통|높음", total: 0,
  station: { name, ok, grades: { pm10, pm25, o3, no2, so2, co }, time } | null,
  facilities: [ { label, level_pct, precision, shapes, score: { align, dist, level, total, excluded, inside }, point } ],
  unlocated: 0
}
```
- (11/29 갱신) 데모 파일에는 **문구를 쓰지 않는다.** 데모에는 판정 입력(등급·`reasonKey`·측정소·경보)만 두고, `main.js`가 `js/core/grade.js`의 `decideWindowAdvice`와 `config/rules.json`의 `text`로 `advice`를 만든다. 자리 표시자(`{radius}`, `{station}`, `{item}`, `{level}`, `{time}`, `{n}`)는 화면 쪽에서 채우고, W-1 이유 문구는 `w1ReasonMeasured`·`w1ReasonAlert` 템플릿을 채우는 `w1Reason(item, alert)` 함수를 만들어 `text`에 넣어 넘긴다(F-08 결정 C).
- 화면 코드에는 안내 문구를 쓰지 않는다. 배지·footer·[왜?]·`w1LowNote`·`unlocatedNote`도 `rules.json`의 `text`에서 받는다.
- 데모 파일 3개: `data/fallback/demo-w4.json`(낮음·측정소 확인), `demo-w0.json`(낮음·측정소 확인 불가), `demo-high.json`(높음·풍하). 사업장은 가상 라벨("사업장 A" 등)과 울산 남구 근처의 대략 좌표만 쓰고, 실제 사업장 이름·정확한 위치는 넣지 않는다.

## 바꿀 파일 (이 밖의 파일은 고치지 않는다)
- `index.html`: S1 입력 + S3 결과(카드 → 측정소 카드 → 지도 → 근거 표), 면책 문구(9.5), 카카오맵 SDK `<script>`
- `css/style.css`: 모바일 우선(360px), PC는 좌 지도 60% / 우 정보 40%
- `js/main.js`: 예시 주소 버튼 3개 → 데모 뷰 모델을 읽어 `ui/*`에 넘김
- `js/ui/cards.js` (**F-08 3단계 포함**): 창문 안내 카드(큰 글씨 → 배지(항상) → 작은 글씨 → "○시 기준 · 참고용", W-0이면 [왜?]), 측정소 카드, 근거 표(φ 머리글 포함)
- `js/ui/map.js`: 집 마커, 거리 링 3/7/10km, 사업장 대략 위치(원·구역, 핀 금지), **집 기준 부채꼴 1개**(중심 = `wind.vec`, 반각 = `wind.phi`, 인접 φ+30° 옅게), 정온이면 부채꼴 없음, 범례 "지금 바람이 불어오는 쪽 · 영향권·농도 예측 아님"
- `data/fallback/demo-*.json`
- (참고) 측정소 등급 코드 `"1"`~`"4"` → 좋음/보통/나쁨/매우나쁨 변환은 이 카드 범위가 아니다(api 작업, `tests/fixtures/airkorea_sido.sample.json` 기준). 데모에는 한글 등급으로 둔다

## 지켜야 할 것 (`.claude/rules/ui.md`)
- 점수·등급·φ를 화면에서 다시 계산하지 않는다. 30·45·60 같은 숫자를 화면 코드에 쓰지 않는다.
- 부채꼴 꼭짓점 계산은 `js/core/geo.js`의 `destination`을 import해서 쓴다(새로 만들지 않는다).
- 금칙어 금지. 색 + 모양(○●◆▲■) + 문구를 함께 바꾼다.
- `fetch`는 `js/util/http.js`에서만. 데모 JSON 읽기도 `http.js`를 거치거나, 없으면 이번 카드에서 `http.js`의 최소 함수만 만든다.
- 카카오 JavaScript 키는 `index.html`의 SDK 주소에 넣는다(브라우저에 공개되는 키이며 도메인으로 제한됨). data.go.kr·Gemini 키는 화면 틀에서 쓰지 않는다.

## 확인이 필요한 것 (있으면 멈추고 묻기)
- 카카오 JavaScript 키와 등록 도메인(`http://localhost:5500`, 이후 GitHub Pages 주소) — 사람이 준비
- 뷰 모델 모양을 바꿔야 할 것 같으면 멈추고 묻는다(core·api가 이 모양에 맞춰 만들어진다)

## 완료 조건
- [ ] `node scripts/check.mjs` 통과
- [ ] reviewer 검토 "막음" 0건
- [ ] Live Server로 열어 360px·PC에서 데모 3개 화면 확인: W-4 / W-0([왜?] 포함) / 높음(부채꼴 안 사업장 = 근거 표 "일치")
- [ ] 360px에서 창문 안내 카드가 스크롤 없이 보임
- [ ] `tasks/F-UI.report.md` 작성
- [ ] 커밋: `F-UI 화면 틀(저장 데이터 기반) + F-08 창문 안내 카드`
