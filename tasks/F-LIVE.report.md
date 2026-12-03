# F-LIVE 작업 보고

- **날짜**: 2026-12-03
- **상태**: 완료(커밋 대기) — S1-B·codex C1·C2·C3 반영, reviewer 3차 확인 막음 0·고칠 것 0, check 통과. F-28d 커밋 여부 사람 확인 중 (Claude Code, 12/03)

## 계획

### 1단계 — CORS 시험 (V-5) ✅
| 순서 | 할 일 | 파일 | 누가 |
|---|---|---|---|
| 1 | 4개 API를 브라우저에서 각 1회 fetch하는 시험 페이지 | `tools/cors-test.html`(새로) | 에이전트 ✅ |
| 2 | Live Server로 열어 실행, 결과 붙이기 | 이 보고서 "1단계 결과" | 사람 ✅ |
| 3 | `docs/api-facts.md` 1·2·3·6.1절에 "브라우저 직접 호출: 허용" 기록 | `docs/api-facts.md` | 에이전트 ✅ |
| 4 | Q-7(Worker 사용 여부) 결정 | — | 사람 ✅ 직접 호출 |

### 2단계 — 연결 (직접 호출 기준) ✅
| 파일 | 내용 | 테스트 |
|---|---|---|
| `js/core/kmaTime.js`(새로) | KST → 실황·예보 base_date/base_time, 자정·월말·연말 넘김 | LIVE-1 ✅ |
| `js/util/http.js` | data.go.kr 응답 해석·키 형식·키 가림, 8초·재시도 없음 | LIVE-2, LIVE-3 ✅ |
| `js/core/liveSources.js`(새로) `decideLiveSources` | 4종 성공/실패 → 판정 여부·W-0·배지 | LIVE-4 ✅ |
| `js/api/tms.js`(새로)·`kmaNcst.js`·`kmaFcst.js`·`airkorea.js` | `fetchXxx()` 추가, 파서 재사용 | 기존 파서 테스트 그대로 ✅, LIVE-2h ✅ |
| `js/main.js` | 예시 버튼 실시간 → 자료별 대체, 10분 메모리 캐시, 키 없으면 스냅샷 + 안내 | 사람 확인 ✅ |

## 한 일
- `tools/cors-test.html`(새로) — 1단계 시험 페이지. 키는 password 입력칸으로만(저장·콘솔 출력 없음), 표시·복사 텍스트에서 키 가림. `TypeError`면 `no-cors` 1회 더 보내 CORS 차단과 다른 네트워크 오류를 추정
- `docs/api-facts.md` — 1·2·3·6.1절에 "브라우저 직접 호출: 허용(2026-12-03, 127.0.0.1)". 1절 TMS `totalCount` 없음(12-03) → 0건은 받은 행 수로 판단, 울산 배출구 420 → 494. 3절 `numOfRows=100` → 66행 모두. 6.1절 에어코리아 개발계정 500건/일(사람 확인 12-03)
- `js/core/kmaTime.js`(새로) — `kmaBaseTimes(now)` → `{ ncst: [이전 정시, 1시간 전 정시], fcst: 1시간 전 HH30 }`. KST를 UTC 필드로 계산해 기기 시간대와 무관
- `js/core/liveSources.js`(새로) — `decideLiveSources({ live, snapshot })` → `{ judge, station, use, badges }`. 바람 실패 → 판정 안 함 / 측정소 실패 → `unavailable`(W-0) / 굴뚝 실패 → 저장 자료(없으면 none) / **하늘상태 실패 → none(저장 자료로 대체 안 함, v0.4 폴백)**
- `js/util/http.js` — `ApiError(kind)`, `encodeServiceKey`(%XX 있으면 그대로, 없으면 인코딩), `maskKey`, `interpretDataGoKr`(XML 본문 → `xml`(`returnReasonCode`만 읽음), resultCode → `resultCode`, 받은 행 0 → `empty`, 22·30은 사용자 문구), `requestDataGoKr`(8초, 재시도 없음, 던지는 메시지 모두 키 가림, 원래 오류를 `cause`로 붙이지 않음), `loadDataGoKrConfig`(js/config.js 동적 import — 없거나 빈 값·config.example.js 자리표시자 그대로·BASE_URL 없음이면 null), `getDataGoKr`
- `js/api/tms.js`(새로) `fetchTms` → `{ facilities: parseTms(items), measuredAt }`. `kmaNcst.js` `fetchNcst` + `shouldTryEarlierBase`(받은 행 0일 때만 1시간 전 정시 1회), `kmaFcst.js` `fetchFcstSky`(numOfRows 100), `airkorea.js` `fetchSidoRealtime`. 파서는 손대지 않음
- `js/main.js` — 키 있으면 4종 `Promise.allSettled` → `decideLiveSources` → 판정(`plan.judge`·`plan.station`을 그대로 씀). 상단 배지 "지금 자료(기준 시각별)" + 자료별 실제 기준 시각 / 굴뚝 대체는 "굴뚝 저장 자료(11월 23일 23시 30분)" + 근거 표 위 "굴뚝 자료: 저장 자료(○월 ○일 ○시)" / 실패는 "○○ 자료 받지 못함". 측정소는 짝 측정소가 응답에 있어야 성공. 10분 메모리 캐시(실패는 캐시 안 함). 키 없으면 "실시간 키 없음 — 저장 자료로 보여 줍니다" + 기존 F-REAL 화면
- `tasks/F-LIVE.md` — 2단계 4·LIVE-4 문구를 PRD에 맞춤(하늘상태 실패 = v0.4 폴백, 굴뚝 대체 시 근거 표 위 한 줄). 12/03 사람 결정

