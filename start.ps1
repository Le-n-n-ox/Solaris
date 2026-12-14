<#
.SYNOPSIS
  Start the Solaris Grid AI demo: backend + frontend, then open the browser.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\start.ps1
#>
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

# --- frontend build (only if missing) ---
if (-not (Test-Path (Join-Path $frontend ".next\BUILD_ID"))) {
  Write-Host "Building frontend (one-time)..." -ForegroundColor Cyan
  npm run build --prefix $frontend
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
Start-Process "http://localhost:3000/"
