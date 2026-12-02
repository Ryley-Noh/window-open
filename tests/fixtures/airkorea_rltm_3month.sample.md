# airkorea_rltm_3month.sample.json · airkorea_rltm_3month_empty.sample.json

- 호출: 2026-12-01 23:37 KST, `scripts/fetch-validation-data.ps1 -Probe` (원본: `tools/data/api-20261201/probe/`, 저장소 제외)
- 요청: `ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty?returnType=json&numOfRows=10000&pageNo=1&stationName=덕신리&dataTerm=3MONTH&ver=1.3` (serviceKey 제거)
- `airkorea_rltm_3month.sample.json`: 위 응답(덕신리 2,183행)에서 `items`만 **연속 24행**으로 자름 — 2026-11-26 11:00 → 2026-11-25 12:00(응답 순서 그대로 최신 → 과거)
  - `"2026-11-25 24:00"` 1행(자정 표기), `so2Flag: "통신장애"` + `so2Value: "-"` 2행(11-25 12:00·13:00) 포함
  - `header`·`totalCount`(2183)·`numOfRows`는 원문 그대로 — 자른 뒤 `items.length`와 다름
- `airkorea_rltm_3month_empty.sample.json`: `stationName=없는측정소` 응답 원문(`resultCode "00"`, `totalCount 0`, `items []`)
