# Claude Code StopFailure(rate_limit) 훅 — AGENTS.md 8.2
# Claude Code가 요청 제한·사용 한도로 멈추면 Codex 창을 새로 열어 이어받게 한다.
# 반자동: Codex는 계획을 먼저 보여 주고 사람의 승인을 기다린다.
# 직접 시험: powershell -NoProfile -ExecutionPolicy Bypass -File .claude\hooks\on-rate-limit.ps1 -Test
param([switch]$Test)

$ErrorActionPreference = 'Continue'
$hookDir    = $PSScriptRoot
$projectDir = if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Resolve-Path (Join-Path $hookDir '..\..')).Path }
$logFile    = Join-Path $hookDir 'rate-limit.local.log'    # .gitignore의 *.local.* 로 제외됨
$stampFile  = Join-Path $hookDir 'rate-limit.local.stamp'
$cooldownMinutes = 30

function Write-Log([string]$msg) {
  Add-Content -LiteralPath $logFile -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8
}

# 1. 훅 입력(JSON) 읽기 — 직접 실행할 때는 입력이 없다
$detail = '직접 실행(-Test)'
if ([Console]::IsInputRedirected) {
  try {
    $evt = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $detail = "error=$($evt.error) | $($evt.error_details) | $($evt.last_assistant_message)"
  } catch { $detail = '입력 JSON을 읽지 못함' }
}
Write-Log "Claude Code 멈춤: $detail"

# 2. 30분 안에 이미 열었으면 다시 열지 않는다 (-Test는 무시)
$now = Get-Date
if (-not $Test -and (Test-Path -LiteralPath $stampFile)) {
  try {
    $last = [datetime]::Parse((Get-Content -LiteralPath $stampFile -Raw).Trim())
    if (($now - $last).TotalMinutes -lt $cooldownMinutes) { Write-Log "건너뜀: $cooldownMinutes분 안에 이미 Codex 창을 열었음"; exit 0 }
  } catch { }
}

# 3. codex 명령 확인
if (-not (Get-Command codex -ErrorAction SilentlyContinue)) {
  Write-Log 'codex 명령을 찾지 못함 — PowerShell에서 npm install -g @openai/codex 후 codex login 필요'
  exit 0
}

# 4. 새 PowerShell 창에서 Codex 실행 (첫 질문을 미리 넣어 둔다)
$prompt = 'Claude Code가 사용 한도로 멈췄다. AGENTS.md 8장(에이전트 교대)대로 가장 최근에 고친 tasks/*.report.md의 상태, 결정 필요, 다음 할 일을 읽고, 이어서 할 일의 계획을 먼저 보여 준 뒤 내 승인을 기다려라. 승인 전에는 파일을 고치지 마라.'
$safeDir = $projectDir.Replace("'", "''")
$command = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; `$Host.UI.RawUI.WindowTitle = 'Codex 이어받기'; Set-Location -LiteralPath '$safeDir'; codex '$prompt'"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoExit', '-NoProfile', '-EncodedCommand', $encoded) -WorkingDirectory $projectDir

Set-Content -LiteralPath $stampFile -Value $now.ToString('o') -Encoding UTF8
Write-Log 'Codex 이어받기 창을 열었음'
exit 0
