# API 확인 상태표

> 에이전트는 이 표에서 **✅ 또는 📄** 인 파라미터·필드만 코드에 쓴다. ❓이면 코드를 쓰지 말고 TODO(V-xx)를 남긴다.
> 갱신: api-verifier 에이전트 또는 사람. 근거는 PRD v0.6 10장 (2026-11-25 기준). 최근 갱신: 2026-12-07 1절 CleanSYS 단위·측정 주기 문서에 없음(UI-2 0단계) / 2026-12-05 10절 Gemini 응답·오류·무료 한도(F-15 1단계) / 2026-12-03 9절 카카오 주소 검색 응답(F-01 1단계) / 2026-12-03 1·2·3·6.1절 브라우저 직접 호출 허용(F-LIVE 1단계, V-5) / 2026-12-01 5절 ASOS(V-20)·6.2 측정소별 실시간 3MONTH·6.3 확정 연도별 파일(F-28b Probe).
> V-5 GitHub Pages 확인(2026-12-13): 아직 배포 전이라 `github.io` 출처의 CORS는 미확인. 배포 후 실시간 주소 조회로 확인한다.

| 표기 | 뜻 |
|---|---|
| ✅ | 실제 호출로 확인 (날짜, fixture) |
| 📄 | 기술문서·포털 상세로 확인, 아직 호출 전 |
| ❓ | 확인 필요 (확인 방법 함께) |

---

## 1. 한국환경공단 굴뚝자동측정기기 측정결과 (15074658) — PRD 10.1

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 URL | `https://apis.data.go.kr/B552584/cleansys/rltmMesureResult` | ✅ | 2026-11-23 호출 |
| 요청 파라미터 | `serviceKey`, `areaNm`, `factManageNm`, `stackCode`, `type` | 📄 | S12. `areaNm`, `type` 은 호출로 확인 |
| 페이지 처리 | 울산 `totalCount` 420 = 받은 건수 → 불필요 | ✅ | 다른 지역은 재확인 |
| 결과 코드 | `response.header.resultCode` = `"0"` | ✅ | |
| 레코드 배열 | `response.body.items` | ✅ | 인허가·팩토리온과 경로 다름 |
| 사업장명·지역 | `fact_manage_nm`, `area_nm`("울산광역시") | ✅ | 표기 혼용(㈜/(주), SK/에스케이) |
| 배출구 | `stack_code` | ✅ | 사업장끼리 겹침 → 키는 `fact_manage_nm + stack_code` |
| 측정 시각 | `mesure_dt` | ✅ | 배출구마다 다를 수 있음(2026-11-23: 418개 23:30, 2개 23:00). 형식 `"YYYY-MM-DD HH:mm"`(예: `"2026-11-23 23:30"`) — 2026-11-29 fixture로 확인 |
| 측정값 | `tsp/sox/nox/hcl/hf/nh3/co` + `_mesure_value` | ✅ | **문자열**, 비대상 `null`, 상태 문자열 5종(fixture 기준 건수): `"측정자료확인중(가동중지)"` 89, `"미수신"` 57, `"측정자료확인중"` 11, `"기기점검"` 7, `"보수중"` 1 — 2026-11-29 fixture로 확인. 다른 문자열도 나올 수 있어 숫자가 아니면 모두 상태로 처리 |
| 배출허용기준 | 위 7종 + `_exhst_perm_stdr_value` | ✅ | 문자열, 비대상 `null` |
| 단위·측정 주기 | — | ❓ | 기술문서 `open_api_기술문서_cleansys.docx`·포털 페이지 출력 항목 표에도 없음(2026-12-07 사람·Claude 확인, UI-2 0단계). **화면에 단위·평균 주기를 쓰지 않는다** — 패널 머리글은 "항목", 측정 시각은 "23:30 측정"만. (PRD 2장 "30분 평균치"는 환경부 보도자료 [S3] 근거로 API 응답 항목이 아님) |
| 좌표·주소·유량·온도 | 없음 | ✅ | 위치는 `facilities.json` |
| 한도 | 개발계정 5,000건/일 | 📄 | S6 |
| fixture | `tests/fixtures/tms_ulsan.sample.json` | ✅ | 저장됨: 2026-12-10 23:30 울산 전체 494건(배출구 494개·사업장 94곳, 2026-12-11 00:48 수집, F-02d), 상태 문자열 포함, 민감 항목 없음. 이전 저장본(2026-11-23 23:30, 420개·92곳)과 비교: `S-OIL㈜ 온산공장` 71개·`울산광역시 하수슬러지처리시설` 4개 추가, `고려아연㈜온산제련소` 31 → 30개(4번 배출구가 응답에 없음), 나머지 91곳은 배출구 수 같음 |
| 브라우저 직접 호출 | **허용**(2026-12-03, 127.0.0.1) | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). HTTP 200, `resultCode "0"`/`resultMsg "NORMAL_CODE"`, 494행, 콘솔 오류 없음 |
| `totalCount` | 2026-12-03 응답에 **없음** | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). 11-23 호출에는 420이 있었음 → `totalCount`에 기대지 말고 **받은 행 수(`items.length`)로 "0건"을 판단**(사람 결정 2026-12-03). 울산 배출구 수 420 → 494로 바뀜 |

## 2. 기상청 단기예보 — 초단기실황 (15084084) — PRD 10.3

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 URL | `.../1360000/VilageFcstInfoService_2.0/getUltraSrtNcst` | 📄 | S13, S14 |
| 요청 파라미터 | `serviceKey`, `pageNo`, `numOfRows`, `dataType`, `base_date`, `base_time`, `nx`, `ny` | 📄 | S13, S14 |
| 응답 경로·값 | `response.body.items.item[]`의 `category` = `VEC`·`WSD`인 행의 `obsrValue` | ✅ | 2026-11-29 fixture. `obsrValue`는 **문자열**(`"329"`, `"2.3"`). 행 필드 `baseDate`("20261129")·`baseTime`("0800") 문자열, `nx`·`ny` 숫자 |
| 결과 코드 | `response.header.resultCode` = `"00"` | ✅ | 2026-11-29 fixture |
| 결측 표기 | — | ❓ | 결측일 때 `obsrValue` 값(큰 음수 등). 실시간 연결 때 기술문서로 확인 |
| base_time 제공 시각 | 정시 발표, 직후 비어 있을 수 있음 | ❓ | 실제 호출로 몇 분 뒤 제공되는지 확인 |
| 격자 변환 상수 | RE 6371.00877, GRID 5, SLAT1 30, SLAT2 60, OLON 126, OLAT 38, XO 43, YO 136 | 📄 | 활용가이드. 첨부 격자표로 울산 2곳 대조(V-9) |
| fixture | `tests/fixtures/kma_ncst.sample.json` | ✅ | 2026-11-29 08:00 울산 남구(nx 102, ny 84) 8개 카테고리. 파서 `js/api/kmaNcst.js` |
| 브라우저 직접 호출 | **허용**(2026-12-03, 127.0.0.1) | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). `base_date 20261203`·`base_time 2000`(21:10 호출, 1시간 전 정시), HTTP 200, `"00"`/`NORMAL_SERVICE`, `totalCount` 8 = 8행 |

