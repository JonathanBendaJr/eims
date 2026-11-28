#Requires -RunAsAdministrator
<#
.SYNOPSIS
    EIMS Deployment - Step 2: Build, deploy, and start the application
.DESCRIPTION
    1. Builds the React frontend  (npm run build -> frontend/dist/)
    2. Compiles the TypeScript backend  (npm run build -> backend/dist/)
    3. Copies frontend build -> C:\eims\frontend\  (Nginx serves static files from here)
    4. Copies backend build + production deps -> C:\eims\backend\
    5. Copies nginx.conf -> C:\nginx\conf\nginx.conf and reloads Nginx
    6. Copies .env → C:\eims\backend\.env
    7. Runs Prisma database migrations
    8. Starts / reloads the backend via PM2
    9. Installs PM2 as a Windows Service
.PARAMETER SourceRoot
    Root of the EIMS source code (directory containing frontend\ and backend\).
    Defaults to one level above this script.
.PARAMETER EnvFile
    Path to the production .env file. Must exist before running.
.EXAMPLE
    .\02-deploy.ps1
    .\02-deploy.ps1 -SourceRoot "D:\source\eims" -EnvFile "D:\secrets\eims.env"
#>

param(
    [string]$SourceRoot = (Split-Path $PSScriptRoot -Parent),
    [string]$EnvFile    = 'C:\eims\backend\.env'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step([string]$msg) { Write-Host "`n[STEP] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "  [OK] $msg"   -ForegroundColor Green }
function Write-Warn([string]$msg) { Write-Host "  [!!] $msg"   -ForegroundColor Yellow }
function Write-Fail([string]$msg) { Write-Host " [ERR] $msg"   -ForegroundColor Red; exit 1 }

$FrontendSrc  = Join-Path $SourceRoot 'frontend'
$BackendSrc   = Join-Path $SourceRoot 'backend'
$NginxConf    = Join-Path $SourceRoot 'deploy\nginx.conf'
$FrontendDest = 'C:\eims\frontend'
$BackendDest  = 'C:\eims\backend'
$NginxDir     = 'C:\nginx'

# ── Preflight checks ──────────────────────────────────────────────────────────
Write-Step 'Preflight checks'

foreach ($path in @($FrontendSrc, $BackendSrc)) {
    if (-not (Test-Path $path)) { Write-Fail "Source not found: $path" }
}
if (-not (Test-Path $EnvFile)) {
    Write-Fail @"
Production .env not found at: $EnvFile

Steps:
  1. copy "$SourceRoot\deploy\.env.production.example" "$EnvFile"
  2. Edit $EnvFile and replace every CHANGE_ME value
  3. Re-run this script
"@
}
if (-not (Test-Path "$NginxDir\nginx.exe")) {
    Write-Fail "Nginx not found at $NginxDir - run 01-install-prerequisites.ps1 first"
}

try { Write-Ok "npm    $(npm --version)" }   catch { Write-Fail 'npm not found' }
try { Write-Ok "node   $(node --version)" }  catch { Write-Fail 'node not found' }

# PM2 is installed as an npm global package; ensure its bin dir is in PATH
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
    $npmGlobalBin = npm root -g 2>$null
    if ($npmGlobalBin) {
        $npmBinDir = Split-Path $npmGlobalBin -Parent | Join-Path -ChildPath 'bin'
        if (-not (Test-Path $npmBinDir)) {
            # On Windows the global bin is one level up from node_modules
            $npmBinDir = Split-Path $npmGlobalBin -Parent
        }
        $env:PATH = "$npmBinDir;$env:PATH"
    }
    # Also try the common Windows npm global location
    $winNpmBin = "$env:APPDATA\npm"
    if ((Test-Path $winNpmBin) -and $env:PATH -notmatch [regex]::Escape($winNpmBin)) {
        $env:PATH = "$winNpmBin;$env:PATH"
    }
}
if (Get-Command pm2 -ErrorAction SilentlyContinue) {
    Write-Ok "pm2    $(pm2 --version 2>$null)"
} else {
    Write-Fail 'pm2 not found. Run: npm install -g pm2   then re-open PowerShell as Admin and retry.'
}

# ── 1. Build Frontend ─────────────────────────────────────────────────────────
Write-Step 'Building React frontend'
Push-Location $FrontendSrc
try {
    npm ci --prefer-offline --silent 2>$null
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Frontend build failed' }
    Write-Ok 'Frontend build complete'
} finally { Pop-Location }

# ── 2. Build Backend ──────────────────────────────────────────────────────────
Write-Step 'Compiling TypeScript backend'
Push-Location $BackendSrc
try {
    npm ci --prefer-offline --silent 2>$null
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend build failed' }
    Write-Ok 'Backend build complete'
} finally { Pop-Location }

# ── 3. Deploy Frontend Files ──────────────────────────────────────────────────
Write-Step "Deploying frontend to $FrontendDest (Nginx serves from here)"
if (-not (Test-Path $FrontendDest)) { New-Item -ItemType Directory -Path $FrontendDest -Force | Out-Null }
robocopy "$FrontendSrc\dist" $FrontendDest /MIR /NFL /NDL /NJH /NJS | Out-Null
Write-Ok 'Frontend files synced'

# ── 4. Deploy Backend ─────────────────────────────────────────────────────────
Write-Step "Deploying backend → $BackendDest"
if (-not (Test-Path $BackendDest)) { New-Item -ItemType Directory -Path $BackendDest -Force | Out-Null }

foreach ($item in @('dist', 'prisma', 'ecosystem.config.cjs', 'package.json', 'package-lock.json')) {
    $src = Join-Path $BackendSrc $item
    if (Test-Path $src) {
        if ((Get-Item $src).PSIsContainer) {
            robocopy $src "$BackendDest\$item" /MIR /NFL /NDL /NJH /NJS | Out-Null
        } else {
            Copy-Item $src $BackendDest -Force
        }
        Write-Ok "Copied $item"
    }
}

# Install production dependencies only
Push-Location $BackendDest
try {
    npm ci --omit=dev --prefer-offline --silent 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend npm ci failed' }
    Write-Ok 'node_modules (prod) installed'
} finally { Pop-Location }

# ── 5. Deploy .env ────────────────────────────────────────────────────────────
Write-Step 'Deploying .env'
$destEnv = "$BackendDest\.env"
Copy-Item $EnvFile $destEnv -Force
# Restrict permissions to Administrators + SYSTEM only
$acl = Get-Acl $destEnv
$acl.SetAccessRuleProtection($true, $false)
foreach ($identity in @('BUILTIN\Administrators', 'NT AUTHORITY\SYSTEM')) {
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
        $identity, 'FullControl', 'Allow')))
}
Set-Acl $destEnv $acl
Write-Ok '.env deployed and permissions locked'

