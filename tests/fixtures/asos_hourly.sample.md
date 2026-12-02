# asos_hourly.sample.json

- 호출: 2026-12-01 23:37 KST, `scripts/fetch-validation-data.ps1 -Probe` (원본: `tools/data/api-20261201/probe/B1_asos_20260618.json`)
- 요청: `1360000/AsosHourlyInfoService/getWthrDataList?pageNo=1&numOfRows=30&dataType=JSON&dataCd=ASOS&dateCd=HR&startDt=20260618&startHh=01&endDt=20260619&endHh=00&stnIds=152` (ServiceKey 제거)
- 응답 원문 그대로(24행, 자르지 않음): 2026-06-18 01:00 ~ 2026-06-19 00:00
  - 정온 코드 `wd: "0"` 8행(모두 `ws` < 0.5), 자정은 `"2026-06-19 00:00"`
  - `wdQcflg`·`wsQcflg` 모두 `""`
  - 1차 포털 CSV(`asos_ulsan152_2025-12_2026-11.csv`)의 같은 시각 행과 `wd`·`ws`·`dc10Tca`·QC가 숫자로 모두 같음(2026-06 720행 전체 비교, 차이 0)