## 3. 기상청 단기예보 — 초단기예보 하늘상태 (v0.6) — PRD 10.3.1

> V-19 갱신 2026-12-01 (api-verifier). 근거: fixture `tests/fixtures/kma_fcst.sample.json`(2026-11-29 09:52 KST 호출, `scripts/save-fixtures.ps1`), data.go.kr 15084084 포털 상세(수정일 2026-10-19, 2026-12-01 열람). 새 API 호출 없음.

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 URL·오퍼레이션명 | `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtFcst` | ✅ | 2026-11-29 호출(fixture, `resultCode "00"`). 포털에는 기본 주소 `.../VilageFcstInfoService_2.0`만 있고 오퍼레이션 경로는 안 나옴 |
| 요청 파라미터 | `serviceKey`, `pageNo`(1), `numOfRows`(60), `dataType`(`JSON`), `base_date`(`yyyyMMdd`), `base_time`(`HH30`), `nx`(102), `ny`(84) | ✅ | `save-fixtures.ps1`에 실제로 쓴 값. 포털 상세: `dataType` 옵션(기본 XML), 나머지 필수, `base_time` 예시 `0630` "06시30분 발표(30분 단위)" 📄 |
| 페이지 처리 | `numOfRows=60`이면 **잘림**: `totalCount` 66, 받은 행 60 | ✅ | fixture. 10개 category × 6시각 = 60행, 나머지 6행(11번째 category?)은 2쪽. 행 순서가 category별로 묶여 있어 SKY가 1쪽에 안 들어올 수도 있음 → 파서 단계에서 `numOfRows`를 `totalCount` 이상(포털 예시 1000)으로 요청할 것. 빠진 6행의 정체는 ❓(호출 시 `numOfRows=100`으로 확인) |
| 결과 코드 | `response.header.resultCode` = `"00"`, `resultMsg` = `"NORMAL_SERVICE"` | ✅ | fixture (문자열) |
| 응답 경로 | `response.body.items.item[]` | ✅ | fixture. 초단기실황과 같은 경로, 에어코리아(`items[]`)와 다름. `body`의 `pageNo`·`numOfRows`·`totalCount`는 숫자, `dataType` 문자열 |
| 행 필드·타입 | `category`·`fcstDate`(`"20261129"`)·`fcstTime`(`"0900"`)·`fcstValue`·`baseDate`(`"20261129"`)·`baseTime`(`"0800"`) **문자열**, `nx`·`ny` **숫자**(102, 84) | ✅ | fixture 60행 모두 같은 타입. 포털: `fcstDate` "예측일자(YYYYMMDD)", `fcstTime` "예측시간(HH24MI)" 📄 |
| `fcstValue` | 항상 **문자열**. SKY `"1"`, VEC `"317"`, UUU `"1.5"`, RN1 `"강수없음"` | ✅ | fixture. 숫자로 쓰려면 변환 필요 |
| category 목록 | `LGT`, `PTY`, `RN1`, `SKY`, `T1H`, `REH`, `UUU`, `VVV`, `VEC`, `WSD` (각 6행) | ✅ | fixture(1쪽 60행 기준). 2쪽 6행의 category는 ❓ |
| 예보 시각 범위 | `fcstTime` 0900~1400 (발표 다음 정시부터 6시간) | ✅ | fixture(baseTime 0800). 포털 "예보시점부터 6시간까지의 예보" 📄 |
| 첫 예보 시각 고르기 | `category === "SKY"` 행 중 `fcstDate + fcstTime`(12자리 문자열 `"202611290900"`) 최솟값 | ✅ | fixture: 행이 시각순이 아니라 **category별로 묶여** 옴 → 배열 첫 행에 의존하지 말고 최솟값으로 고름. 두 필드 모두 고정 길이 숫자 문자열이라 문자열 비교 가능 |
| SKY 코드 | 1 맑음 / 3 구름많음 / 4 흐림 | 📄 | S30 (2019-06-04부터 2는 1에 포함). fixture SKY 6행 모두 `"1"`만 확인 → `"1"`만 ✅, 3·4는 📄 유지. 포털 상세에는 코드표 없음 |
| base_time 요청 규칙 | 30분 단위, 예시 `0630` | 📄 | 포털 상세. 실제 호출은 `HH30`(1시간 전 시각, 09:52 호출 → `0830`)으로 정상 응답 ✅ |
| 응답 `baseTime` 표기 | 요청 `0830` → 응답 `baseTime` `"0800"` | ✅ | fixture(스크립트와 fixture가 같은 커밋 41b344e). 포털 응답 예시도 `1200` "12시00분 발표". **캐시 키(`fcst:{nx}:{ny}:{base_date}{base_time}`)는 요청값 기준으로 만들 것** — 응답값과 다를 수 있음 |
| base_time 제공 시각(몇 분 뒤부터 조회 가능) | — | ❓ | 포털 상세에 없음. 활용가이드(첨부 기술문서) 확인 또는 호출 시 정각+30분~+45분 사이 응답 비교. 그전까지는 1시간 전 `HH30`을 쓰면 정상(2026-11-29 확인) |
| 결측 표기 | — | ❓ | 포털 상세에 없음, fixture에 결측 없음. 활용가이드 확인. RN1의 `"강수없음"`처럼 숫자가 아닌 문자열이 오므로 SKY도 `"1"`·`"3"`·`"4"` 외 값은 null로 처리 권장 |
| 초단기실황에 SKY 있는지 | 없음 | ✅ | `kma_ncst.sample.json` 8개 category에 SKY 없음(2절) → 초단기예보 필요 |
| fixture | `tests/fixtures/kma_fcst.sample.json` | ✅ | 저장됨: 2026-11-29 08시 발표(응답 baseTime 0800), 울산 남구 nx 102·ny 84, 60행·10개 category, SKY 09:00~14:00 모두 `"1"`. 민감 항목 없음(serviceKey는 응답에 없음). 파서는 다음 단계 `js/api/kmaFcst.js`(`parseFcstSky`) 예정 |
| 브라우저 직접 호출 | **허용**(2026-12-03, 127.0.0.1) | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). `base_time 2030`(21:10 호출, 1시간 전 `HH30`), HTTP 200, `"00"`/`NORMAL_SERVICE` |
| `numOfRows=100` | `totalCount` 66 = 받은 행 66 — 한 쪽에 모두 들어옴 | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). 앱은 `numOfRows=100`으로 요청(사람 결정 2026-12-03). 2쪽 6행의 category는 아직 ❓(행 목록 미저장) |