### reviewer 1차 지적 반영 (12/03 사람 결정)
- R1(막음) 하늘상태 실패·SKY null → `use.fcst = 'none'` → sky null → `pgClass` null → v0.4 φ, 근거 표 "기본값 · 안정도 미반영", 배지 "하늘상태 자료 받지 못함". `liveSources.js`·`main.js`(`liveData` fcst, `snapshotTimes`는 굴뚝만). LIVE-4d·4f·4g 기대값 고침(승인) — 테스트 먼저 고쳐 3건 실패 확인 뒤 구현
- R2 `kmaNcst.js` 대체 시각 호출 = `shouldTryEarlierBase(err)` → `kind === 'empty'`일 때만. LIVE-2h 추가(먼저 건너뜀 확인)
- R3 `http.js` XML은 `returnReasonCode`만 읽음, 다른 태그 글자는 문구에 넣지 않음. LIVE-2c2 추가(먼저 실패 확인)
- R5 굴뚝이 저장 자료면 근거 표(`#evidence`) 맨 위에 "굴뚝 자료: 저장 자료(○월 ○일 ○시)"
- R6 `liveStatus` 측정소 ok = 응답에 짝 측정소가 있음 → 배지와 W-0이 일치
- R7 `liveData`가 `plan.judge`(바람)·`plan.station`(측정소)을 그대로 씀
- R4 그대로(배포 때 V-6)

## 테스트
- `node scripts/check.mjs` 결과: 모든 검사 통과, 단위 테스트 247건 중 243 통과 / 실패 0 / 건너뜀 0 / todo 4(F-28d grade.test.mjs의 기존 것) (경고 2: 카카오 키 도메인 제한, 위치 확보 81/92 — 기존 것)
- 새로 통과: LIVE-1a~i(9), LIVE-2a~g·2c2·2h(9), LIVE-3a~f(9, Decoding·Encoding 두 형식), LIVE-4a~h(8)
- 처음 33건은 "모듈 미구현"으로 건너뛰는 것을, 리뷰 반영 때는 4건 실패·1건 건너뜀을 확인한 뒤 구현
- 기존 파서 테스트 기대값은 바꾸지 않음(kmaNcst.test.mjs에는 LIVE-2h만 추가)

