#Requires -RunAsAdministrator
<#
.SYNOPSIS
    EIMS Production Deployment Script
.DESCRIPTION
    Builds and deploys the backend (PM2) and frontend (Tomcat WAR) after a git pull.
    Run from the project root: .\deploy.ps1

.PARAMETER TomcatWebapps
    Path to Tomcat webapps directory.
    Default: C:\Program Files\Apache Software Foundation\Tomcat 9.0\webapps

.PARAMETER SourceRoot
    Path to the project root (where backend\ and frontend\ live).
    Default: the directory containing this script.

.PARAMETER EnvFile
    Path to the backend .env file. If provided and not already at <SourceRoot>\backend\.env,
    it is copied there before the build.
#>
param(
    [string]$TomcatWebapps = '',
    [string]$SourceRoot    = '',
    [string]$EnvFile       = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ── Configuration ─────────────────────────────────────────────────────────────
if ($SourceRoot -eq '') { $SourceRoot = $PSScriptRoot }
$Root        = $SourceRoot
$BackendDir  = Join-Path $Root 'backend'
$FrontendDir = Join-Path $Root 'frontend'
$WarOut      = Join-Path $Root 'eims.war'

if ($TomcatWebapps -eq '') {
    $TomcatHome = 'C:\Program Files\Apache Software Foundation\Tomcat 9.0'
    $Webapps    = Join-Path $TomcatHome 'webapps'
} else {
    $Webapps    = $TomcatWebapps
    $TomcatHome = Split-Path $Webapps -Parent
}

$Pm2AppName = 'eims-backend'

# Locate pm2.cmd - check npm global bin, then PATH
$Pm2 = $null
$npmPrefix = (npm config get prefix 2>$null)
if ($npmPrefix) {
    $candidate = Join-Path $npmPrefix 'pm2.cmd'
    if (Test-Path $candidate) { $Pm2 = $candidate }
}
if (-not $Pm2) {
    $pm2OnPath = Get-Command pm2 -ErrorAction SilentlyContinue
    if ($pm2OnPath) {
        $pm2Dir = Split-Path $pm2OnPath.Source -Parent
        $candidate = Join-Path $pm2Dir 'pm2.cmd'
        if (Test-Path $candidate) { $Pm2 = $candidate }
    }
}
if (-not $Pm2) { Write-Fail 'pm2.cmd not found - run: npm install -g pm2' }

# ── Helpers ───────────────────────────────────────────────────────────────────
function Write-Step([string]$msg) {
    Write-Host "`n-- $msg" -ForegroundColor Cyan
}
function Write-OK([string]$msg) {
    Write-Host "   OK  $msg" -ForegroundColor Green
}
function Write-Fail([string]$msg) {
    Write-Host "   FAIL $msg" -ForegroundColor Red
    exit 1
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()

# ── Env file ──────────────────────────────────────────────────────────────────
if ($EnvFile -ne '') {
    $targetEnv = Join-Path $BackendDir '.env'
    if ($EnvFile -ne $targetEnv) {
        if (-not (Test-Path $EnvFile)) {
            Write-Fail "EnvFile not found: $EnvFile"
        }
        Write-Step "Copying .env from $EnvFile to $targetEnv"
        Copy-Item $EnvFile $targetEnv -Force
        Write-OK '.env copied'
    }
}

# ── STEP 1: Backend build ─────────────────────────────────────────────────────
Write-Step 'Backend - stopping node processes'
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2
Write-OK 'Node processes stopped'

Write-Step 'Backend - npm install (including dev dependencies)'
Push-Location $BackendDir
try {
    npm install --include=dev
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend npm install failed' }
} finally { Pop-Location }

Write-Step 'Backend - npx prisma generate'
Push-Location $BackendDir
try {
    npx prisma generate
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Prisma generate failed' }
} finally { Pop-Location }

Write-Step 'Backend - prisma db push (apply schema changes)'
Push-Location $BackendDir
try {
    npx prisma db push --accept-data-loss
    if ($LASTEXITCODE -ne 0) { Write-Fail 'prisma db push failed' }
} finally { Pop-Location }
Write-OK 'Schema up to date'

Write-Step 'Backend - npm run build'
Push-Location $BackendDir
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend build failed' }
} finally { Pop-Location }
Write-OK 'Backend built'

# ── STEP 2: Restart PM2 ───────────────────────────────────────────────────────
Write-Step "Backend - restarting PM2 app '$Pm2AppName' (pm2 at $Pm2)"

$pm2List = & $Pm2 list 2>&1
if ($pm2List -match $Pm2AppName) {
    & $Pm2 restart $Pm2AppName
} else {
    & $Pm2 start (Join-Path $BackendDir 'dist\index.js') --name $Pm2AppName
}
if ($LASTEXITCODE -ne 0) { Write-Fail 'PM2 restart failed' }
Write-OK "PM2 app '$Pm2AppName' running"

# ── STEP 3: Frontend build ────────────────────────────────────────────────────
Write-Step 'Frontend - npm install (including dev dependencies)'
Push-Location $FrontendDir
try {
    npm install --include=dev
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Frontend npm install failed' }
} finally { Pop-Location }

Write-Step 'Frontend - npm run build'
Push-Location $FrontendDir
try {
    npm run build
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Frontend build failed' }
} finally { Pop-Location }
Write-OK 'Frontend built'

# ── STEP 4: Package WAR ───────────────────────────────────────────────────────
Write-Step 'Frontend - packaging WAR'
$jar = $null
$adoptiumJar = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Recurse -Filter jar.exe -ErrorAction SilentlyContinue |
               Select-Object -First 1
if ($adoptiumJar) {
    $jar = $adoptiumJar.FullName
}
if (-not $jar) {
    $jarCmd = Get-Command jar -ErrorAction SilentlyContinue
    if ($jarCmd) { $jar = $jarCmd.Source }
}
if (-not $jar) { Write-Fail 'jar.exe not found - install JDK or add it to PATH' }

Remove-Item $WarOut -Force -ErrorAction SilentlyContinue
Push-Location (Join-Path $FrontendDir 'dist')
try {
    & $jar --create --file $WarOut .
    if ($LASTEXITCODE -ne 0) { Write-Fail 'WAR packaging failed' }
} finally { Pop-Location }
$sizeMB = [Math]::Round((Get-Item $WarOut).Length / 1MB, 1)
Write-OK "WAR created ($sizeMB MB) -> $WarOut"

# ── STEP 5: Deploy WAR to Tomcat ──────────────────────────────────────────────
Write-Step 'Tomcat - stopping service'
$tomcatSvc = Get-Service Tomcat9 -ErrorAction SilentlyContinue
if (-not $tomcatSvc) { Write-Fail 'Tomcat9 service not found - is Tomcat installed?' }
if ($tomcatSvc.Status -eq 'Running') { Stop-Service Tomcat9 }
Start-Sleep -Seconds 3
Write-OK 'Tomcat stopped'

Write-Step 'Tomcat - cleaning stale eims artifacts'
Remove-Item "$Webapps\eims"      -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item "$Webapps\eims.war"  -Force          -ErrorAction SilentlyContinue
Remove-Item "$TomcatHome\work\Catalina\localhost\eims" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item "$TomcatHome\conf\Catalina\localhost\eims.xml" -Force -ErrorAction SilentlyContinue
Write-OK 'Stale artifacts removed'

Write-Step 'Tomcat - copying new WAR'
Copy-Item $WarOut "$Webapps\eims.war" -Force
Write-OK "WAR copied to $Webapps\eims.war"

Write-Step 'Tomcat - starting service'
Start-Service Tomcat9
Write-OK 'Tomcat started - WAR will expand in ~30 seconds'

# ── STEP 6: Nginx ─────────────────────────────────────────────────────────────
Write-Step 'Nginx - checking service'
$nginxSvc = Get-Service nginx -ErrorAction SilentlyContinue
if ($nginxSvc) {
    if ($nginxSvc.Status -ne 'Running') {
        Start-Service nginx
        Write-OK 'Nginx started'
    } else {
        Write-OK 'Nginx already running'
    }
} else {
    Write-Host '   WARN nginx service not found - skipping' -ForegroundColor Yellow
}

# ── Done ──────────────────────────────────────────────────────────────────────
$sw.Stop()
$elapsed = [Math]::Round($sw.Elapsed.TotalSeconds, 1)

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Deployment complete in ${elapsed}s" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Frontend : http://localhost/" -ForegroundColor White
Write-Host "  API      : http://localhost/api/health" -ForegroundColor White
Write-Host "  Display  : http://localhost/display" -ForegroundColor White
Write-Host ""
Write-Host "  Note: Tomcat WAR expands in ~30s after start." -ForegroundColor DarkGray
Write-Host "  Run: Invoke-WebRequest http://localhost/ to verify." -ForegroundColor DarkGray