## 4. 기상청 생활기상지수 (실제 V5) — 대기정체지수 — PRD 10.4

> **버전**: 활용신청 화면의 실제 서비스는 **V5**(`LivingWthrIdxServiceV5`). PRD 10.4는 사람이 V5로 고침(12/6). 포털 이름 "3.0"·옛 PRD "4.0"과 다르다.
> **숫자 방향(사람 결정 12/6)**: 25 낮음 / 50 보통 / 75 높음 / 100 매우높음 — **클수록 정체**. 오퍼레이션 이름은 옛 `AirDiffusion` 그대로지만, 옛 대기확산지수(V2, 100 = 확산 잘됨)와 섞지 않는다.

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 URL | `https://apis.data.go.kr/1360000/LivingWthrIdxServiceV5/getAirDiffusionIdxV5` | ✅ | 활용신청 화면 + 2026-12-06 `tools/air-probe.html` 호출(사람 실행) |
| 일일 트래픽 | 10,000 | 📄 | 활용신청 화면(사람 12/6, V-7) |
| 요청 파라미터 | `serviceKey`, `pageNo`, `numOfRows`, `dataType=JSON`, `areaNo`, `time`(발표 시각 `YYYYMMDDHH`) | ✅ | 2026-12-06 호출 |
| 발표 시각 | 06·18시 기준 가장 최근. 늦게 올라오는 경우 한 번 앞 발표로 다시 부른다(kmaTime과 같은 방식). 응답 `date`의 시가 06·18이 아니거나 없는 날짜면 확인 불가 | 📄 | 사람 결정 12/6(R2 반영). 올라오는 지연 시간은 ❓ |
| `areaNo` | 10자리 행정구역 코드. 울산 남구 `3114000000`, 울주군 `3171000000` | ✅ | 2026-12-06 호출 |
| `areaNo` (나머지) | 중구 `3111000000`, 동구 `3117000000`, 북구 `3120000000` | ✅ | 2026-12-06 `tools/air-probe.html` 호출 `00`, fixture 저장. 울주군 fixture도 사람 12/6 추가 → 5곳 모두 `data/stagnation_areas.json` |
| 없는 코드 | `resultCode "01"` / `APPLICATION_ERROR` → 앱은 실패·확인 불가로 처리 | ✅ | 2026-12-06 호출(`9999999999`) |
| 응답 경로·모양 | `response.body.items.item[]` 1행: `areaNo`, `date`(발표 시각 `YYYYMMDDHH`), `h3`·`h6`…`h78`(발표 뒤 3시간 간격 예측값, 문자열 `"25"`/`"50"`/`"75"`/`"100"`) | ✅ | 2026-12-06 호출. 지금 시각 칸 고르기 규칙은 2단계 테스트로 고정 |
| 단계값 | 25 낮음 / 50 보통 / 75 높음 / 100 매우높음 | 📄 | S9(기상자료개방포털) + 2023-02-20 명칭 변경. 사람 결정 12/6 |
| 결측 표기 | — | ❓ | 2026-12-06 응답에는 빈 칸 없음. 빈 칸·그 밖의 값은 null(가산 0) |
| CORS | — | ❓ | 결과 텍스트 받으면 기록 |
| fixture | `kma_life_stag_namgu.sample.json`(+ `junggu`·`donggu`·`bukgu`·`ulju`), `kma_life_stag_empty.sample.json`(01) | ✅ | 2026-12-06 사람 저장, 키 없음 확인. 모두 18시 발표 `code "A09"` |

## 5. 기상청 ASOS 시간자료 (15057210) — PRD 10.5 (F-20, 검증 8.9)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 URL | `https://apis.data.go.kr/1360000/AsosHourlyInfoService/getWthrDataList` | ✅ | 2026-12-01 Probe(F-28b), fixture `asos_hourly.sample.json` |
| 요청 파라미터 | `ServiceKey`(대문자 S), `pageNo`, `numOfRows`, `dataType=JSON`, `dataCd=ASOS`, `dateCd=HR`, `startDt`·`endDt`(`YYYYMMDD`), `startHh`·`endHh`(`HH`), `stnIds` | ✅ | 2026-12-01. 끝 시각 포함(`startHh=01` ~ 다음 날 `endHh=00` → 24행) |
| 울산 지점번호 | `152` (`stnId "152"`, `stnNm "울산"`) | ✅ | 2026-12-01 (V-20). 1차 포털 CSV 지점 열과 같음 |
| 결과 코드·경로 | `response.header.resultCode` = `"00"`(`resultMsg "NORMAL_SERVICE"`), 레코드 `response.body.items.item[]`, `response.body.totalCount`(숫자) | ✅ | 에어코리아(`items[]`)와 다름 |
| 한 쪽 행 수·한 요청 기간 | `numOfRows=999`로 한 달(2026-06, 720행)을 한 쪽에 받음 | ✅ | 2026-12-01. **999보다 큰 값은 호출 안 함 → 최대값 ❓**. 한 요청에 한 달은 됨 |
| 시각 `tm` | `"YYYY-MM-DD HH:00"`, 00~23시. 자정은 다음 날 `"… 00:00"` | ✅ | 2026-12-01. 1차 CSV `일시`와 같은 형식 |
| 응답 값 형식 | 모든 필드 **문자열**. `ws` `"0.4"`(CSV는 `.4` — 숫자로는 같음), `dc10Tca` `"0"`~`"10"` | ✅ | 2026-12-01 |
| 풍향 `wd` | 1차 CSV와 같은 코드: 16방위 중심각을 10° 반올림한 값(`20, 50, 70, …, 340, 360`), **정온 = `"0"`** | ✅ | 2026-12-01. 2026-06 720행이 1차 CSV와 `wd`·`ws`·`dc10Tca`·QC 모두 같음(차이 0) → F-28 결정 1·1-1 그대로 적용 가능 |
| QC 플래그 | **`wdQcflg`**, **`wsQcflg`**(a 없음), 정상값 `""` | ✅ | 2026-12-01. 이전 표기 `wdQcflag`(S16·PRD 8.9.1·10.5·V-20)는 **틀림**(결정 J). 정상이 아닌 값의 뜻은 ❓(2026-06에는 없음) |
| 결측 표기(`wd`·`ws`·`dc10Tca`) | 이번 3년치에서 **결측 없음** | ✅ | 2026-12-02 확인(사람). 2단계 수집 `tools/data/api-20261202`: 2023-01-01 01시 ~ 2026-12-01 23시 48달 34,343시간 빠짐 없음, `wd`·`ws`·`dc10Tca` 빈칸 0, `wdQcflg`·`wsQcflg` 모두 `""`, `wd` 모두 코드표 안. 1차 CSV와 겹치는 8,736시간 숫자 차이 0. 결측이 생기면 어떤 표기인지는 여전히 모름 — 파서는 null을 빈 칸으로 바꾸고 기존 결측 처리(`toNum` → null)를 따름 |
| 그 밖의 응답 필드 | `rnum`, `stnId`, `stnNm`, `ta`, `rn`, `hm`, `pa`, `ps`, `ss`, `icsr`, `dsnw`, `dc10LmcsCa`, `vs`, `ts` 등(각 `*Qcflg`) | ✅ | 검증에는 쓰지 않음 |
| 한도 | 10,000건/일 | 📄 | S16. 초과 시 결과 코드 ❓ |

