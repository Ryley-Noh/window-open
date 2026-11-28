---
paths:
  - "js/core/**"
---
<!-- js/core 순수 함수(판정 규칙·좌표·안정도·CPF) 작성 규칙 -->

# js/core 규칙

- **순수 함수만** 쓴다. 같은 입력에는 항상 같은 출력. `document`, `window`, `fetch`, `localStorage`, `kakao`, `Date.now()`(현재 시각은 인자로 받는다) 금지.
- import는 같은 폴더(`./geo.js` 등)만 허용한다. `config/rules.json`을 직접 읽지 않고 `cfg` 인자로 받는다 → Node 테스트와 `tools/validate`가 같은 코드를 쓸 수 있다.
- PRD 12.3절 함수 이름·인자 모양을 따른다.
  - `rules.js`: `legacyHalfAngle(wsd)`, `halfAngle(wsd, pg, cfg)` → `{ phi, plume?, wind?, cls?, source: 'v0.4' | 'v0.6' }`, `scoreFacility({ distanceKm, deltaDeg, phi, levelPct })`
  - `zone.js`: `circleRing`, `sampleRing`, `scoreShapes({ home, rings, vec, phi, levelPct })` — **`scoreFacility`를 import해서 호출**하고 규칙을 복제하지 않는다.
  - `stability.js`: `pgClass({ wsd, solarElevDeg, sky })` → `{ cls } | null`
  - `solar.js`: `solarElevation(lat, lng, date)`
  - `cpf.js`: `cpf(rows, { threshold, binDeg, minCount, calmWs })`
  - `geo.js`: `haversineKm(a, b)`, `bearingDeg(a, b)`, `angleDiff(a, b)`, `destination(p, bearingDeg, km)`, `interpolate(a, b, t)` — 점은 `{ lat, lng }`
  - `rules.js`: `levelScore(levelPct)` — `scoreFacility`와 `zone.js`의 구역 안 처리가 같이 쓴다
  - `geo.js`: `pointInPolygon(point, ring)` — 원 도형(16각형 링)도 다각형으로 본다(v0.8.1 권장안 ②)
  - `grade.js`: `stationConfirmed(station)`, `decideWindowAdvice({ grade, reasonKey, station, alert, text })` → `{ rule, headline, sub[], badge }`. 우선순위 W-1 → W-0 → W-2~W-4. `reasonKey`: `noFacility` | `calmStagnant` | `calm` | `default`(v0.8.1 권장안 ①). 문구는 `text` 인자로 받는다
- 경계값은 PRD대로 **포함(≤)** 이다. 각도 차이는 0~180° 범위로 정규화한다(360° 경계, T8).
- 정온 기준(WSD < 0.5 m/s)은 판정·CPF·검증이 같은 값을 쓴다.
- 함수마다 PRD 근거 주석(`// PRD 8.3 (6)`)과, 가정이면 `(가정)`을 단다.
- 새 함수를 만들면 `tests/unit/`에 테스트를 같이 만든다. PRD에 T-x가 있으면 그 번호를 테스트 이름 앞에 쓴다.
- 테스트가 실패하면 **구현을 고친다.** 테스트 기대값이 PRD 계산과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