## 1단계 결과 (사람이 붙임)
실행: 2026-12-03 21:10 KST · 출처 http://127.0.0.1:5500 · 키 형식 Encoding · 콘솔 오류 없음 (사람 실행)

| API | 판정 | HTTP | resultCode / Msg | totalCount · 받은 행 | 시간 |
|---|---|---|---|---|---|
| TMS 울산 | 성공 | 200 | 0 / NORMAL_CODE | totalCount 없음 · 494행 | 208ms |
| 초단기실황 102,84 20261203 2000 | 성공 | 200 | 00 / NORMAL_SERVICE | 8 · 8 | 39ms |
| 초단기예보 102,84 20261203 2030 | 성공 | 200 | 00 / NORMAL_SERVICE | 66 · 66 | 107ms |
| 에어코리아 시도별 울산 | 성공 | 200 | 00 / NORMAL_CODE | 24 · 24 | 80ms |

→ 4개 모두 브라우저 직접 호출 허용(CORS 허용).

## 사람 확인 (2026-12-03, 사람)
- ① 예시 3곳 클릭 — 지금 자료·기준 시각 정상
- ② `js/config.js` 없을 때 "실시간 키 없음" 안내와 저장 자료 판정 정상
- ③ F12 콘솔에 키 노출 없음
- 이 확인은 reviewer 1차 지적 반영(R1·R5·R6) **전** 코드 기준. 반영으로 바뀐 화면(하늘상태 실패 시 v0.4 폴백 배지, 굴뚝 저장 자료 한 줄)은 실패 상황에서만 보여 실제 클릭으로는 아직 못 봄

## 호출 수
- 예시 한 번 = 4건. 실황 이전 정시가 아직 제공 전(받은 행 0)이면 +1(1시간 전 정시). 10분 안에 다시 누르면 0건(세 예시가 같은 요청이라 캐시 공유)
- 한도: TMS 개발계정 5,000건/일(api-facts 1절 📄), **에어코리아 500건/일**(6.1절 📄, 12-03 사람 확인) — 가장 적음. 10분 캐시라 한 사람이 계속 눌러도 시간당 최대 6건(에어코리아). 기상청 단기예보 한도는 api-facts에 없음

## 결정 필요 (사람이 답할 것)
- [x] Q-7 → **Worker 안 씀, 브라우저 직접 호출**(사람 결정 2026-12-03). 배포 때 키 노출(V-6)과 함께 다시 검토
- [x] `no-cors` 판별 요청 → 허용
- [x] 키 형식 → %XX 있으면 그대로, 없으면 `encodeURIComponent`
- [x] 실황 "1시간 전 정시"로 다시 부르기 → B 유지(PRD 10.3대로). 카드의 "재시도 없음"은 같은 요청 반복 금지 뜻
- [x] 예보 base_time → 지금 그대로(1시간 전 HH30)
- [x] R1 → A(PRD대로, SKY 실패·null → v0.4 폴백). 카드 문구가 PRD와 달랐던 것
- [x] R2·R3·R5·R6·R7 반영, R4 그대로

## 미룬 것 (리뷰 지적, 나중에 할 일)
- XML 오류 본문 실제 모양 — 1단계는 4건 모두 성공이라 못 받음. LIVE-2c·2c2·2d·3e는 카드가 적은 태그(`OpenAPI_ServiceResponse`·`returnReasonCode`)로 만든 예시 문자열. 확인 방법: 잘못된 키로 `tools/cors-test.html` 1회 → `tests/fixtures/`에 저장하고 테스트 문자열 교체 (TODO(V-5) http.js·http.test.mjs)
- 기상청 "자료 없음" resultCode(❓) — 확인되면 `shouldTryEarlierBase`에 추가(TODO(V-9) kmaNcst.js)
- 실황 결측 표기(api-facts 2절 ❓), 예보 2쪽 6행 category(3절 ❓)는 그대로
- (R8) 캐시 10분·자료 종류 단위 키는 카드대로. PRD 10장(TMS 30분·기상 60분, base 시각 포함 키)과 다름
- `loadDataGoKrConfig`는 결과를 한 번만 읽음 → config.js를 만들거나 바꾼 뒤에는 페이지 새로고침 필요
- (R4) 직접 호출이라 `serviceKey`가 개발자 도구 네트워크 탭과, 브라우저가 직접 찍는 CORS·네트워크 오류 콘솔 메시지에는 남음. 앱 코드가 만드는 문구·`console.warn`·throw는 모두 키를 가림. 배포 전 V-6에서 다시 검토
- 에어코리아 `dataTime` "24:00"이 배지에 "24시"로 보이는 모습(기존 표시 함수) — 화면 확인 필요