## 6. 에어코리아 — PRD 10.6

| 오퍼레이션 | 요청 파라미터 | 응답 필드 | 상태 |
|---|---|---|---|
| `getTMStdrCrdnt` | 읍면동명 (이름 ❓) | tmX, tmY (이름 ❓) | ❓ |
| `getNearbyMsrstnList` | `tmX`, `tmY` | 측정소명·거리 (이름 ❓) | 요청 📄(S18), 응답 ❓ |
| `getMsrstnList` (`MsrstnInfoInqireSvc`) | `serviceKey`, `returnType=json`, `numOfRows`, `pageNo`, `addr`(예: `울산`) | `response.body.items[]`: `stationName`, `addr`, `mangName`, `item`, `year`, **`dmX` = 위도, `dmY` = 경도**(문자열, WGS84 십진수 — 울산 값 35.x / 129.x로 확인) | ✅ 2026-12-01 22:22 (`save-fixtures.ps1 -Only airkorea_stations`, fixture `airkorea_stations.sample.json`, 울산 24곳). 이름 `X`가 위도인 점 주의 |
| `getMsrstnAcctoRltmMesureDnsty` (측정소별 실시간, ver 1.3) | `serviceKey`, `returnType`, `numOfRows`, `pageNo`, `stationName`, `dataTerm=3MONTH`, `ver` | 아래 6.2 | ✅ 2026-12-01 (`scripts/fetch-validation-data.ps1 -Probe`, fixture `airkorea_rltm_3month.sample.json`) — F-28b R 묶음. V-11(앱의 W-1 입력)은 시도별 실시간을 씀(6.1) |
| `getCtprvnRltmMesureDnsty` (시도별 실시간, ver 1.3) | `sidoName`, `returnType`, `numOfRows`, `pageNo`, `ver` | 아래 6.1 | ✅ 2026-11-29 (`scripts/save-fixtures.ps1`, fixture `airkorea_sido.sample.json`) |
| `getUlfptcaAlarmInfo` (`UlfptcaAlarmInqireSvc`, 미세먼지 경보 발령 현황) | `serviceKey`, `returnType=json`, `numOfRows`, `pageNo`, `year`, `itemCode`(`PM10`·`PM25`) | 아래 6.4 | ✅ 2026-12-06 `tools/air-probe.html`(사람 실행), fixture `airkorea_alarm_2026_pm10.sample.json`·`airkorea_alarm_2026_pm25.sample.json`·`airkorea_alarm_empty.sample.json`. 일일 500 📄 활용신청 화면 |
| `getOzAdvsryOccrrncInfo` (`OzYlwsndOccrrncInforInqireSvc`, 오존 주의보 발생정보) | `serviceKey`, `returnType=json`, `numOfRows`, `pageNo`, `year` | 아래 6.5 | ✅ 2026-12-06 `tools/air-probe.html`(사람 실행), fixture `airkorea_ozone_2026.sample.json`. 일일 500 📄. 황사(`getYlwsndAdvsryOccrrncInfo`)는 연결 안 함 |
| 장기 SO₂ 시간값 (검증용, API 아님) | — | 아래 6.3 | 📄 V-18 — 최종확정 내려받기 파일(사람 변환본) |

### 6.1 시도별 실시간 응답 (2026-11-29 fixture, 울산 24곳)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 결과 코드 | `response.header.resultCode` = `"00"` | ✅ | |
| 레코드 배열 | `response.body.items[]` (`item` 없이 바로 배열) | ✅ | 초단기실황(`items.item`)과 다름 |
| 측정소명·측정 시각 | `stationName`(예: `"여천동(울산)"`), `dataTime`(`"2026-11-29 09:00"`) | ✅ | 이름 원문 그대로 |
| 항목별 등급 | `pm10Grade`, `pm25Grade`, `o3Grade`, `no2Grade`, `so2Grade`, `coGrade` — 문자열 `"1"`~`"4"` | ✅ | fixture에는 "1"·"2"만 있음. 1 좋음 / 2 보통 / 3 나쁨 / 4 매우나쁨 → 파서 `js/api/airkorea.js` |
| PM 등급의 기준 | `pm10Grade`·`pm25Grade` = 24시간 평균(`*Value24`) 기준, `pm10Grade1h`·`pm25Grade1h` = 1시간 값 기준 | ✅ | 웅촌면 PM2.5 1시간 20 → Grade1h "2", 24시간 12 → Grade "1". **이 서비스는 `*Grade`를 쓴다**(F-REAL 결정, 2026-11-29) |
| 측정소 좌표 | 없음 | ✅ | 근접 측정소 자동 선택은 다음 카드 |
| 등급 결측 표기 | — | ❓ | V-22. fixture 24곳 모두 값 있음. 빈칸·null·그 밖의 값은 null로 처리 |
| 브라우저 직접 호출 | **허용**(2026-12-03, 127.0.0.1) | ✅ | 2026-12-03 21:10 `tools/cors-test.html`, Live Server 127.0.0.1:5500, 사람 실행(F-LIVE 1단계). HTTP 200, `"00"`/`resultMsg "NORMAL_CODE"`, `totalCount` 24 = 24행 |
| 한도 | 개발계정 **500건/일** | 📄 | 사람 확인 2026-12-03(data.go.kr 활용신청 상세, F-LIVE). 4개 API 중 가장 적음 → 앱은 예시 클릭당 1건 + 10분 메모리 캐시. 초과 시 결과 코드는 ❓(.claude/rules/api.md는 22) |

