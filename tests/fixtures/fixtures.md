# fixtures 호출 기록

- 호출 시각: 2026-11-29 09:52 KST

- tms_ulsan.sample.json — 굴뚝 TMS 울산 전체 — **11/23 23:30 수집본으로 대체**(11/29 09:52 호출은 전국·울산 모두 totalCount 0 — 서비스 쪽 빈 응답). 420개 배출구·92개 사업장, 상태 문자열 포함, 민감 항목 없음. 원본: Data Searching/out/tms_ulsan.json
- kma_ncst.sample.json — 기상청 초단기실황 울산 남구(nx=102, ny=84) 20261129 0800 — 정상
- kma_fcst.sample.json — 기상청 초단기예보 울산 남구(nx=102, ny=84) 20261129 0800 (하늘상태 SKY, V-19) — 정상
- airkorea_sido.sample.json — 에어코리아 시도별 실시간 측정정보 울산 전체 측정소(등급 필드 V-11) — 정상

요청 파라미터는 scripts/save-fixtures.ps1 참고. serviceKey는 저장하지 않음.
