<#
.SYNOPSIS
  Start the Solaris Grid AI demo: backend + frontend, then open the browser.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\start.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\start.ps1 -Public
  Also starts an ngrok tunnel to :3000 and prints the Paystack callback + webhook URLs.
#>
param([switch]$Public)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontend = Join-Path $root "frontend"
$backend = Join-Path $root "backend"

function Test-Url($url) {
  try {
    $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
    return $r.StatusCode -lt 500
  } catch { return $false }
}

Write-Host "== Solaris Grid AI ==" -ForegroundColor Yellow

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js not found on PATH. Install Node 20+ and re-run." -ForegroundColor Red
  exit 1
}

# --- backend env (install only if missing) ---
$pyExe = Join-Path $backend ".venv\Scripts\python.exe"
if (-not (Test-Path $pyExe)) {
  Write-Host "Creating backend env (one-time)..." -ForegroundColor Cyan
  if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    Write-Host "uv not found on PATH. Install uv (https://docs.astral.sh/uv/) and re-run." -ForegroundColor Red
    exit 1
  }
  uv sync --project $backend
}

# --- frontend deps (install only if missing) ---
if (-not (Test-Path (Join-Path $frontend "node_modules\.package-lock.json"))) {
  Write-Host "Installing frontend deps (one-time)..." -ForegroundColor Cyan
  npm install --prefix $frontend --no-audit --no-fund
}

# --- frontend build (if missing, or if the source changed since the last build) ---
$buildId = Join-Path $frontend ".next\BUILD_ID"
$needBuild = -not (Test-Path $buildId)
if (-not $needBuild) {
  $built = (Get-Item $buildId).LastWriteTime
  $srcDirs = @("app", "components", "lib", "types") | ForEach-Object { Join-Path $frontend $_ } | Where-Object { Test-Path $_ }
  $newer = Get-ChildItem -Path $srcDirs -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $built } | Select-Object -First 1
  $cfgNewer = (Get-Item (Join-Path $frontend "next.config.ts")).LastWriteTime -gt $built
  $needBuild = [bool]$newer -or $cfgNewer
}
if ($needBuild) {
  if (Test-Url "http://127.0.0.1:3000/") {
    Write-Host "Frontend code changed, but a server is already running on :3000. Close it and re-run to rebuild." -ForegroundColor Yellow
  } else {
    Write-Host "Building frontend..." -ForegroundColor Cyan
    npm run build --prefix $frontend
  }
}

# --- start servers (skip if already up) ---
if (Test-Url "http://127.0.0.1:8000/health") {
  Write-Host "Backend already running on :8000" -ForegroundColor Green
} else {
  Write-Host "Starting backend on :8000 ..." -ForegroundColor Cyan
  Start-Process -FilePath $pyExe -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $backend
}

if (Test-Url "http://127.0.0.1:3000/") {
  Write-Host "Frontend already running on :3000" -ForegroundColor Green
} else {
  Write-Host "Starting frontend on :3000 ..." -ForegroundColor Cyan
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "npm start --prefix '$frontend'"
}

# --- wait, then open browser ---
Write-Host "Waiting for frontend..." -ForegroundColor Cyan
$ok = $false
for ($i = 0; $i -lt 45; $i++) {
  if (Test-Url "http://127.0.0.1:3000/") { $ok = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ok) {
  Write-Host "Frontend did not come up. Check the server windows for errors." -ForegroundColor Red
  exit 1
}

$mode = if (Test-Url "http://127.0.0.1:8000/health") { "Live backend" } else { "Offline simulation" }
Write-Host ""
Write-Host "Demo ready: http://localhost:3000  [$mode]" -ForegroundColor Green
Write-Host "Backend API docs: http://localhost:8000/docs"
Write-Host "To stop: close the two server windows."

# --- optional public tunnel for Paystack (webhook + callback + rider page on phones) ---
if ($Public) {
  if (-not (Get-Command ngrok -ErrorAction SilentlyContinue)) {
    Write-Host "ngrok not found on PATH: Paystack webhooks need a public URL." -ForegroundColor Red
  } else {
    if (-not (Test-Url "http://127.0.0.1:4040/api/tunnels")) {
      Write-Host "Starting ngrok tunnel to :3000 ..." -ForegroundColor Cyan
      Start-Process ngrok -ArgumentList "http", "3000" -WindowStyle Minimized
    }
    $publicUrl = $null
    for ($i = 0; $i -lt 20 -and -not $publicUrl; $i++) {
      try {
        $t = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2
        $publicUrl = ($t.tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1).public_url
      } catch { }
      if (-not $publicUrl) { Start-Sleep -Seconds 1 }
    }
    if ($publicUrl) {
      Write-Host ""
      Write-Host "=====================================================================" -ForegroundColor Magenta
      Write-Host " PAYSTACK (Settings > API Keys & Webhooks, TEST mode)" -ForegroundColor Magenta
      Write-Host "   Test Callback URL : $publicUrl/payment/callback" -ForegroundColor White
      Write-Host "   Test Webhook URL  : $publicUrl/api/pay/webhook" -ForegroundColor White
      Write-Host "   Rider page (phone): $publicUrl/rider" -ForegroundColor White
      Write-Host "=====================================================================" -ForegroundColor Magenta
      Write-Host "Keep the ngrok window open during the demo. To stop: close it." -ForegroundColor DarkGray
    } else {
      Write-Host "ngrok did not report a public URL. Check the ngrok window." -ForegroundColor Red
    }
  }
}

Start-Process "http://localhost:3000/"