### 6.2 측정소별 실시간 `dataTerm=3MONTH` 응답 (2026-12-01 Probe, 덕신리)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 결과 코드·경로 | `response.header.resultCode` = `"00"`, 레코드 `response.body.items[]`(시도별과 같음), `totalCount`(숫자) | ✅ | |
| 기간·행 수 | 덕신리 `totalCount` **2,183** = 2026-09-02 01:00 ~ 2026-12-01 23:00(호출 23:37), 빠진 시각·중복 없음 | ✅ | 약 91일. **측정소마다 다를 수 있음** → 2단계 manifest에 측정소별로 기록 |
| 한 쪽 행 수 | `numOfRows=10000`에서 2,183행 전부 한 쪽 | ✅ | 3MONTH 전체가 한 쪽에 들어감. 실제 최대값은 ❓(10000은 받아들여짐) |
| 순서 | 최신 → 과거(내림차순) | ✅ | |
| 측정소명 | 항목에 **`stationName` 없음**(`mangName` `"도시대기"`만) | ✅ | 파서는 요청에 쓴 이름을 붙임 |
| 시각 `dataTime` | `"YYYY-MM-DD HH:00"`, 01~24시. **자정은 `"… 24:00"`**(다음 날 `00:00` 없음) | ✅ | 90일 중 `24:00` 90행. 1차 `akTimeKey` 규칙(24 → 다음 날 00:00)과 같음 |
| `so2Value` | 문자열, **소수 셋째 자리**(`"0.002"`) | ✅ | 1차·L 확정자료는 넷째 자리 → P90 근처 동점 증가(결정 I, R 보고서 한계) |
| `so2Flag`·결측 | 정상 `null`. 이번 응답에서 null이 아닌 값은 **`"통신장애"` 34행뿐이고, 그 행의 `so2Value`는 `"-"`** | ✅ | `so2Flag`가 null인데 숫자가 아닌 `so2Value` 행은 없음. 결정 G ①: `so2Flag`가 null이 아니면 제외. 다른 플래그 값(점검 등)은 2단계 11곳 응답에서 기록 |
| 그 밖의 필드 | `dataTime`, `mangName`, `so2Value`·`so2Grade`·`so2Flag`, `coValue`·`o3Value`·`no2Value`·`pm10Value`·`pm25Value`(+`*Grade`·`*Flag`), `pm10Value24`·`pm25Value24`, `pm10Grade1h`·`pm25Grade1h`, `khaiValue`·`khaiGrade` | ✅ | 검증에는 `dataTime`·`so2Value`·`so2Flag`만 씀 |
| 0건 | 없는 측정소 이름 → `resultCode "00"`, `totalCount 0`, `items []`(오류 코드 아님) | ✅ | fixture `airkorea_rltm_3month_empty.sample.json` |

### 6.3 최종확정 측정자료 연도별 파일 (L 묶음, API 아님)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 원본 | 에어코리아 통계정보 → 최종확정 측정자료 조회 → 확정자료 다운로드(월별 전국 xlsx) | 📄 | 사람이 내려받아 `tools/data/final/<연도>/`에 둠(저장소 제외) |
| 변환본 | `tools/data/final/airkorea_final_ulsan_{2023..2026}.csv` — UTF-8, 울산 전 측정소, 2023-01-01 01시 ~ 2026-06-30 24시, 중복 0 | 📄 | 사람 변환(2026-12-01). fixture `airkorea_final_ulsan.sample.csv` |
| 열 | `망,측정소코드,측정소명,측정일시,SO2,CO,O3,NO2,PM10,PM25` | 📄 | 파일 머리글 확인 |
| `측정일시` | `YYYYMMDDHH`, **01~24시**(24 → 다음 날 00시) | 📄 | 1차 CSV `날짜`와 같은 규칙(`:00`·구분자만 다름) |
| 값·결측 | 농도(SO2 ppm, 소수 넷째 자리), 결측 = **빈 칸** | 📄 | 1차 파일과 겹치는 15,264행 값 일치(사람 확인) |
| 측정소 변경 | 측정소코드 **238124**: 2023년 `야음동` → 2024-01부터 `선암동`(이전, 주소 다름) | 📄 | 측정소는 **이름으로** 고르므로 선암동은 2024-01 이후만 들어감(F-28b 결정) |

### 6.4 미세먼지 경보 발령 현황 응답 (2026-12-06 fixture)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 결과 코드·경로 | `response.header.resultCode "00"`(`resultMsg "NORMAL_CODE"`), 행 `response.body.items[]`, `response.body.totalCount`(숫자) | ✅ | 2026-12-06. 기상청(`items.item[]`)과 다름 |
| 쪽 | `numOfRows=100` → 2026 PM10 `totalCount 156`, 받은 행 100 → **2쪽 필요**. 최신 발령이 앞(4월 → 2월 순) | ✅ | 2026-12-06. 앱은 totalCount 보고 남은 쪽을 받음(사람 결정 12/6, 상한 10쪽) |
| 0건 | `{"totalCount":0,"items":[]}` + `"00"` — 오류 아님 | ✅ | 2026-12-06 `year=2027`(`airkorea_alarm_empty.sample.json`) |
| 행 필드 | `sn`, `districtName`(시도 짧은 이름, 울산 = `"울산"`), `moveName`(권역, 울산 = `"울산권역"`), `itemCode`(`"PM10"`), `issueGbn`(`"주의보"`/`"경보"`), `issueDate`(`YYYY-MM-DD`), `issueTime`(`HH:00`), `issueVal`, `clearDate`, `clearTime`, `clearVal`, `dataDate` | ✅ | 2026-12-06 PM10 100행. 모든 값 문자열. `dataDate`는 `issueDate`와 다를 때가 있음 → 발령은 `issueDate`+`issueTime` |
| 해제 | `clearDate`+`clearTime`. 다음 날 해제는 날짜가 바뀜(울산 2026-02-22 22:00 경보 → 02-23 00:00) | ✅ | 2026-12-06. **해제 전 행의 표기는 못 봄**(fixture에 없음) → 빈칸·null·없음이면 해제 안 됨으로 봄(사람 결정 12/6) |
| `itemCode=PM25` 응답 | PM10과 같은 모양(행 필드·경로·결과 코드 같음, 행 `itemCode "PM25"`). 2026 `totalCount 127`, 받은 행 100 → 2쪽. 울산 1행: 2026-03-24 08:00 주의보 → 03-25 14:00 해제, `moveName "울산권역"` | ✅ | 2026-12-06 `tools/air-probe.html`(사람 실행), fixture `airkorea_alarm_2026_pm25.sample.json`(키 없음). 앱은 행의 `itemCode` 대신 요청한 값을 씀(테스트 AKA-PM25) |
| 날짜·시각 검사 | 없는 날짜(예: `2026-02-30`)·시각 `00`~`23` 밖(`24:00` 포함)인 발령·해제 값이 있는 행은 버림 | 📄 | 사람 결정 12/6(R2). `24:00` 표기는 응답에서 못 봄 |
| 쪽 상한 | 10쪽(1,000행). 넘으면 전체 실패 → "경보 정보 확인 불가" | 📄 | 사람 결정 12/6(R1) |
| 연도 경계 | `year` 하나만 조회 → 12/31 발령·1/1 해제 전 경보는 1/1에 안 보일 수 있음 | — | 한계(보고서 "미룬 것") |

