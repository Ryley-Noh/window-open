---
paths:
  - "tools/**"
  - "data/**"
  - "config/**"
---
<!-- tools/ 빌드·검증 도구와 data/ 산출물 규칙 -->

# tools·data 규칙

- `tools/`는 1회성 도구다(사업장 위치 구축, 구역 그리기, 규칙 검증). 런타임 페이지에서 import하지 않는다.
- `tools/validate.*`는 판정 로직을 **다시 짜지 않고** `js/core/*`를 그대로 import한다(PRD 8.9). 검증용 규칙 복사본을 만들지 않는다.
- `proj4`는 여기서만 쓴다. EPSG:5174 정의는 PRD 10.2.1절 문자열(towgs84 7변수 포함)을 그대로 쓴다. datum 변환을 빼면 약 345m 어긋난다.
- 원본 수집 데이터(`tools/data/`, `raw/`)는 커밋하지 않는다. 사업자등록번호·전화번호·대표자명이 들어 있다.
- `data/facilities.json`의 모든 레코드는 `tms_name`, `grade`(A|B|C|D|unknown), `source`(빈 배열 금지), `shapes`(unknown이면 빈 배열)를 가진다. `scripts/check.mjs`가 검사한다.
- **브이월드(PRD v0.8.4 10.2.8, F-27)**: 앱 실행 때 조회하고 **저장하지 않는다**(약관 제19조 ④·⑥). `data/sites.geojson`은 만들지 않고, 원문·필지·구역 좌표를 `data/`·`tools/data/`·fixture·브라우저 저장소 어디에도 두지 않는다. 대형 단지 정의(이름·members·대표 좌표·조회 설정)만 `data/complexes.json`(사람 승인)에 둔다 — `members`는 `facilities.json`의 `tms_name`이어야 한다(`scripts/check.mjs` 검사). 구역 계산은 `js/core/sites.js`, 조회는 `js/api/vworld.js`(JSONP)뿐이다. 원 ↔ 구역 비교는 `tools/compare-sites.html`(앱 코드 import, 숫자만 화면 출력, 저장·키 출력 없음). TMS 목록을 다시 빌드하면 `tools/screen-sites.html`로 전수 비교를 다시 한다(PRD 10.2.5 v0.8.6 — 숫자·이름만 화면 출력, 저장·키 출력 없음). `tools/vworld-probe.html`은 응답 모양 확인용(화면만, 저장 없음). 요청·응답 형식은 `docs/api-facts.md` 11절(✅)만 쓴다.
- 위치는 공개 자료에서 나온 값만 넣는다. 개인적으로 아는 위치는 넣지 않는다(PRD 9.4.1). 별칭표(`data/aliases.json`)에는 공개된 사명 변경만 넣고 근거를 적는다.
- `config/rules.json`과 `data/*.json`은 **사람이 확인한 뒤** 바꾼다. 에이전트는 바꿀 내용을 제안만 한다.
- `config/rules.json`의 최상위 키마다 `basis` 객체에 근거를 적는다: `"문헌: S27 Briggs 시골 계수"`, `"가정"`, `"실측 보정(V-18, ○○ 측정소, 기간)"`.
