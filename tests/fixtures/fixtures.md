# fixtures 호출 기록

파일마다 한 줄. 같은 파일을 다시 받으면 그 줄만 바뀐다(`scripts/save-fixtures.ps1`).

- tms_ulsan.sample.json — 굴뚝 TMS 울산 전체 — **11/23 23:30 수집본으로 대체**(11/29 09:52 호출은 전국·울산 모두 totalCount 0 — 서비스 쪽 빈 응답). 420개 배출구·92개 사업장, 상태 문자열 포함, 민감 항목 없음. 원본: Data Searching/out/tms_ulsan.json — (2026-11-29 09:52 KST)
- kma_ncst.sample.json — 기상청 초단기실황 울산 남구(nx=102, ny=84) 20261129 0800 — 정상 (2026-11-29 09:52 KST)
- kma_fcst.sample.json — 기상청 초단기예보 울산 남구(nx=102, ny=84) 20261129 0800 (하늘상태 SKY, V-19) — 정상 (2026-11-29 09:52 KST)
- airkorea_sido.sample.json — 에어코리아 시도별 실시간 측정정보 울산 전체 측정소(등급 필드 V-11) — 정상 (2026-11-29 09:52 KST)
- airkorea_stations.sample.json — 에어코리아 측정소정보 울산 측정소 목록(좌표, F-28·근접 측정소) — 정상 (2026-12-01 22:22 KST)
- airkorea_rltm_3month.sample.json · airkorea_rltm_3month_empty.sample.json — 에어코리아 측정소별 실시간 덕신리 3MONTH(24행으로 자름) · 없는 측정소 0건 응답(F-28b R 묶음) — `scripts/fetch-validation-data.ps1 -Probe`, 메모 `airkorea_rltm_3month.sample.md` (2026-12-01 23:37 KST)
- asos_hourly.sample.json — 기상청 ASOS 시간자료 지점 152, 2026-06-18 01시 ~ 06-19 00시 24행(F-28b L·R 묶음) — `scripts/fetch-validation-data.ps1 -Probe`, 메모 `asos_hourly.sample.md` (2026-12-01 23:37 KST)
- airkorea_final_ulsan.sample.csv — 에어코리아 최종확정 연도별 파일(사람 변환본)에서 고른 96행(F-28b L 묶음) — API 아님, 메모 `airkorea_final_ulsan.sample.md` (2026-12-01)
- kakao_address.sample.json — 카카오맵 JS SDK services.Geocoder().addressSearch 응답 5건(울산 남구 야음동 · 울산광역시 울주군 온산읍 덕신리 · 언양읍 · 삼산로 274 · 서울 중구 세종대로 110), 모두 status OK·1건. tools/kakao-probe.html 결과(같은 5건 2회 중 첫 회만), 키 없음 (2026-12-03 23:51 KST)
- gemini_explain.sample.json — Gemini generateContent 응답 1건(models/gemini-3.5-flash-lite, 생각 설정 없음, responseMimeType JSON + responseSchema, 입력 = PRD 11.2 예시 JSON — 실명·주소 없음). tools/gemini-probe.html ③ 원문 응답 복사, 키 없음. modelVersion gemini-3.5-flash-lite, finishReason STOP (2026-12-05 13:25 KST)

요청 파라미터는 scripts/save-fixtures.ps1 · scripts/fetch-validation-data.ps1 참고. serviceKey는 저장하지 않음.