### 6.5 오존 주의보 발생정보 응답 (2026-12-06 fixture)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 결과 코드·경로·쪽 | 6.4와 같음(`items[]`, `"00"`/`NORMAL_CODE`). 2026 `totalCount 309`, 100행 → 4쪽 | ✅ | 2026-12-06 |
| 행 필드 | `sn`, `districtName`, `moveName`(권역·시군, 울산 = `"연안권"`·`"중북부권"`·`"서부권"`), `dataDate`(`YYYY-MM-DD`), `issueTime`·`clearTime`(**시만, 앞 0 없음** `"1"`~`"21"`), `issueLvl`, `issueVal`, `maxVal`, `clearVal` | ✅ | 2026-12-06 100행. **`clearDate`·항목 코드 없음** |
| 해제가 다음 날 | `clearTime < issueTime`인 행 3개(17→1, 21→2, 19→6) → 다음 날 해제로 봄 | 📄 | fixture 행 추정, 사람 승인 12/6 |
| `issueLvl` | 100행 모두 `"1"`, 발령 농도 .12~.17ppm(주의보 기준대) → `"1"` = 주의보만 인정, 그 밖은 단계 미상 | 📄 | fixture 추정, 사람 승인 12/6. 경보 이상 코드는 ❓ |
| 울산 권역 ↔ 구·군 | 대응표 없음 → 울산 어느 권역이든 발령 중이면 배너 + W-1, 배너에 권역 이름 | — | 사람 결정 12/6(한계) |
| 해제 전 행 표기 | — | ❓ | fixture에 없음 → 빈칸·없음이면 해제 안 됨 |

## 7. 행정안전부 대기배출시설 인허가 (15154973) — PRD 10.2.1 (빌드 전용)

| 항목 | 값 | 상태 |
|---|---|---|
| 요청 URL | `https://apis.data.go.kr/1741000/air_pollution_facility_installation/info` | ✅ 2026-11-24 |
| 요청 파라미터 | `serviceKey`, `pageNo`, `numOfRows`(최대 100), `returnType`, `cond[필드::연산자]` | ✅ |
| 응답 경로 | `response.body.items.item`, `response.body.totalCount` | ✅ |
| 쓸 필드 | `BPLC_NM`, `ROAD_NM_ADDR`, `LOTNO_ADDR`, `CRD_INFO_X`, `CRD_INFO_Y`(EPSG:5174), `SALS_STTS_CD`(`01` 영업/정상), `SALS_STTS_NM`, `BTP_NM`, `TPBIZ_SE_NM`, `MNG_NO` | ✅ |
| 저장 금지 | `BRNO`, `TELNO` | ✅ |
| 좌표 변환 | PRD 10.2.1 proj4 문자열(towgs84 포함) | ✅ 검증 완료 |

## 8. 한국산업단지공단 공장등록필지 (15087615) — PRD 10.2.2 (빌드 전용)

| 항목 | 값 | 상태 |
|---|---|---|
| 요청 URL | `.../B550624/fctryRegistLndpclInfo/getFctryLndpclService` | ✅ 2026-11-25 |
| 요청 파라미터 | `serviceKey`, `cmpnyNm`(필수), `pageNo`, `numOfRows`, `type` | ✅ |
| 응답 | `header.resultCode`="00", `body.items.item`: `fctryLndpclAr`, `spfcSeCodeNm`, `irsttNm` 등 | ✅ |
| 지번·필지 목록 | 없음 → 부지 경계 불가 | ✅ |
| 저장 금지 | `rprsntvNm`, `cmpnyTelno` — **응답에 요소로 들어 있음**(F-02c probe는 글자를 읽지 않음) | ✅ 2026-12-05 |
| 브라우저 직접 호출(CORS) | **허용** — HTTP 200 | ✅ 2026-12-05 `tools/fctry-probe.html`, Live Server, 사람 실행(F-02c 1b) |
| 응답 형식 | **항상 XML.** `type=json`·`_type=json`·`returnType=json`·형식 파라미터 없음 4가지 모두 XML, `resultCode "00"`/`NORMAL_SERVICE` | ✅ 2026-12-05 (같은 probe, "카프로") |
| 행 단위 | **1행 = 공장 1곳**(필지별 행 아님) | ✅ 2026-12-05 (같은 probe, 대한유화·카프로·한융금속) |
| `cmpnyNm` 검색 | **부분 일치** — 다른 지역 공장이 섞여 옴(예: "카프로" → 카프로코리아 순천). 쓰려면 주소로 울산을 골라야 함 | ✅ 2026-12-05 (같은 probe) |
| `fctryLndpclAr` (용지면적) | 울산 시험 4곳 중 **3곳 빈 값 또는 0**. 값이 있는 1곳(대한유화 온산)은 r = √(면적/π) ≈ 0.24km | ✅ 2026-12-05 (같은 probe). **F-02c에서 쓰지 않기로 함**(사람 결정 12/5 — A는 PRD 10.2.4 r 0.5km 일괄) |

## 9. 카카오맵 JS SDK — PRD 10.8

| 항목 | 상태 | 비고 |
|---|---|---|
| `services.Geocoder().addressSearch(query, callback)` | ✅ | 2026-12-03, `tests/fixtures/kakao_address.sample.json`(5건, `tools/kakao-probe.html`). 콜백 인자 `(result, status, pagination)` |
| `status` | ✅ | `kakao.maps.services.Status.OK` 값이 문자열 `"OK"`. 5건 모두 OK |
| 0건 응답 | ❓ | 아직 못 받음. 문서상 `Status.ZERO_RESULT`. ADDR-3 테스트는 `{ status: 'ZERO_RESULT' }` 모양으로 **가정** 표시. 확인 방법: 없는 주소(예: `울산 없는로 99999`)로 probe 실행 |
| 여러 건 응답 | ❓ | 아직 못 받음(5건 모두 `result` 1개). `pagination.totalCount`·`perPage`(10) 있음. 확인 방법: 흔한 도로명만(예: `중앙로`) probe 실행 |
| `result[].address_type` | ✅ | `"REGION"`(동·읍·리만 입력), `"ROAD_ADDR"`(도로명 + 건물번호). 지번 주소(`REGION_ADDR`)·`ROAD`는 문서상 값, 이번 응답엔 없음 📄 |
| `result[].address_name` | ✅ | 짧은 이름 표기(`"울산 남구 삼산로 274"`, 입력이 `울산광역시…`여도 `"울산 울주군 온산읍 덕신리"`) |
| `result[].x` / `result[].y` | ✅ | **x = 경도, y = 위도, 문자열**(`"129.337132415227"`, `"35.5389435517355"`). `address.x/y`, `road_address.x/y`도 같은 값 |
| `result[].road_address` | ✅ | `ROAD_ADDR`이면 객체, `REGION`이면 `null`. 필드: `address_name`, `region_1depth_name`, `region_2depth_name`, `region_3depth_name`, `road_name`, `main_building_no`, `sub_building_no`, `building_name`, `underground_yn`, `zone_no`, `x`, `y` |
| `result[].address` (지번) | ✅ | 두 유형 모두 객체. 필드: `address_name`, `region_1depth_name`, `region_2depth_name`, `region_3depth_name`, `region_3depth_h_name`, `b_code`, `h_code`, `main_address_no`, `sub_address_no`, `mountain_yn`, `x`, `y` |
| 지역 1단계 `region_1depth_name` | ✅ | **짧은 이름** `"울산"`·`"서울"`(`울산광역시` 아님) → 울산 판정은 `=== "울산"` |
| 지역 2단계 `region_2depth_name` | ✅ | `"남구"`, `"울주군"`, `"중구"` |
| 지역 3단계 `region_3depth_name` | ✅ | **법정동**. 읍·면 아래 리는 `"온산읍 덕신리"`처럼 읍+리 한 칸 |
| `address.region_3depth_h_name` | ✅ | **행정동**. 동·리만 입력한 `REGION`이면 빈 문자열일 수 있음(야음동·덕신리 `""`, 언양읍 `"언양읍"`). 도로명 `삼산로 274` → `"삼산동"`, `세종대로 110` → `"명동"`(법정동 `"태평로1가"`와 다름) |
| `services.Places().keywordSearch` | — | **쓰지 않음**(12/3 사람 결정: 도로명 주소만 받음). 응답 확인 안 함 |
| `kakao.maps.Circle`, `Polygon`, `Polyline` | 📄 | |
| Drawing 라이브러리 내보내기 형식 | ❓ | F-26. 대안 geojson.io |