if (-not (Test-Path "$BackendDest\logs")) {
    New-Item -ItemType Directory -Path "$BackendDest\logs" -Force | Out-Null
}

# ── 6. Run Prisma Migrations ──────────────────────────────────────────────────
Write-Step 'Running database migrations'

# Load env vars from .env into this process
Get-Content $destEnv | ForEach-Object {
    if ($_ -match '^\s*([^#\s][^=]+)=(.*)$') {
        [System.Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

# Use the locally installed Prisma (locked version) — not "npx prisma" which downloads latest
$prismaBin = Join-Path $BackendSrc 'node_modules\.bin\prisma.cmd'
if (-not (Test-Path $prismaBin)) {
    $prismaBin = Join-Path $BackendSrc 'node_modules\.bin\prisma'
}
if (-not (Test-Path $prismaBin)) {
    Write-Fail "Prisma binary not found. Ensure 'npm ci' succeeded in the backend source directory."
}

Push-Location $BackendDest
try {
    & $prismaBin migrate deploy
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Prisma migration failed' }
    Write-Ok 'Migrations applied'
} finally { Pop-Location }

# ── 7. Deploy Nginx Configuration ─────────────────────────────────────────────
Write-Step 'Deploying nginx.conf'
if (Test-Path $NginxConf) {
    Copy-Item $NginxConf "$NginxDir\conf\nginx.conf" -Force
    Write-Ok "nginx.conf → $NginxDir\conf\nginx.conf"

    # Validate config
    $valid = cmd /c "`"$NginxDir\nginx.exe`" -t 2>&1"
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "Nginx config test failed:`n$valid"
    }
    Write-Ok 'nginx.conf syntax OK'

    # Reload or start Nginx
    $nginxSvc = Get-Service -Name 'nginx' -ErrorAction SilentlyContinue
    if ($nginxSvc -and $nginxSvc.Status -eq 'Running') {
        & "$NginxDir\nginx.exe" -s reload
        Write-Ok 'Nginx reloaded (zero-downtime)'
    } elseif ($nginxSvc) {
        Start-Service 'nginx'
        Write-Ok 'Nginx service started'
    } else {
        Write-Warn 'Nginx service not found - start it manually or run 01-install-prerequisites.ps1'
    }
} else {
    Write-Warn "nginx.conf not found at: $NginxConf - skipping Nginx reload"
}

# ── 8. Start / Reload PM2 Backend ─────────────────────────────────────────────
Write-Step 'Starting EIMS backend via PM2'
Push-Location $BackendDest
try {
    $pm2List = pm2 list 2>$null | Select-String 'eims-backend'
    if ($pm2List) {
        pm2 reload eims-backend 2>$null | Out-Null
        Write-Ok 'PM2: reloaded eims-backend (zero-downtime)'
    } else {
        pm2 start ecosystem.config.cjs --env production 2>$null | Out-Null
        Write-Ok 'PM2: started eims-backend'
    }
    pm2 save 2>$null | Out-Null
    Write-Ok 'PM2 state saved'
} finally { Pop-Location }

# ── 9. Install PM2 Windows Service ────────────────────────────────────────────
Write-Step 'Ensuring PM2 Windows Service'
$pm2Svc = Get-Service -Name 'PM2*' -ErrorAction SilentlyContinue
if (-not $pm2Svc) {
    try {
        pm2-service-install -n 'PM2' 2>&1 | Out-Null
        Start-Service 'PM2' -ErrorAction SilentlyContinue
        Write-Ok 'PM2 Windows Service installed and started'
    } catch {
        Write-Warn "Could not auto-install PM2 service: $_"
        Write-Warn 'Run manually: pm2-service-install -n PM2'
    }
} else {
    Restart-Service 'PM2' -ErrorAction SilentlyContinue
    Write-Ok 'PM2 service restarted'
}

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host '═══════════════════════════════════════════════════════════════════' -ForegroundColor Cyan
Write-Host '  Deployment complete!' -ForegroundColor Green
Write-Host ''
Write-Host "  Frontend (Nginx static): $FrontendDest"
Write-Host "  Backend  (Node / PM2) : $BackendDest"
Write-Host "  Nginx config          : $NginxDir\conf\nginx.conf"
Write-Host ''
Write-Host '  Ports:'
Write-Host '    80 / 443   -> Nginx  (public entry point: static files + API proxy)'
Write-Host '    3001       -> PM2    (API, internal only)'
Write-Host ''
Write-Host '  Verify: Get-Service nginx; pm2 list' -ForegroundColor White
Write-Host '═══════════════════════════════════════════════════════════════════' -ForegroundColor Cyan
