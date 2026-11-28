#Requires -RunAsAdministrator
<#
.SYNOPSIS
    EIMS Deployment for Windows Server – Tomcat 9 + Node.js PM2 + Nginx
.DESCRIPTION
    1. Builds the React frontend  (npm run build -> dist/)
    2. Packages dist/ as eims.war and deploys to Tomcat webapps\
    3. Compiles the TypeScript backend
    4. Deploys backend -> C:\eims\backend\
    5. Deploys nginx-windows-tomcat.conf -> C:\nginx\conf\nginx.conf
    6. Copies .env -> C:\eims\backend\.env
    7. Runs Prisma database migrations
    8. Starts / reloads the backend via PM2
    9. Reloads Nginx
.PARAMETER SourceRoot
    Root of the EIMS source code. Defaults to one directory above this script.
.PARAMETER EnvFile
    Path to the production .env file.
.PARAMETER TomcatWebapps
    Path to Tomcat's webapps directory.
.EXAMPLE
    .\02-deploy-windows-tomcat.ps1
    .\02-deploy-windows-tomcat.ps1 -TomcatWebapps "C:\tomcat9\webapps"
#>

param(
    [string]$SourceRoot    = (Split-Path $PSScriptRoot -Parent),
    [string]$EnvFile       = 'C:\eims\backend\.env',
    [string]$TomcatWebapps = 'C:\Program Files\Apache Software Foundation\Tomcat 9.0\webapps'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step([string]$msg) { Write-Host "`n[STEP] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "  [OK] $msg"   -ForegroundColor Green }
function Write-Warn([string]$msg) { Write-Host "  [!!] $msg"   -ForegroundColor Yellow }
function Write-Fail([string]$msg) { Write-Host " [ERR] $msg"   -ForegroundColor Red; exit 1 }

$FrontendSrc  = Join-Path $SourceRoot 'frontend'
$BackendSrc   = Join-Path $SourceRoot 'backend'
$WebXmlSrc    = Join-Path $PSScriptRoot 'WEB-INF\web.xml'
$NginxConf    = Join-Path $PSScriptRoot 'nginx-windows-tomcat.conf'
$BackendDest  = 'C:\eims\backend'
$NginxDir     = 'C:\nginx'

# ── Preflight ─────────────────────────────────────────────────────────────
Write-Step 'Preflight checks'

foreach ($p in @($FrontendSrc, $BackendSrc)) {
    if (-not (Test-Path $p)) { Write-Fail "Source not found: $p" }
}
if (-not (Test-Path $EnvFile)) {
    Write-Fail ".env not found: $EnvFile`nCopy deploy\.env.production.example there and fill in values."
}
if (-not (Test-Path $WebXmlSrc)) {
    Write-Fail "WEB-INF\web.xml not found: $WebXmlSrc"
}
if (-not (Test-Path $TomcatWebapps)) {
    Write-Fail "Tomcat webapps not found: $TomcatWebapps`nSet -TomcatWebapps to the correct path."
}
if (-not (Test-Path "$NginxDir\nginx.exe")) {
    Write-Fail "Nginx not found at $NginxDir - install Nginx first."
}

# Ensure PM2 is in PATH
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
    $winNpmBin = "$env:APPDATA\npm"
    if ((Test-Path $winNpmBin) -and $env:PATH -notmatch [regex]::Escape($winNpmBin)) {
        $env:PATH = "$winNpmBin;$env:PATH"
    }
}

try { Write-Ok "npm    $(npm --version)" }  catch { Write-Fail 'npm not found' }
try { Write-Ok "node   $(node --version)" } catch { Write-Fail 'node not found' }

if (Get-Command pm2 -ErrorAction SilentlyContinue) {
    Write-Ok "pm2    $(pm2 --version)"
} else {
    Write-Fail 'pm2 not found. Run: npm install -g pm2'
}

Write-Ok "Tomcat webapps: $TomcatWebapps"

# ── 1. Build Frontend ─────────────────────────────────────────────────────
Write-Step 'Building React frontend'
Push-Location $FrontendSrc
try {
    Write-Host '  Installing frontend dependencies (including devDependencies)...'
    npm install --include=dev
    if ($LASTEXITCODE -ne 0) { Write-Fail 'npm install failed for frontend' }

    # If TypeScript module is still missing the lockfile is broken or stale.
    # Delete both the lockfile and node_modules so npm regenerates from package.json cleanly.
    if (-not (Test-Path (Join-Path $FrontendSrc 'node_modules\typescript'))) {
        Write-Warn 'TypeScript missing despite npm install. Deleting lockfile and node_modules for a clean install...'
        Remove-Item (Join-Path $FrontendSrc 'node_modules') -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $FrontendSrc 'package-lock.json') -Force -ErrorAction SilentlyContinue
        npm install --save-dev typescript@7
        if ($LASTEXITCODE -ne 0) { Write-Fail 'npm install typescript@7 failed - check network access to registry.npmjs.org' }
        npm install --include=dev
        if (-not (Test-Path (Join-Path $FrontendSrc 'node_modules\typescript'))) {
            Write-Fail "TypeScript still missing after lockfile reset. Run 'npm config list' on the server and check for 'omit=dev' or 'only=production' settings."
        }
    }

    # Invoke TypeScript directly via node - bypasses the .bin shim which npm may not create
    # on Windows Server for TypeScript 7's ESM bin/tsc entry point.
    # Try lib/tsc.js (TS 1-7), then bin/tsc (older layout), then .cmd shim as last resort.
    $tscScript = @(
        (Join-Path $FrontendSrc 'node_modules\typescript\lib\tsc.js'),
        (Join-Path $FrontendSrc 'node_modules\typescript\bin\tsc'),
        (Join-Path $FrontendSrc 'node_modules\.bin\tsc.cmd')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1

    if (-not $tscScript) {
        Write-Fail "TypeScript installed but lib\tsc.js and bin\tsc not found. TypeScript 7 may ship without lib\tsc.js - check node_modules\typescript\ structure."
    }

    if ($tscScript -like '*.cmd') {
        Write-Ok "TypeScript compiler (shim): $tscScript"
        & $tscScript -b
    } else {
        Write-Ok "TypeScript compiler (node): $tscScript"
        node $tscScript -b
    }
    if ($LASTEXITCODE -ne 0) { Write-Fail 'TypeScript compilation failed' }

    # Vite: same approach - try node module path first, then .cmd shim
    $viteScript = @(
        (Join-Path $FrontendSrc 'node_modules\vite\bin\vite.js'),
        (Join-Path $FrontendSrc 'node_modules\.bin\vite.cmd')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1

    if (-not $viteScript) { Write-Fail 'Vite not found in node_modules\vite. Ensure vite is installed.' }

    if ($viteScript -like '*.cmd') {
        Write-Ok "Vite (shim): $viteScript"
        & $viteScript build
    } else {
        Write-Ok "Vite (node): $viteScript"
        node $viteScript build
    }
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Vite build failed' }

    Write-Ok 'Frontend build complete'
} finally { Pop-Location }

# ── 2. Package frontend as WAR for Tomcat ────────────────────────────────
Write-Step 'Packaging eims.war for Tomcat'
$distDir      = Join-Path $FrontendSrc 'dist'
$webInfTarget = Join-Path $distDir 'WEB-INF'
$warPath      = Join-Path $env:TEMP 'eims.war'

# Inject WEB-INF/web.xml into the dist folder
if (-not (Test-Path $webInfTarget)) { New-Item -ItemType Directory -Path $webInfTarget -Force | Out-Null }
Copy-Item $WebXmlSrc $webInfTarget -Force

# Create WAR (a WAR is a ZIP; Compress-Archive requires .zip extension, so zip then rename)
$zipPath = Join-Path $env:TEMP 'eims.zip'
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
if (Test-Path $warPath) { Remove-Item $warPath -Force }
Compress-Archive -Path "$distDir\*" -DestinationPath $zipPath -Force
Rename-Item $zipPath $warPath

# Remove WEB-INF from dist so it doesn't pollute local dev
Remove-Item $webInfTarget -Recurse -Force

# Stop Tomcat before replacing the WAR.
# Hot WAR replacement causes Tomcat's antiResourceLocking to fail with
# FileNotFoundException when the unpacked directory is removed mid-deploy.
$tomcatSvcPre = Get-Service -Name 'Tomcat9' -ErrorAction SilentlyContinue
if ($tomcatSvcPre -and $tomcatSvcPre.Status -eq 'Running') {
    Stop-Service 'Tomcat9'
    Write-Ok 'Tomcat9 stopped for WAR replacement'
}

# Clean stale unpacked context and work cache so Tomcat starts fresh
Remove-Item "$TomcatWebapps\eims"             -Recurse -Force -ErrorAction SilentlyContinue
$tomcatWork = Split-Path $TomcatWebapps -Parent | Join-Path -ChildPath 'work\Catalina\localhost\eims'
Remove-Item $tomcatWork -Recurse -Force -ErrorAction SilentlyContinue
$tomcatCtx  = Split-Path $TomcatWebapps -Parent | Join-Path -ChildPath 'conf\Catalina\localhost\eims.xml'
Remove-Item $tomcatCtx  -Force -ErrorAction SilentlyContinue

Copy-Item $warPath "$TomcatWebapps\eims.war" -Force
Remove-Item $warPath -Force
Write-Ok "eims.war deployed to $TomcatWebapps"

# ── 3. Build Backend ──────────────────────────────────────────────────────
Write-Step 'Compiling TypeScript backend'
Push-Location $BackendSrc
try {
    Write-Host '  Installing backend dependencies (including devDependencies)...'
    npm install --include=dev
    if ($LASTEXITCODE -ne 0) { Write-Fail 'npm install failed for backend' }

    # Prisma generate (must run before tsc so generated types are available)
    $prismaSrcBin = @(
        (Join-Path $BackendSrc 'node_modules\.bin\prisma.cmd'),
        (Join-Path $BackendSrc 'node_modules\.bin\prisma.exe'),
        (Join-Path $BackendSrc 'node_modules\.bin\prisma')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1

    if ($prismaSrcBin) {
        & $prismaSrcBin generate
        if ($LASTEXITCODE -ne 0) { Write-Fail 'Prisma generate failed' }
        Write-Ok 'Prisma client generated'
    }

    # TypeScript compile - invoke via node directly (avoids .bin shim creation issues on Windows Server)
    $tscBackendScript = @(
        (Join-Path $BackendSrc 'node_modules\typescript\lib\tsc.js'),
        (Join-Path $BackendSrc 'node_modules\typescript\bin\tsc'),
        (Join-Path $BackendSrc 'node_modules\.bin\tsc.cmd')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1

    if (-not $tscBackendScript) { Write-Fail 'TypeScript not found in backend node_modules\typescript' }

    if ($tscBackendScript -like '*.cmd') {
        & $tscBackendScript
    } else {
        node $tscBackendScript
    }
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend TypeScript compilation failed' }

    Write-Ok 'Backend build complete'
} finally { Pop-Location }

# ── 4. Deploy Backend ─────────────────────────────────────────────────────
Write-Step "Deploying backend to $BackendDest"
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

Push-Location $BackendDest
try {
    npm install --omit=dev
    if ($LASTEXITCODE -ne 0) { Write-Fail 'Backend npm install (production) failed' }
    Write-Ok 'node_modules (production) installed'

    # @prisma/client must be generated before the app can start.
    # Generate in the SOURCE tree (where all devDeps including prisma CLI are present),
    # then robocopy both .prisma (generated runtime) and @prisma (the package) to production.
    # This avoids version-mismatch and missing-package errors when running generate in
    # an --omit=dev production install where the prisma CLI itself is absent.
    $prismaProdBin = Join-Path $BackendSrc 'node_modules\.bin\prisma.cmd'
    if (-not (Test-Path $prismaProdBin)) {
        $prismaProdBin = Join-Path $BackendSrc 'node_modules\.bin\prisma'
    }
    if (Test-Path $prismaProdBin) {
        Push-Location $BackendSrc
        try {
            & $prismaProdBin generate
            if ($LASTEXITCODE -ne 0) { Write-Fail 'Prisma generate (source dir) failed' }
        } finally { Pop-Location }

        # Copy generated runtime (.prisma/) and client package (@prisma/) to production
        $srcPrismaRuntime = Join-Path $BackendSrc 'node_modules\.prisma'
        $srcPrismaPackage = Join-Path $BackendSrc 'node_modules\@prisma'
        $dstPrismaRuntime = Join-Path $BackendDest 'node_modules\.prisma'
        $dstPrismaPackage = Join-Path $BackendDest 'node_modules\@prisma'

        if (Test-Path $srcPrismaRuntime) {
            robocopy $srcPrismaRuntime $dstPrismaRuntime /MIR /NFL /NDL /NJH /NJS | Out-Null
        }
        if (Test-Path $srcPrismaPackage) {
            robocopy $srcPrismaPackage $dstPrismaPackage /MIR /NFL /NDL /NJH /NJS | Out-Null
        }
        Write-Ok 'Prisma client generated and copied to production directory'
    } else {
        Write-Warn 'Prisma binary not found in source tree; skipping generate'
    }
} finally { Pop-Location }

# ── 5. Deploy .env ────────────────────────────────────────────────────────
Write-Step 'Deploying .env'
$destEnv = "$BackendDest\.env"
$resolvedSrc  = (Resolve-Path $EnvFile).Path
$resolvedDest = if (Test-Path $destEnv) { (Resolve-Path $destEnv).Path } else { '' }
if ($resolvedSrc -ne $resolvedDest) {
    Copy-Item $EnvFile $destEnv -Force
}
$acl = Get-Acl $destEnv
$acl.SetAccessRuleProtection($true, $false)
foreach ($id in @('BUILTIN\Administrators', 'NT AUTHORITY\SYSTEM')) {
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
        $id, 'FullControl', 'Allow')))
}
Set-Acl $destEnv $acl
Write-Ok '.env deployed and permissions restricted'

if (-not (Test-Path "$BackendDest\logs")) {
    New-Item -ItemType Directory -Path "$BackendDest\logs" -Force | Out-Null
}

# ── 6. Apply Database Schema ──────────────────────────────────────────────
Write-Step 'Applying database schema (prisma db push)'

# Load .env variables into the current process so Prisma can connect
Get-Content $destEnv | ForEach-Object {
    if ($_ -match '^\s*([^#\s][^=]+)=(.*)$') {
        [System.Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

# Use the locally installed Prisma from the source tree (correct locked version).
# DO NOT use "npx prisma" — it downloads the latest Prisma which may be a breaking major version.
# NOTE: "prisma migrate deploy" requires CREATE DATABASE permission (shadow DB) which the
# SQL Server service account may not have. "prisma db push" applies the schema directly
# without a shadow database and is safe to run on every deploy (it is idempotent).
$prismaBin = Join-Path $BackendSrc 'node_modules\.bin\prisma.cmd'
if (-not (Test-Path $prismaBin)) {
    $prismaBin = Join-Path $BackendSrc 'node_modules\.bin\prisma'
}
if (-not (Test-Path $prismaBin)) {
    Write-Fail "Prisma binary not found at $BackendSrc\node_modules\.bin\prisma. Ensure 'npm install --include=dev' succeeded in the backend source directory."
}

Push-Location $BackendSrc
try {
    & $prismaBin db push --accept-data-loss
    if ($LASTEXITCODE -ne 0) { Write-Fail 'prisma db push failed - check DATABASE_URL in .env and SQL Server connectivity' }
    Write-Ok 'Schema pushed to database'
} finally { Pop-Location }

# ── 6b. Seed Initial Data ─────────────────────────────────────────────────
Write-Step 'Seeding initial database data (permissions, roles, admin user)'

# .env is already loaded into the process environment above.
# Run seed from the source tree where tsx + devDeps are installed.
$tsxBin = @(
    (Join-Path $BackendSrc 'node_modules\.bin\tsx.cmd'),
    (Join-Path $BackendSrc 'node_modules\.bin\tsx')
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($tsxBin) {
    Push-Location $BackendSrc
    try {
        & $tsxBin src/seed.ts
        if ($LASTEXITCODE -ne 0) { Write-Fail 'Seed failed - check database connection and that migrations ran successfully' }
        Write-Ok 'Database seeded'
    } finally { Pop-Location }
} else {
    Write-Warn 'tsx not found in backend node_modules - skipping seed. Run manually: cd backend && npx tsx src/seed.ts'
}

# ── 7. Deploy Nginx Configuration ─────────────────────────────────────────
Write-Step 'Deploying nginx-windows-tomcat.conf'
if (Test-Path $NginxConf) {
    Copy-Item $NginxConf "$NginxDir\conf\nginx.conf" -Force
    # Use -p to set the prefix path so Nginx finds its own logs/ and conf/ dirs.
    # On Windows, nginx -t may attempt to bind ports and fail with error 10013 when
    # port 80 is already in use — check for "syntax is ok" rather than exit code.
    $valid = cmd /c "`"$NginxDir\nginx.exe`" -p `"$NginxDir`" -t 2>&1"
    if ($valid -match 'syntax is ok') {
        Write-Ok 'Nginx config syntax OK'
    } else {
        Write-Fail "Nginx config has errors:`n$valid"
    }
    if ($valid -match 'bind\(\).*failed') {
        Write-Warn 'Port 80 appears to be in use by another process.'
        Write-Warn 'Run: netstat -ano | findstr ":80 "   to find which process (PID) holds it.'
        Write-Warn 'If IIS is running on port 80, stop it: Stop-Service W3SVC -Force'
    }

    $nginxSvc = Get-Service -Name 'nginx' -ErrorAction SilentlyContinue
    if ($nginxSvc -and $nginxSvc.Status -eq 'Running') {
        & "$NginxDir\nginx.exe" -p $NginxDir -s reload
        Write-Ok 'Nginx reloaded'
    } elseif ($nginxSvc) {
        Start-Service 'nginx'
        Write-Ok 'Nginx service started'
    } else {
        Write-Warn 'Nginx service not found - start it manually or run 01-install-prerequisites.ps1'
    }
} else {
    Write-Warn "nginx-windows-tomcat.conf not found at $NginxConf"
}

# ── 8. Start / Reload PM2 Backend ─────────────────────────────────────────
Write-Step 'Starting EIMS backend via PM2'
Push-Location $BackendDest
try {
    $pm2List = pm2 list | Select-String 'eims-backend'
    if ($pm2List) {
        pm2 reload eims-backend | Out-Null
        Write-Ok 'PM2: reloaded eims-backend (zero-downtime)'
    } else {
        pm2 start ecosystem.config.cjs --env production | Out-Null
        Write-Ok 'PM2: started eims-backend'
    }
    pm2 save | Out-Null
    Write-Ok 'PM2 state saved'
} finally { Pop-Location }

# ── 9. Start Tomcat ───────────────────────────────────────────────────────
Write-Step 'Starting Tomcat (will unpack eims.war on boot)'
$tomcatSvc = Get-Service -Name 'Tomcat9' -ErrorAction SilentlyContinue
if ($tomcatSvc) {
    if ($tomcatSvc.Status -ne 'Running') {
        Start-Service 'Tomcat9'
    } else {
        # Was not stopped earlier (Tomcat9 service did not exist at step 2); restart it
        Restart-Service 'Tomcat9'
    }
    Write-Ok 'Tomcat9 started - WAR will unpack in ~15 seconds'
} else {
    Write-Warn 'Tomcat service not found. Start it manually from Tomcat Monitor or Services.'
}

# ── Summary ────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host '=================================================================' -ForegroundColor Cyan
Write-Host '  Deployment complete!' -ForegroundColor Green
Write-Host ''
Write-Host "  Frontend : Tomcat $TomcatWebapps\eims\"
Write-Host "             (Nginx proxies /* -> Tomcat :8080/eims/)"
Write-Host "  Backend  : $BackendDest  (PM2 / Node.js :3001)"
Write-Host "  Nginx    : $NginxDir\conf\nginx.conf"
Write-Host ''
Write-Host '  Ports:'
Write-Host '    80 / 443  -->  Nginx   (public entry point)'
Write-Host '    8080      -->  Tomcat  (eims.war, internal only)'
Write-Host '    3001      -->  PM2     (API, internal only)'
Write-Host ''
Write-Host '  Verify:'
Write-Host '    Get-Service nginx, Tomcat9'
Write-Host '    pm2 list'
Write-Host '    Invoke-WebRequest http://localhost/api/health'
Write-Host '=================================================================' -ForegroundColor Cyan