## 10. Gemini (Google AI Studio) — PRD 11장

> 확인: 2026-12-05 사람 실행, `tools/gemini-probe.html`(F-15 1단계). fixture `tests/fixtures/gemini_explain.sample.json`(③ 생각 설정 없음, 12/5 13:25).
> **사용 모델: `models/gemini-3.5-flash-lite`** (12/5 사람 결정 — 무료 RPD 500), 생각 설정 없음. 별칭 `gemini-flash-latest`는 쓰지 않는다(② 30초 시간 초과).
> 오류 구분(12/5 사람 결정): 400 + `details[].reason` `API_KEY_INVALID` → 키 오류 / 그 밖의 400 → 요청 오류 / 429 → 한도 / 시간 초과·연결 오류 → 1회 재시도. 앱·평가 도구는 응답 `modelVersion`을 결과에 남긴다(화면·콘솔만, 저장 안 함).

| 항목 | 상태 | 비고 |
|---|---|---|
| 모델 목록 `GET https://generativelanguage.googleapis.com/v1beta/models` | ✅ | 12/5, 330ms. `models[].name`(`models/…` 형태), `supportedGenerationMethods`, `inputTokenLimit`, `outputTokenLimit`, `nextPageToken` |
| 호출 `POST …/v1beta/{models/모델}:generateContent` | ✅ | 12/5. 본문 `systemInstruction.parts[].text`, `contents[].role`·`parts[].text`, `generationConfig` |
| 키 전달: 헤더 `x-goog-api-key` (URL에 넣지 않음) | ✅ | 12/5 |
| 브라우저 직접 호출(CORS) | ✅ | 12/5 `gemini-3.5-flash` 200·1780ms, 헤더 키·`Content-Type: application/json`으로 통과 |
| `generationConfig.responseMimeType: "application/json"` + `responseSchema` | ✅ | 12/5 ③ 200, 응답 본문이 그대로 `JSON.parse` 성공·PRD 11.4 형식 맞음. 스키마 `type` OBJECT·ARRAY·STRING, `required`, `propertyOrdering`, `things_to_check`의 `minItems:1`·`maxItems:3`(probe 기본값 — 체크를 끄지 않은 실행) |
| 응답 본문 `candidates[0].content.parts[].text` (`thought: true`인 부분 제외) | ✅ | 12/5 fixture. 같은 part에 `thoughtSignature`(불투명 문자열)가 붙어 올 수 있음 — 쓰지 않음. 그 밖에 `candidates[0].index`, `usageMetadata.promptTokensDetails`·`serviceTier`, `responseId` |
| `candidates[0].finishReason` | ✅ | 12/5 |
| `usageMetadata.thoughtsTokenCount` | ✅ | 12/5: ② 124, ③ 1513 (생각 토큰 — 응답 시간에 큰 영향) |
| `modelVersion` — **요청 모델과 다를 수 있음** | ✅ | 12/5 ③ **첫 실행**(fixture 아님): 요청 `gemini-3.5-flash-lite` → 응답 `gemini-3.6-flash`. fixture 실행(12/5 13:25)은 `gemini-3.5-flash-lite`로 같음. 앱·평가 도구는 결과에 `modelVersion`을 남긴다(화면·콘솔만, 저장 안 함) |
| 응답 시간 | ✅ | 12/5 ③(PRD 11.2 예시 입력, 생각 설정 없음): 첫 실행 8691ms(생각 토큰 1513, modelVersion `gemini-3.6-flash`) → 생각 설정 비교 재실행에서 **2.6~2.9초·생각 토큰 0**. 앱 시간 초과는 PRD 11.5 10초 |
| 틀린 키 오류 | ✅ | 12/5 ④: HTTP 400, `error.status` `INVALID_ARGUMENT`, `error.details[]`의 `ErrorInfo` `reason: "API_KEY_INVALID"`. **키 오류는 상태 코드가 아니라 `reason`으로 판별**(400은 요청 형식 오류와 같음) |
| 429 한도 초과 | 📄 | 일부러 만들지 않음. Gemini API 문서의 오류 표: 429 `RESOURCE_EXHAUSTED` |
| 생각 설정 `generationConfig.thinkingConfig` | ✅ | 12/5 ②③ 사람 재실행(`gemini-3.5-flash-lite`): 설정 없음 → 생각 토큰 0·③ 2.6초 / `thinkingBudget: 0` → **HTTP 400 거부** / `thinkingLevel: "low"` → 설정 없음과 차이 없음. **앱은 넣지 않는다**(12/5 사람 결정) |
| 무료 한도 (AI Studio, 12/5) | ✅ | `gemini-3.5-flash-lite` RPM 15 · TPM 250K · RPD 500 / `gemini-3.8-flash` RPM 5 · TPM 250K · RPD 20 / `gemini-2.5-flash-lite` RPM 10 · TPM 250K · RPD 20 |

## 11. 브이월드 2D 데이터 API — 연속지적도 (조건부, PRD 10.2.8)

