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
- `data/sites.geojson`의 모든 Feature `properties`는 `site_id`, `kind`, `label`, `precision_m`, `source`, `origin`(`manual`|`vworld`)을 가진다.
- **브이월드(조건부, PRD 10.2.8)**: `tools/build-facilities.html`은 `VWORLD_KEY`가 없으면 지적도 단계를 건너뛴다. 키가 있으면 대형 단지만 필지로 다시 만들고 **같은 `site_id`** 로 교체한다. 원본 필지 좌표·속성(pnu·지번·지목)은 `tools/data/`에만 두고, 저장소에는 단순화한 외곽만 올린다. 손 그림 ↔ 지적도 비교 보고서(IoU, 경계 최대 거리, 시연 주소 등급 변화)를 함께 출력한다. 요청 오퍼레이션·지목 필드명은 키 발급 후 기술문서로 확인한다(추측 금지).
- 위치는 공개 자료에서 나온 값만 넣는다. 개인적으로 아는 위치는 넣지 않는다(PRD 9.4.1). 별칭표(`data/aliases.json`)에는 공개된 사명 변경만 넣고 근거를 적는다.
- `config/rules.json`과 `data/*.json`은 **사람이 확인한 뒤** 바꾼다. 에이전트는 바꿀 내용을 제안만 한다.
- `config/rules.json`의 최상위 키마다 `basis` 객체에 근거를 적는다: `"문헌: S27 Briggs 시골 계수"`, `"가정"`, `"실측 보정(V-18, ○○ 측정소, 기간)"`.
