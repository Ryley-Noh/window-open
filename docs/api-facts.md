# API 확인 상태표

> 에이전트는 이 표에서 **✅ 또는 📄** 인 파라미터·필드만 코드에 쓴다. ❓이면 코드를 쓰지 말고 TODO(V-xx)를 남긴다.
> 갱신: api-verifier 에이전트 또는 사람. 근거는 PRD v0.6 10장 (2026-11-25 기준). 최근 갱신: 2026-12-01 3절(V-19, 초단기예보).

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
| 단위 | — | ❓ | 기술문서 `open_api_기술문서_cleansys.docx` 확인 |
| 좌표·주소·유량·온도 | 없음 | ✅ | 위치는 `facilities.json` |
| 한도 | 개발계정 5,000건/일 | 📄 | S6 |
| fixture | `tests/fixtures/tms_ulsan.sample.json` | ✅ | 저장됨: 2026-11-23 23:30 울산 전체 420건(배출구 420개·사업장 92곳), 상태 문자열 포함, 민감 항목 없음 |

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

## 4. 기상청 생활기상지수 4.0 — 대기정체지수 — PRD 10.4

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 단계값 | 25 낮음 / 50 보통 / 75 높음 / 100 매우높음 | 📄 | S9 |
| 오퍼레이션명·요청 파라미터 | 지점코드(행정구역 코드), 발표시각 | ❓ | 기술문서 |
| 응답 필드(오늘·내일 값) | — | ❓ | 호출 |

## 5. 기상청 ASOS 시간자료 (15057210) — PRD 10.5 (F-20, 검증 8.9)

| 항목 | 값 | 상태 | 근거·비고 |
|---|---|---|---|
| 요청 파라미터 | `ServiceKey`, `pageNo`, `numOfRows`, `dataType`, `dataCd=ASOS`, `dateCd=HR`, `startDt`, `startHh` | 📄 | S16. 종료일시·지점번호 파라미터명은 ❓ |
| 응답 필드 | `wd`, `ws`, `dc10Tca`, `wdQcflag` | 📄 | S16. 단위·결측 표기 ❓ |
| 울산 지점번호 | — | ❓ | V-20 |
| 한도 | 10,000건/일 | 📄 | S16 |

## 6. 에어코리아 — PRD 10.6

| 오퍼레이션 | 요청 파라미터 | 응답 필드 | 상태 |
|---|---|---|---|
| `getTMStdrCrdnt` | 읍면동명 (이름 ❓) | tmX, tmY (이름 ❓) | ❓ |
| `getNearbyMsrstnList` | `tmX`, `tmY` | 측정소명·거리 (이름 ❓) | 요청 📄(S18), 응답 ❓ |
| `getMsrstnList` | 시도 등 ❓ | 좌표(WGS84 여부 ❓) | ❓ |
| `getMsrstnAcctoRltmMesureDnsty` | `stationName`, `dataTerm` | 항목별 값·**등급 필드와 코드값** ❓ | 요청 📄(S18), 응답 ❓ — **V-11 (W-1 입력, MVP 필수)** |
| `getCtprvnRltmMesureDnsty` (시도별 실시간, ver 1.3) | `sidoName`, `returnType`, `numOfRows`, `pageNo`, `ver` | 아래 6.1 | ✅ 2026-11-29 (`scripts/save-fixtures.ps1`, fixture `airkorea_sido.sample.json`) |
| 미세먼지 경보 / 오존 발생정보 | ❓ | 발령·해제 표시 ❓ | ❓ |
| 1년 SO₂ 시간값 (검증용) | — | 시각 표기(1~24시 여부) ❓ | ❓ V-18 |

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
| 저장 금지 | `rprsntvNm`, `cmpnyTelno` | ✅ |

## 9. 카카오맵 JS SDK — PRD 10.8

| 항목 | 상태 | 비고 |
|---|---|---|
| `services.Geocoder().addressSearch` | 📄 | 읍면동명이 담긴 응답 필드명 ❓ |
| `kakao.maps.Circle`, `Polygon`, `Polyline` | 📄 | |
| Drawing 라이브러리 내보내기 형식 | ❓ | F-26. 대안 geojson.io |

## 10. Gemini (Google AI Studio) — PRD 11장

| 항목 | 상태 | 비고 |
|---|---|---|
| `generationConfig.responseMimeType: "application/json"` 지원 | ❓ | 쓸 모델에서 확인 |
| 무료 한도 | ❓ | AI Studio에서 확인 후 날짜와 함께 기록 |

## 11. 브이월드 2D 데이터 API — 연속지적도 (조건부, PRD 10.2.8)

| 항목 | 상태 | 비고 |
|---|---|---|
| 인증키 발급 | ❓ | 2026-11-28 기준 신규 발급 불가(V-15). 12/7까지 발급되면 반영 |
| 필지 조회 오퍼레이션·요청 파라미터 | ❓ | 키 발급 후 기술문서로 확인. **추측해서 코드 쓰지 않음** |
| 지목(공장용지) 필드명 | ❓ | 위와 같음 |
| 결과 공개 범위(이용 조건) | ❓ | V-21. 저장소에는 단순화한 외곽 + `site_id`만 |

## 12. 에어코리아 측정소 '확인됨' 판단 (PRD 8.4.1, v0.8)

| 항목 | 상태 | 비고 |
|---|---|---|
| PM10·PM2.5 항목별 등급 필드명·코드값 | ✅ | 6.1절(시도별 실시간, 2026-11-29). '확인됨' = 응답 있음 + 두 등급 모두 있음. 경보 응답은 ❓ |
| 등급 결측 빈도 | ❓ | V-22. 며칠치 응답으로 확인 |