| 항목 | 상태 | 비고 |
|---|---|---|
| 인증키 발급 | ✅ | 2026-12-04 사람이 발급·승인(F-27). 키는 `js/config.js`의 `VWORLD_KEY`(gitignore), 도구는 입력칸으로 받음 |
| 요청 주소·오퍼레이션 | ✅ | `https://api.vworld.kr/req/data?service=data&version=2.0&request=GetFeature&data=LP_PA_CBND_BUBUN&format=json&crs=EPSG:4326&key=…&domain=…` (문서: [2D데이터 API 2.0 연속지적도](https://www.vworld.kr/dev/v4dv_2ddataguide2_s002.do?svcIde=cadastral), 실제 호출 2026-12-04 `tools/vworld-probe.html`) |
| 요청 파라미터 | ✅ | `geomFilter`는 **경도 먼저**: `POINT(lng lat)`, `BOX(minLng,minLat,maxLng,maxLat)` — 위도 먼저 보내면 NOT_FOUND(실제 호출). box·polygon 면적 **2km² 이하**(📄). `size` 최대 1000, `page`(📄). `crs`는 응답 좌표계, 기본 EPSG:4326(📄). `attrFilter`·`columns`·`buffer`는 안 씀 |
| 응답 구조 | ✅ | `response.status`(OK / NOT_FOUND / ERROR), `record`(total, current), `page`(total, current, size), `result.featureCollection`. 도형 **MultiPolygon**, 좌표 EPSG:4326 [경도, 위도], `featureCollection.crs`는 null. 오류 코드 목록은 📄(`INVALID_KEY`, `INCORRECT_KEY`(도메인 다름), `UNAVAILABLE_KEY`, `OVER_REQUEST_LIMIT`, `PARAM_REQUIRED`, `INVALID_TYPE`, `INVALID_RANGE`, `SYSTEM_ERROR`, `UNKNOWN_ERROR`) |
| 속성 필드 | ✅ | `gosi_year`, `pnu`, `jibun`, `bonbun`, `bubun`, `addr`, `gosi_month`, `jiga`(실제 응답). 문서의 `ag_geom`은 속성 목록에 없음(도형은 Feature의 `geometry`) |
| 지목(공장용지) 표기 | ✅ | **지목 전용 필드 없음.** `jibun` 끝 글자 = 지목 부호(예: 가짜 지번 `12-3장` = 공장용지, 문서 예시 `2-1대` = 대). 부호 규칙 출처: 「공간정보의 구축 및 관리 등에 관한 법률 시행규칙」 제64조 — 지목은 첫 글자로 표기하되 공장용지·주차장·하천·유원지는 둘째 글자(장·차·천·원)(사람 확인 12/4) + 1단계 실제 응답. 고려아연 둘레 1km² 66필지의 끝 글자 분포: 장 14 · 도 18 · 철 11 · 천 6 · 잡 6 · 제 4 · 답 4 · 전 2 · 구 1. F-27은 끝 글자 "장"만 쓴다(사람 결정 12/4) |
| BOX 반환 방식 | ✅ | **BOX는 걸친 필지를 자르지 않고 통째로 반환한다.** 근거(사람 확인 12/5): ① 1단계 probe 상자 조회에서 첫 꼭짓점이 BOX 남쪽 경계보다 약 320m 바깥(상자 밖 꼭짓점이 그대로 옴) ② 이어 붙임 30m 때 SK 구역 19.22km² > 받은 9타일 면적 17.64km². F-27 가장자리 검사(`js/core/sites.js` SITE-7 `edge`)가 이 성질에 기댄다 |
| 페이지 처리 | ✅ | 1km² 상자 66건 → `size=1000`에서 `page.total` 1. 1.4km 상자(1.96km²)도 1쪽 예상, `page.total > 1`이면 다음 쪽을 받는다 |
| 도메인 | ✅ | `domain=http://127.0.0.1:5500`(키 발급 URL)으로 정상 |
| 브라우저 직접 호출(CORS) | ✅ | **`fetch`는 CORS 차단, JSONP(`callback`)는 성공.** JSONP는 앱의 `js/api/vworld.js` 한 파일에서만 쓴다(PRD v0.8.4 10.2.8 — 앱 실행 때 조회, 응답은 저장하지 않음) |
| 결과 공개 범위(이용 조건) | ✅ | V-21(2026-12-04, PRD [S42] 이용약관 제19조 ④·⑥, 제13조 ⑦·⑧). **저장하지 않음 — 앱 실행 때 받아 메모리에서만 구역을 만든다**(원문·필지·외곽 좌표 모두 저장소·브라우저 저장소에 두지 않음). 저장소에는 단지 정의(`data/complexes.json`)만. 출처는 지도 범례에 표기 |

### 11.1 광역시도 경계 (UI-7 지도 덮개용)

문서: [2D데이터 API 2.0 광역시도](https://www.vworld.kr/dev/v4dv_2ddataguide2_s002.do?svcIde=adsido) (2026-12-11 확인, 갱신일 2026-11-11, 제공처 행정안전부)

| 항목 | 상태 | 비고 |
|---|---|---|
| 레이어 이름 | ✅ | `data=LT_C_ADSIDO_INFO` — 2026-12-11 사람 실행(`tools/vworld-probe.html` ③) `status` OK. 요청 주소·나머지 파라미터는 11절 연속지적도와 같은 이름 |
| 속성 필드 | 📄 | `ctprvn_cd`(행정구역코드), `ctp_kor_nm`(광역시도명, 문서 예 "서울특별시"), `ctp_eng_nm`(영문명), `ag_geom`(도형) |
| 조회 조건 | ✅ | `geomFilter=POINT(경도 위도)` — 점을 품은 시도 1건(`record.total` 1). `attrFilter`는 안 씀(📄): `ctprvn_cd`·`ctp_kor_nm`은 `attrFilter`만으로도 검색 가능 |
| 도형 종류 | ✅ | `MultiPolygon` — 해안가 작은 조각 여러 개 포함 |
| 응답 크기·시간 | ✅ | 약 349,000자(약 350KB), 76ms, JSONP 1회로 모두 받음. 앱 실행 때 0.2~0.7초(2026-12-13 앱 콘솔 기준, 단순화 포함) |
| 울산의 `ctp_kor_nm` 값 | ❓ | 정확한 값은 확인하지 않음. **포함 검사로 대신함**(사람 결정 2026-12-11): 응답이 1건이고 이름에 "울산"이 들어 있을 때만 경계를 씀. 아니면 상자 덮개. 2026-12-13 앱 실행에서 포함 검사 통과(경계 덮개로 그려짐). 정확한 값 확인 방법: 프로브 ③ 요약의 "시도 1 속성" 줄 |
| 조각 수·꼭짓점 수 | ✅ | 2026-12-13 앱 콘솔(`js/main.js` startMask, 개수만): 조각 **17개** 중 50m 단순화 뒤 0.05km² 이상 **2개** 사용, 꼭짓점 **8,949 → 단순화 720**. 좌표는 적지 않음 |

## 12. 에어코리아 측정소 '확인됨' 판단 (PRD 8.4.1, v0.8)

| 항목 | 상태 | 비고 |
|---|---|---|
| PM10·PM2.5 항목별 등급 필드명·코드값 | ✅ | 6.1절(시도별 실시간, 2026-11-29). '확인됨' = 응답 있음 + 두 등급 모두 있음. 경보 응답은 ❓ |
| 등급 결측 빈도 | ❓ | V-22. 며칠치 응답으로 확인 |