## reviewer 검토
### 1차 (2026-12-03, Claude Code reviewer)
- 막음 1(R1 하늘상태 대체 ↔ PRD) · 고칠 것 2(R2·R3) · 참고 5(R4~R8) → 위 "reviewer 1차 지적 반영"
- 문제 없음: kmaTime 날짜 넘김, 예보 1시간 전 HH30, 같은 요청 반복 없음·8초, 키 없음이면 호출 안 함, 바람 실패 → 판정 안 함, 측정소 실패 → W-0, 요청 파라미터 api-facts ✅/📄만, 금칙어 없음, 측정값·추정 카드 분리, cors-test.html 키 처리, 범위 밖 파일 수정 없음, φ 숫자 재사용 없음

### 2차 재확인 (2026-12-03, Claude Code reviewer) — 막음 0
- R1·R2·R3·R5·R6·R7 반영 확인, R4 결정대로. 기존 NCST 테스트 기대값 그대로(kmaNcst.test.mjs는 끝에 LIVE-2h 10줄 추가만). `node scripts/check.mjs` 통과
- **고칠 것 S1 — 정시 직후 몇 분 동안 바람 판정이 안 될 수 있음.** 첫 후보가 지금 정시(21:03 → 2100)인데, 발표 전 응답이 "0행"이 아니라 resultCode(예: NO_DATA)로 오면 R2 수정 뒤에는 1시간 전 정시로 넘어가지 않음 → "바람 정보를 불러오지 못했어요". 실제 응답 모양 ❓(1단계는 21:10에 2000만 호출) → 아래 "결정 필요"
- 참고 S2 `kmaNcst.js` TODO가 V-9(격자 변환)를 가리킴 → **고침**: PRD에 맞는 V 항목이 없어 "V 번호 미정 — api-facts 2절 제공 시각 ❓"로 바꿈. V 번호 추가는 사람 몫
- 참고 S3 예보 응답은 왔는데 SKY만 null이어도 배지 "하늘상태 자료 받지 못함"(판정·"기본값" 표시는 맞음) → 선택 사항, 아래 "결정 필요"
- 참고 S4 카드 목표 문장(9행)이 바뀐 규칙과 어긋남 → **고침**: "자료별 규칙(2단계 4)대로"로 맞춤
- 확인 못 한 것: 화면·실제 클릭(근거 표 위 한 줄, W-0, v0.4 폴백 화면), 정시 직후 실제 응답, 실제 XML 오류 본문

## codex 2차 검토 (2026-12-03, Codex via codex-rescue — 읽기 전용, js/config.js 열지 않음, 네트워크 없음)
`/codex:review` 슬래시 명령은 이 세션에서 부를 수 없어 `codex:codex-rescue` 서브에이전트에 읽기 전용 검토로 맡김. 원문 지적 4건과 에이전트(Claude Code) 의견:

