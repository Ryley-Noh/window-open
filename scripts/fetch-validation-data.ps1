# scripts/fetch-validation-data.ps1 — F-28b 검증 자료 수집 (사람이 실행)
# 1단계 -Probe: 확인용 호출 6건 → <OutDir>/probe/ (응답 원문 + probe-manifest.json) — 2026-12-01 실행 끝
# 2단계(기본): 전체 수집 → <OutDir>/asos/, <OutDir>/ak/, <OutDir>/manifest.json
#   - ASOS(L·R 공통): -From ~ -To를 달 단위로 요청. 이미 받은 달은 건너뜀(이어받기). 정상이 아닌 응답(한도 초과 포함)이면 그 자리에서 멈춤
#   - 에어코리아 R: 측정소 11곳 × dataTerm=3MONTH. 이미 받은 측정소는 건너뜀(-RefreshAk로 다시 받기 — 기간이 바뀜)
# 키는 실행할 때 입력받고 파일에 남기지 않는다(manifest의 요청 URL은 {KEY}로 가림). 응답은 원문 그대로 저장.
# 저장 폴더 tools/data/는 .gitignore로 저장소에서 제외된다.
# 실행: powershell -ExecutionPolicy Bypass -File scripts\fetch-validation-data.ps1
#       이어받기(다음 날): 같은 명령에 -OutDir tools\data\api-YYYYMMDD (처음 폴더)

