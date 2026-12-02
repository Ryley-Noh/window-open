# scripts/save-fixtures.ps1 — 실제 API 응답을 tests/fixtures에 저장 (사람이 1회 실행)
# 키는 실행할 때 입력받고 파일에 남기지 않는다. 응답 본문에는 키가 들어가지 않는다.
# 실행: powershell -ExecutionPolicy Bypass -File scripts\save-fixtures.ps1
#       하나만: ... -File scripts\save-fixtures.ps1 -Only airkorea_stations

param([string]$Only = '')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'tests\fixtures'
New-Item -ItemType Directory -Force -Path $out | Out-Null

$raw = Read-Host 'data.go.kr 일반 인증키(Decoding) 붙여넣기'
$k = [uri]::EscapeDataString($raw.Trim())
$ulsan = [uri]::EscapeDataString('울산')

$now = Get-Date
$baseDate = $now.AddHours(-1).ToString('yyyyMMdd')
$baseTime = $now.AddHours(-1).ToString('HH') + '00'

$calls = @(
  @{ name = 'tms_ulsan';  desc = '굴뚝 TMS 울산 전체';
     url = "https://apis.data.go.kr/B552584/cleansys/rltmMesureResult?serviceKey=$k&areaNm=$ulsan&type=json" },
  @{ name = 'kma_ncst';   desc = "기상청 초단기실황 울산 남구(nx=102, ny=84) $baseDate $baseTime";
     url = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst?serviceKey=$k&pageNo=1&numOfRows=20&dataType=JSON&base_date=$baseDate&base_time=$baseTime&nx=102&ny=84" },
  @{ name = 'kma_fcst';   desc = "기상청 초단기예보 울산 남구(nx=102, ny=84) $baseDate $baseTime (하늘상태 SKY, V-19)";
     url = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtFcst?serviceKey=$k&pageNo=1&numOfRows=60&dataType=JSON&base_date=$baseDate&base_time=$($now.AddHours(-1).ToString('HH'))30&nx=102&ny=84" },
  @{ name = 'airkorea_stations'; desc = '에어코리아 측정소정보 울산 측정소 목록(좌표, F-28·근접 측정소)';
     url = "https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getMsrstnList?serviceKey=$k&returnType=json&numOfRows=100&pageNo=1&addr=$ulsan" },
  @{ name = 'airkorea_sido'; desc = '에어코리아 시도별 실시간 측정정보 울산 전체 측정소(등급 필드 V-11)';
     url = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty?serviceKey=$k&sidoName=$ulsan&returnType=json&numOfRows=100&pageNo=1&ver=1.3" }
)

# fixtures.md는 파일마다 한 줄. 이번에 받은 파일의 줄만 바꾸고 나머지 줄은 그대로 둔다(-Only로 덮어써 기록이 지워지던 문제)
$memoFile = Join-Path $out 'fixtures.md'
$stamp = $now.ToString('yyyy-MM-dd HH:mm') + ' KST'
$memo = [ordered]@{}
if (Test-Path $memoFile) {
  foreach ($line in (Get-Content $memoFile -Encoding UTF8)) {
    if ($line -match '^- (\S+\.sample\.\w+)') { $memo[$Matches[1]] = $line }
  }
}
if ($Only) { $calls = @($calls | Where-Object { $_.name -eq $Only }) }
foreach ($c in $calls) {
  $file = Join-Path $out ($c.name + '.sample.json')
  Write-Host "→ $($c.desc)"
  try {
    Invoke-WebRequest -UseBasicParsing -Uri $c.url -OutFile $file
    $head = (Get-Content $file -Raw -Encoding UTF8)
    $ok = ($head -match '"resultCode"\s*:\s*"0+"') -and -not ($head -match '"totalCount"\s*:\s*0\b')
    $size = (Get-Item $file).Length
    if ($ok) { Write-Host "   저장됨 ($size bytes): $file" -ForegroundColor Green }
    else {
      Write-Host "   응답은 받았지만 정상 코드가 아니거나 0건 — 파일을 열어 확인하세요 ($size bytes)" -ForegroundColor Yellow
      Write-Host ("   " + $head.Substring(0, [Math]::Min(200, $head.Length)))
    }
    $memo["$($c.name).sample.json"] = "- $($c.name).sample.json — $($c.desc) — " + ($(if ($ok) {'정상'} else {'확인 필요'})) + " ($stamp)"
  } catch {
    Write-Host "   실패: $($_.Exception.Message)" -ForegroundColor Red
    $memo["$($c.name).sample.json"] = "- $($c.name).sample.json — $($c.desc) — 실패 ($stamp)"
  }
}
$lines = @('# fixtures 호출 기록', '', '파일마다 한 줄. 같은 파일을 다시 받으면 그 줄만 바뀐다(`scripts/save-fixtures.ps1`).', '') + @($memo.Values) +
  @('', '요청 파라미터는 scripts/save-fixtures.ps1 · scripts/fetch-validation-data.ps1 참고. serviceKey는 저장하지 않음.')
$lines | Set-Content -Encoding UTF8 $memoFile
Write-Host ""
Write-Host "끝. 다음: npm run check" -ForegroundColor Cyan