| # | Codex 심각도 | 위치 | 지적 | 에이전트 의견 |
|---|---|---|---|---|
| C1 | 막음 | `js/util/http.js` encodeServiceKey·maskKey, `tools/cors-test.html` encodeKey·mask | `%XX`가 하나라도 있으면 Encoding 키로 봄. 부분 인코딩·소문자 `%2b` 같은 키는 정규화되지 않아, 오류 문구에 다른 인코딩 형태로 나오면 가려지지 않을 수 있음 | 실제로 생길 가능성은 낮음(data.go.kr Encoding 키는 대문자 완전 인코딩, 사람 확인 ③ 콘솔 노출 없음). 다만 고치기 쉬움 → **반영 추천**: 원문·디코딩형·`encodeURIComponent(디코딩형)`·대소문자 변형을 모두 가리는 공통 처리, 디코딩 실패면 원문만 |
| C2 | 막음 | `js/util/http.js` loadDataGoKrConfig | `BASE_URL`이 `'/'`·`'///'`·공백이면 유효로 보고 상대 URL(같은 출처)로 키를 보냄 | config.js는 사람이 쓰는 파일이라 생길 일은 드묾. 고치기 쉬움 → **반영 추천**: 정리 뒤 `https://`로 시작하지 않으면 null(호출 안 함) |
| C3 | 고칠 것 | `js/util/http.js` requestDataGoKr | HTTP 4xx/5xx면 본문을 보기 전에 `http` 오류로 던져, XML 본문의 `returnReasonCode` 22·30이 사용자 문구로 안 바뀜 | 맞는 지적(카드 2단계 1 "22·30 사용자 문구") → **반영 추천**: 본문이 `<`로 시작하면 상태와 관계없이 XML로 해석, 아니면 `http` |
| C4 | 참고 | `js/core/kmaTime.js`·`kmaFcst.js` | 예보 1시간 전 HH30은 제공 시각 ❓(V-19)인데 확정값처럼 씀 | **바꾸지 않음** — api-facts 3절에 "1시간 전 HH30 정상 응답 ✅"(11-29·12-03 호출)이 있고, 12/03 사람 결정이 "지금 그대로" |

- Codex 실행 결과: `node --test tests/unit` 239개 중 235 통과·4 todo, `node scripts/check.mjs` 통과. **4 todo는 F-28d의 `tests/unit/grade.test.mjs`에 원래 있던 것**(F-LIVE 테스트 아님). 위 "테스트" 칸의 "건너뜀 0"은 맞고 todo 4를 빠뜨렸음
- Codex 원문에는 SKY 대체 경로·fetchNcst 대체·10분 캐시·requestSeq 경쟁에 대한 지적도, 점검했다는 설명도 없음(reviewer는 SKY·fetchNcst를 문제 없음으로 확인)

## 검토 뒤 결정 (2026-12-03, 사람)
- [x] S1 정시 직후 실황 → **B**: 받은 행 0 또는 JSON resultCode 오류 중 22·30이 아닌 것이면 1시간 전 정시로 1회만(xml·network·timeout·http·parse는 안 함, 같은 요청 반복 없음). 실제 정시 직후 응답 모양이 확인되면 그 코드만 남기도록 좁힘(미룬 것)
- [x] C1·C2·C3 반영(테스트 먼저), C4 그대로, S3 A(지금 문구 유지)
- [ ] F-28d 커밋 여부 — 사람 확인 중

### 반영 (테스트 먼저 — 7건 실패·1건 건너뜀 확인 뒤 구현)
- S1-B `js/api/kmaNcst.js` `shouldTryEarlierBase` — `empty` 또는 `resultCode`(22·30 제외). LIVE-2h 기대값 사람 결정대로 변경
- C1 `js/util/http.js` `encodeServiceKey` — %XX 있으면 디코딩 뒤 다시 인코딩한 정규형(대문자·완전 인코딩, 완전 인코딩된 Encoding 키는 그대로 같은 값), 디코딩 실패면 원문 인코딩. `maskKey` — 디코딩형 글자마다 "그대로 | %XX(대소문자 무관)" 정규식으로 원문·정규형·소문자형·부분 인코딩형을 모두 가림. `tools/cors-test.html`은 자체 함수를 지우고 이 두 함수를 import. LIVE-3g·3h·3i·3j
- C2 `normalizeBaseUrl`(새로) — https 절대 주소만, 끝 슬래시 제거. `loadDataGoKrConfig`·`requestDataGoKr`가 사용(쓸 수 없으면 호출 안 함, `kind 'config'`). LIVE-3k·3l
- C3 `requestDataGoKr` — 본문이 `<`로 시작하면 HTTP 상태와 관계없이 XML로 해석(22·30 코드·문구 보존). LIVE-2i