param(
  [switch]$Probe,
  [string]$OutDir = '',
  [string]$From = '2023-01-01',   # ASOS 시작일(L 묶음 첫날)
  [string]$To = '',               # ASOS 마지막 날(포함). 기본 = 어제
  [switch]$SkipAsos,
  [switch]$SkipAk,
  [switch]$RefreshAk
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

# ---------- 엔드포인트·페이지 크기 (docs/api-facts.md 근거) ----------
# 에어코리아 측정소별 실시간: 6절·6.2 ✅ 2026-12-01. numOfRows=10000에서 3MONTH(2,183행)가 한 쪽에 다 들어옴
$AK_URL  = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty'
$AK_ROWS = 10000
# ASOS 시간자료: 5절 ✅ 2026-12-01. numOfRows=999로 한 달(720행)을 한 쪽에 받음. 999보다 큰 값은 미확인 → 999
$ASOS_URL    = 'https://apis.data.go.kr/1360000/AsosHourlyInfoService/getWthrDataList'
$ASOS_END_DT = 'endDt'
$ASOS_END_HH = 'endHh'
$ASOS_STN    = 'stnIds'
$ASOS_STN_ID = '152'   # 울산 (V-20 ✅)
$ASOS_ROWS   = 999

# F-28b 카드: 측정소 11곳(이름은 airkorea_stations.sample.json 원문). 도로변 4곳 제외(한계 14)
$STATIONS = @('부곡동(울산)', '여천동(울산)', '덕신리', '선암동', '상남리', '삼산동', '신정동', '대송동', '효문동', '약사동', '성남동')

# ---------- 폴더 ----------
$now = Get-Date
if (-not $OutDir) { $OutDir = Join-Path $root ('tools\data\api-' + $now.ToString('yyyyMMdd')) }
elseif (-not [IO.Path]::IsPathRooted($OutDir)) { $OutDir = Join-Path $root $OutDir }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$raw = Read-Host 'data.go.kr 일반 인증키(Decoding) 붙여넣기'
$k = [uri]::EscapeDataString($raw.Trim())
$raw = $null

$utf8 = New-Object System.Text.UTF8Encoding($false)
function Save-Json($obj, [string]$path) { [IO.File]::WriteAllText($path, ($obj | ConvertTo-Json -Depth 8), $utf8) }

# 응답 텍스트 → 판정용 요약. 에어코리아는 items[], ASOS는 items.item[] (api-facts 5절·6.2)
function Read-Response([string]$file) {
  $text = Get-Content $file -Raw -Encoding UTF8
  $s = [ordered]@{ ok = $false; resultCode = $null; totalCount = $null; items = $null; json = $null; head = $text.Substring(0, [Math]::Min(200, $text.Length)) }
  $s.ok = ($text -match '"resultCode"\s*:\s*"0+"') -and -not ($text -match '"totalCount"\s*:\s*0\b')
  try { $json = $text | ConvertFrom-Json } catch { $json = $null }
  if ($json -and $json.response) {
    $s.json = $json
    $s.resultCode = $json.response.header.resultCode
    $s.totalCount = $json.response.body.totalCount
    $it = $json.response.body.items
    if ($it -is [array]) { $s.items = $it.Count }              # 에어코리아: items가 배열 (Probe의 "행=1" 표시 버그 수정)
    elseif ($it -and $it.item) { $s.items = @($it.item).Count } # ASOS: items.item
    else { $s.items = 0 }
  }
  return $s
}

# ---------- 1단계: Probe ----------
if ($Probe) {
  $probeDir = Join-Path $OutDir 'probe'
  New-Item -ItemType Directory -Force -Path $probeDir | Out-Null
  $enc = { param($s) [uri]::EscapeDataString($s) }
  $deoksin = & $enc '덕신리'
  $noStation = & $enc '없는측정소'
  function New-AkUrlP([string]$station, [int]$rows, [int]$page) {
    "$AK_URL`?serviceKey={KEY}&returnType=json&numOfRows=$rows&pageNo=$page&stationName=$station&dataTerm=3MONTH&ver=1.3"
  }
  function New-AsosUrlP([string]$startDt, [string]$startHh, [string]$endDt, [string]$endHh, [int]$rows) {
    "$ASOS_URL`?ServiceKey={KEY}&pageNo=1&numOfRows=$rows&dataType=JSON&dataCd=ASOS&dateCd=HR&startDt=$startDt&startHh=$startHh&$ASOS_END_DT=$endDt&$ASOS_END_HH=$endHh&$ASOS_STN=$ASOS_STN_ID"
  }
  $pm = [ordered]@{ script = 'scripts/fetch-validation-data.ps1 -Probe'; calledAt = $now.ToString('yyyy-MM-dd HH:mm') + ' KST'; note = '요청 URL의 serviceKey는 {KEY}로 가림. 응답은 원문 그대로 저장(가공 없음)'; calls = @() }
  function Invoke-Probe([string]$name, [string]$desc, [string]$urlTemplate) {
    $file = Join-Path $probeDir ($name + '.json')
    Write-Host "→ $name — $desc"
    $entry = [ordered]@{ name = $name; desc = $desc; request = $urlTemplate; file = "probe/$name.json"; status = '실패'; bytes = 0; resultCode = $null; totalCount = $null; items = $null }
    $json = $null
    try {
      Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri $urlTemplate.Replace('{KEY}', $k) -OutFile $file
      $s = Read-Response $file
      $entry.bytes = (Get-Item $file).Length; $entry.resultCode = $s.resultCode; $entry.totalCount = $s.totalCount; $entry.items = $s.items; $json = $s.json
      if ($s.ok) { $entry.status = '정상'; Write-Host "   저장됨 ($($entry.bytes) bytes, totalCount=$($s.totalCount), 이번 쪽 행=$($s.items))" -ForegroundColor Green }
      else { $entry.status = '확인 필요'; Write-Host "   응답은 받았지만 정상 코드가 아니거나 0건 — 파일을 열어 확인하세요 ($($entry.bytes) bytes)" -ForegroundColor Yellow; Write-Host ('   ' + $s.head) }
    } catch { Write-Host "   실패: $($_.Exception.Message)" -ForegroundColor Red }
    $script:pm.calls += $entry
    Start-Sleep -Milliseconds 300
    return $json
  }
  $a1 = Invoke-Probe 'A1_ak_deoksin_p1' '덕신리 3MONTH 1쪽 100행 — 응답 경로·totalCount·dataTime·결측·so2Flag' (New-AkUrlP $deoksin 100 1)
  $total = $null
  if ($a1 -and $a1.response -and $a1.response.body.totalCount) { $total = [int]$a1.response.body.totalCount }
  if ($total -and $total -gt 100) {
    $last = [int][Math]::Ceiling($total / 100)
    [void](Invoke-Probe 'A1_ak_deoksin_last' "덕신리 3MONTH 마지막 쪽(pageNo=$last) — 가장 오래된 dataTime" (New-AkUrlP $deoksin 100 $last))
  } else { Write-Host '→ A1_ak_deoksin_last — 건너뜀(A1에서 totalCount를 읽지 못했거나 100행 이하)' -ForegroundColor Yellow }
  [void](Invoke-Probe 'A2_ak_deoksin_10000' '덕신리 3MONTH numOfRows=10000 — 한 쪽 최대 행 수' (New-AkUrlP $deoksin 10000 1))
  [void](Invoke-Probe 'A3_ak_nostation' '없는 측정소 이름 — 0건·오류 코드' (New-AkUrlP $noStation 100 1))
  [void](Invoke-Probe 'B1_asos_20260618' 'ASOS 2026-06-18 01시~06-19 00시 — tm·wd 형식·QC 필드·dc10Tca·결측 (1차 CSV와 비교)' (New-AsosUrlP '20260618' '01' '20260619' '00' 30))
  [void](Invoke-Probe 'B2_asos_202606_999' 'ASOS 2026-06 한 달 numOfRows=999 — 한 쪽 최대 행 수·한 요청 기간' (New-AsosUrlP '20260601' '01' '20260701' '00' 999))
  Save-Json $pm (Join-Path $probeDir 'probe-manifest.json')
  $k = $null
  Write-Host ''
  Write-Host "끝. 폴더: $probeDir" -ForegroundColor Cyan
  exit 0
}

# ---------- 2단계: 전체 수집 ----------
$asosDir = Join-Path $OutDir 'asos'
$akDir = Join-Path $OutDir 'ak'
New-Item -ItemType Directory -Force -Path $asosDir, $akDir | Out-Null
$mfPath = Join-Path $OutDir 'manifest.json'

# 이전 manifest가 있으면 이어 쓴다 (PSCustomObject → 순서 있는 해시)
function ConvertTo-Hash($o) {
  $h = [ordered]@{}
  if ($o) { foreach ($p in $o.PSObject.Properties) { $h[$p.Name] = $p.Value } }
  return $h
}
$mf = [ordered]@{ script = 'scripts/fetch-validation-data.ps1'; note = '요청 URL의 serviceKey는 {KEY}로 가림. 응답은 원문 그대로 저장(가공은 도구에서)'; runs = @(); asos = [ordered]@{}; ak = [ordered]@{} }
if (Test-Path $mfPath) {
  $old = Get-Content $mfPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($old.runs) { $mf.runs = @($old.runs) }
  $mf.asos = ConvertTo-Hash $old.asos
  $mf.ak = ConvertTo-Hash $old.ak
}
$stamp = $now.ToString('yyyy-MM-dd HH:mm') + ' KST'

$fromDate = [datetime]::ParseExact($From, 'yyyy-MM-dd', $null)
$yesterday = $now.Date.AddDays(-1)
$toDate = if ($To) { [datetime]::ParseExact($To, 'yyyy-MM-dd', $null) } else { $yesterday }
if ($toDate -gt $yesterday) { $toDate = $yesterday; Write-Host "-To는 어제($($yesterday.ToString('yyyy-MM-dd')))까지로 줄임 — ASOS 시간자료는 전날까지 제공" -ForegroundColor Yellow }
$mf.runs += [ordered]@{ calledAt = $stamp; from = $fromDate.ToString('yyyy-MM-dd'); to = $toDate.ToString('yyyy-MM-dd') }
Save-Json $mf $mfPath

# --- ASOS: 달 단위. 시작 = 그 달 1일(또는 From) 01시, 끝 = 다음 달 1일(또는 To 다음 날) 00시 → 1~24시 구간과 같음 ---
$stopped = $false
if (-not $SkipAsos) {
  $months = @()
  $m = New-Object DateTime ($fromDate.Year, $fromDate.Month, 1)   # 자정(Get-Date -Day는 지금 시각이 붙어 -To가 1일이면 그 달이 빠짐)
  while ($m -le $toDate) { $months += $m; $m = $m.AddMonths(1) }
  Write-Host "ASOS 지점 $ASOS_STN_ID — $($fromDate.ToString('yyyy-MM-dd')) ~ $($toDate.ToString('yyyy-MM-dd')), $($months.Count)달" -ForegroundColor Cyan
  $done = 0; $skipped = 0
  for ($i = 0; $i -lt $months.Count; $i++) {
    $mStart = $months[$i]
    $ym = $mStart.ToString('yyyy-MM')
    $s = if ($mStart -lt $fromDate) { $fromDate } else { $mStart }
    $eDay = $mStart.AddMonths(1).AddDays(-1)
    if ($eDay -gt $toDate) { $eDay = $toDate }
    $startDt = $s.ToString('yyyyMMdd')
    # 끝 시각: 보통은 다음 날 00시(1~24시 규칙과 같음). 끝 날이 어제면 '오늘 00시' 대신 '어제 23시'까지만 요청한다
    # (사람 결정 12/2: ASOS 시간자료는 전날까지 제공 — 오늘 00시를 요청해 매일 같은 달에서 멈추는 것 방지. 어제 24시 1시간은 다음 수집 때 받음)
    if ($eDay -ge $yesterday) { $endDt = $eDay.ToString('yyyyMMdd'); $endHh = '23' } else { $endDt = $eDay.AddDays(1).ToString('yyyyMMdd'); $endHh = '00' }
    $prev = $mf.asos[$ym]
    # 이어받기: 같은 기간을 정상으로 다 받은 달은 건너뜀(파일도 있어야 함)
    if ($prev -and $prev.startDt -eq $startDt -and $prev.endDt -eq $endDt -and $prev.endHh -eq $endHh -and $prev.status -eq '정상' -and
        (@($prev.files) | Where-Object { -not (Test-Path (Join-Path $OutDir $_)) }).Count -eq 0) { $skipped++; continue }
    $files = @(); $codes = @(); $total = $null; $rows = 0; $page = 1; $ok = $true
    do {
      $rel = "asos/$($ym)_p$('{0:D2}' -f $page).json"
      $url = "$ASOS_URL`?ServiceKey={KEY}&pageNo=$page&numOfRows=$ASOS_ROWS&dataType=JSON&dataCd=ASOS&dateCd=HR&startDt=$startDt&startHh=01&$ASOS_END_DT=$endDt&$ASOS_END_HH=$endHh&$ASOS_STN=$ASOS_STN_ID"
      try {
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri $url.Replace('{KEY}', $k) -OutFile (Join-Path $OutDir $rel)
        $r = Read-Response (Join-Path $OutDir $rel)
      } catch { $r = [ordered]@{ ok = $false; resultCode = $null; head = $_.Exception.Message } }
      $files += $rel; $codes += $r.resultCode
      # 정상으로 볼 수 있는 쪽만 이어 간다(reviewer 반드시 고침 1): 코드 정상 + JSON으로 읽힘 + totalCount > 0 + 이번 쪽 행 > 0
      # → 행 0인 쪽이 계속 와도 무한히 넘기지 않고, JSON이 아닌 응답이 '정상 0행'으로 남지 않는다
      if (-not $r.ok -or -not $r.json -or [int]$r.totalCount -le 0 -or [int]$r.items -le 0) {
        if ($r.ok) { $r.head = "정상 코드지만 JSON이 아니거나 행이 없음(totalCount=$($r.totalCount), 이번 쪽 행=$($r.items)) — " + $r.head }
        $ok = $false; break
      }
      $total = [int]$r.totalCount; $rows += [int]$r.items
      if ($page -ge [Math]::Ceiling($total / $ASOS_ROWS)) { break }   # 쪽 상한 — 받을 쪽을 다 넘겼으면 끝
      $page++
      Start-Sleep -Milliseconds 300
    } while ($rows -lt $total)
    if ($ok -and $rows -ne $total) {
      $ok = $false
      $r = [ordered]@{ head = "받은 행 $rows ≠ totalCount $total — 쪽이 모자라거나 겹침" }
    }
    $mf.asos[$ym] = [ordered]@{ startDt = $startDt; startHh = '01'; endDt = $endDt; endHh = $endHh; totalCount = $total; rows = $rows; pages = $files.Count;
                                resultCodes = $codes; files = $files; status = $(if ($ok) { '정상' } else { '멈춤' }); savedAt = $stamp;
                                request = "$ASOS_URL`?ServiceKey={KEY}&numOfRows=$ASOS_ROWS&dataType=JSON&dataCd=ASOS&dateCd=HR&startDt=$startDt&startHh=01&$ASOS_END_DT=$endDt&$ASOS_END_HH=$endHh&$ASOS_STN=$ASOS_STN_ID" }
    Save-Json $mf $mfPath   # 쪽마다(달마다) 갱신 — 끊겨도 받은 데까지 남음
    if (-not $ok) {
      Write-Host "   $ym 정상 응답이 아님 — 여기서 멈춥니다(한도 초과일 수 있음)" -ForegroundColor Yellow
      Write-Host ('   ' + $r.head)
      Write-Host "   이번에 받은 달 $($done)개 · 건너뜀 $($skipped)개 · 남은 달 $($months.Count - $i)개" -ForegroundColor Yellow
      Write-Host "   내일 같은 명령에 -OutDir `"$OutDir`" 를 붙여 다시 실행하세요" -ForegroundColor Yellow
      $stopped = $true
      break
    }
    $done++
    Write-Host ("   {0} {1}행 ({2}/{3})" -f $ym, $rows, ($i + 1), $months.Count) -ForegroundColor Green
  }
  if (-not $stopped) { Write-Host "ASOS 끝 — 받은 달 $($done)개, 이미 있어 건너뜀 $($skipped)개" -ForegroundColor Green }
}

# --- 에어코리아 R: 측정소 11곳 × 3MONTH (한 곳 실패해도 계속, PRD 13장) ---
# 결정 V ②(12/2): ASOS가 멈춰도 받는다 — 서비스·하루 한도가 따로다
if (-not $SkipAk) {
  Write-Host "에어코리아 측정소별 실시간 3MONTH — $($STATIONS.Count)곳" -ForegroundColor Cyan
  foreach ($name in $STATIONS) {
    $prev = $mf.ak[$name]
    if (-not $RefreshAk -and $prev -and $prev.status -eq '정상' -and (Test-Path (Join-Path $OutDir $prev.file))) {
      Write-Host "   $name — 이미 받음($($prev.first) ~ $($prev.last)), 건너뜀" ; continue
    }
    $rel = "ak/$name.json"
    $url = "$AK_URL`?serviceKey={KEY}&returnType=json&numOfRows=$AK_ROWS&pageNo=1&stationName=$([uri]::EscapeDataString($name))&dataTerm=3MONTH&ver=1.3"
    $entry = [ordered]@{ request = $url; file = $rel; status = '실패'; resultCode = $null; totalCount = $null; rows = $null; first = $null; last = $null; so2FlagNotNull = $null; savedAt = $stamp }
    try {
      Invoke-WebRequest -UseBasicParsing -TimeoutSec 120 -Uri $url.Replace('{KEY}', $k) -OutFile (Join-Path $OutDir $rel)
      $r = Read-Response (Join-Path $OutDir $rel)
      $entry.resultCode = $r.resultCode; $entry.totalCount = $r.totalCount; $entry.rows = $r.items
      if ($r.ok -and $r.json) {
        $items = @($r.json.response.body.items)
        $times = @($items | ForEach-Object { $_.dataTime } | Sort-Object)   # 'YYYY-MM-DD HH:00', 24:00도 문자열 순서가 맞음
        $entry.first = $times[0]; $entry.last = $times[-1]
        $entry.so2FlagNotNull = @($items | Where-Object { $null -ne $_.so2Flag }).Count
        $entry.status = $(if ($r.items -eq $r.totalCount) { '정상' } else { '확인 필요' })   # 한 쪽에 다 안 들어오면 표시(10000행 넘을 일은 없음)
        $color = $(if ($entry.status -eq '정상') { 'Green' } else { 'Yellow' })
        Write-Host ("   {0} {1}행 {2} ~ {3}, so2Flag 있음 {4}행" -f $name, $r.items, $entry.first, $entry.last, $entry.so2FlagNotNull) -ForegroundColor $color
      } else {
        $entry.status = '확인 필요'
        Write-Host "   $name — 정상 코드가 아니거나 0건, 파일을 열어 확인하세요" -ForegroundColor Yellow
        Write-Host ('   ' + $r.head)
      }
    } catch { Write-Host "   $name — 실패: $($_.Exception.Message)" -ForegroundColor Red }
    $mf.ak[$name] = $entry
    Save-Json $mf $mfPath
    Start-Sleep -Milliseconds 300
  }
}

$k = $null
Save-Json $mf $mfPath
Write-Host ''
Write-Host "끝. 폴더: $OutDir (manifest.json)" -ForegroundColor Cyan
if ($stopped) { Write-Host 'ASOS를 아직 다 받지 못했습니다 — 위 안내대로 같은 -OutDir로 다시 실행하세요(받은 달·받은 측정소는 건너뜀).' -ForegroundColor Yellow }