### reviewer 3차 확인 (2026-12-03, 변경분만) — 막음 0 · 고칠 것 0 · 참고 3
- 확인: S1-B가 결정과 같음(최대 1회, NCST-1~8 기대값 그대로) / 정규형은 완전 인코딩 대문자 키를 바꾸지 않음, 소문자·부분 인코딩(`+` 섞임)은 개선 / 키 가림 모든 형식(별도 `node -e` 시험 포함) / XML 우선 해석 / BASE_URL 검사, `config` 오류는 `loadDataGoKrConfig`가 먼저 null을 돌려 키 없음 경로로 가므로 main.js 자료별 실패 처리와 충돌 없음 / cors-test.html import. `node scripts/check.mjs` 통과
- 참고 T1 키는 있는데 BASE_URL만 잘못돼도 "실시간 키 없음" 문구 → 미룬 것
- 참고 T2 `http://` Worker 개발 서버(`wrangler dev`)는 막힘 — 지금 결정(직접 호출)에서는 문제 없음 → 미룬 것(Worker 카드)
- 참고 T3 `+`가 공백으로 바뀐 형태의 키는 가리지 못함(앱은 늘 `%2B`로 보내 경로 거의 없음, `serviceKey=` 가림이 보조) → 미룬 것(V-5와 함께)
- 확인 못 한 것: `tools/cors-test.html`의 상대 import가 Live Server에서 열리는지(저장소 최상위가 루트일 때만 맞음), 실제 XML 오류 본문·정시 직후 응답, 화면

### 미룬 것 (검토 뒤 추가)
- S1: 정시 직후(HH:00~HH:10) 실제 호출 1회로 발표 전 응답 모양 확인 → api-facts 2절 기록 → `shouldTryEarlierBase`를 그 코드만 남기도록 좁힘(TODO kmaNcst.js, V 번호 미정)
- T1: `loadDataGoKrConfig`가 이유(noKey / config)를 돌려주게 해서 "API 주소 설정 확인" 문구 분리(선택)
- T2: Q-7이 Worker로 바뀌면 localhost만 http 허용할지 Worker 카드에서 결정
- T3: 실제 XML 오류 본문(V-5) 확인 때 서버가 키를 되돌려 주는지 보고, `+`를 "그대로 | %2B | 공백"으로 넓힐지 결정
- 사람 확인(Live Server)에서 `tools/cors-test.html`이 import 뒤에도 열리는지 한 번 볼 것

## 커밋할 파일 (F-LIVE만 — 확정)
- 새로: `js/api/tms.js`, `js/core/kmaTime.js`, `js/core/liveSources.js`, `tests/unit/http.test.mjs`, `tests/unit/kmaTime.test.mjs`, `tests/unit/liveSources.test.mjs`, `tools/cors-test.html`, `tasks/F-LIVE.md`, `tasks/F-LIVE.report.md`
- 수정: `docs/api-facts.md`, `js/api/airkorea.js`, `js/api/kmaFcst.js`, `js/api/kmaNcst.js`, `js/main.js`, `js/util/http.js`, `tests/unit/kmaNcst.test.mjs`(LIVE-2h 추가만)
- 넣지 않음: `js/config.js`(.gitignore). 지금 staged 상태인 F-28d 변경(data/·docs/·js/core/rules.js·js/ui/map.js·tests/unit/grade·grid·rules·validate·tools/lib/validate-core.js·tasks/F-28d.report.md)은 선행 커밋 "F-28d …"로 먼저 따로
- 커밋 메시지: `F-LIVE 실시간 API 연결(예시 위치, 자료별 대체·W-0)`

## 다음 할 일
- 사람: (선택) Live Server로 `tools/cors-test.html`이 import 뒤에도 열리는지 확인
- 사람: F-28d 커밋 여부 확인 → F-28d 커밋 → F-LIVE 커밋(위 파일만)
