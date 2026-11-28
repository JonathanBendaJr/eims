#Requires -RunAsAdministrator
<#
.SYNOPSIS
    EIMS Deployment - Step 1: Install prerequisites on Windows Server 2019
.DESCRIPTION
    Installs and configures:
      - Chocolatey (Windows package manager)
      - Node.js 20 LTS
      - Nginx 1.26 (reverse proxy + static file server — no IIS needed)
      - NSSM (Non-Sucking Service Manager) - runs Nginx as a Windows Service
      - PM2 (Node.js process manager) + pm2-windows-service
      - Application directory structure
      - Windows Firewall rules (ports 80, 443)
.NOTES
    Re-running this script is safe (idempotent).
    Internet access required for initial downloads.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step([string]$msg) { Write-Host "`n[STEP] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "  [OK] $msg"   -ForegroundColor Green }
function Write-Warn([string]$msg) { Write-Host "  [!!] $msg"   -ForegroundColor Yellow }
function Write-Fail([string]$msg) { Write-Host " [ERR] $msg"   -ForegroundColor Red; exit 1 }

# ── Configuration ─────────────────────────────────────────────────────────────
$NginxVersion  = '1.26.3'
$NginxZipUrl   = "http://nginx.org/download/nginx-$NginxVersion.zip"
$NginxZipPath  = "$env:TEMP\nginx-$NginxVersion.zip"
$NginxInstDir  = 'C:\nginx'
$NginxSslDir   = 'C:\nginx\ssl'

$AppRoot       = 'C:\eims'
$FrontendPath  = "$AppRoot\frontend"
$BackendPath   = "$AppRoot\backend"

# ── 1. Chocolatey ─────────────────────────────────────────────────────────────
Write-Step 'Checking Chocolatey'
if (-not (Get-Command choco -ErrorAction SilentlyContinue)) {
    Write-Host '  Installing Chocolatey...'
    # Run in a child process to avoid Set-StrictMode variable-optimization conflicts
    # with the Chocolatey install script's internal variables.
    $chocoArgs = @(
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
        "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072; iex ((New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))"
    )
    $proc = Start-Process powershell.exe -ArgumentList $chocoArgs -Wait -PassThru
    if ($proc.ExitCode -ne 0) { Write-Fail "Chocolatey installation failed (exit $($proc.ExitCode))" }
    # Refresh PATH so choco is available in this session
    $env:PATH = [System.Environment]::GetEnvironmentVariable('PATH','Machine') + ';' +
                [System.Environment]::GetEnvironmentVariable('PATH','User')
    if (-not (Get-Command choco -ErrorAction SilentlyContinue)) {
        $env:PATH = "$env:ALLUSERSPROFILE\chocolatey\bin;$env:PATH"
    }
    Write-Ok 'Chocolatey installed'
} else {
    Write-Ok "Chocolatey already installed: $(choco --version)"
}

# ── 2. Node.js 20 LTS ─────────────────────────────────────────────────────────
Write-Step 'Installing Node.js 20 LTS'
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd -and (& node --version) -match 'v2[02]\.') {
    Write-Ok "Node.js already installed: $(& node --version)"
} else {
    choco install nodejs-lts --version=20.19.4 -y --no-progress
    if ($LASTEXITCODE -ne 0) {
        Write-Warn "choco install nodejs-lts exited $LASTEXITCODE"
        Write-Warn 'Install manually from https://nodejs.org/en/download'
    }
    $env:PATH = [System.Environment]::GetEnvironmentVariable('PATH','Machine') + ';' +
                [System.Environment]::GetEnvironmentVariable('PATH','User')
    if (Get-Command node -ErrorAction SilentlyContinue) {
        Write-Ok "Node.js installed: $(& node --version)"
    } else {
        Write-Warn 'node not found after install - PATH may need a new shell. Continuing.'
    }
}

# ── 3. NSSM (Non-Sucking Service Manager) ─────────────────────────────────────
Write-Step 'Installing NSSM'
if (-not (Get-Command nssm -ErrorAction SilentlyContinue)) {
    choco install nssm -y --no-progress
    if ($LASTEXITCODE -ne 0) { Write-Fail "choco install nssm failed (exit $LASTEXITCODE)" }
    $env:PATH = [System.Environment]::GetEnvironmentVariable('PATH','Machine') + ';' +
                [System.Environment]::GetEnvironmentVariable('PATH','User')
    if (-not (Get-Command nssm -ErrorAction SilentlyContinue)) {
        # Chocolatey shims live here; add explicitly as fallback
        $env:PATH = "$env:ALLUSERSPROFILE\chocolatey\bin;$env:PATH"
    }
    if (Get-Command nssm -ErrorAction SilentlyContinue) {
        Write-Ok 'NSSM installed'
    } else {
        Write-Fail 'NSSM installed but nssm.exe still not found in PATH - check C:\ProgramData\chocolatey\bin'
    }
} else {
    Write-Ok 'NSSM already installed'
}

# ── 4. Nginx ──────────────────────────────────────────────────────────────────
Write-Step "Installing Nginx $NginxVersion"
if (Test-Path "$NginxInstDir\nginx.exe") {
    # nginx -v writes to stderr; use cmd /c to get a plain string without PS wrapping it as an error object
    $existingVer = cmd /c "`"$NginxInstDir\nginx.exe`" -v 2>&1"
    Write-Ok "Nginx already installed: $existingVer"
} else {
    try {
        Write-Host "  Downloading nginx-$NginxVersion.zip..."
        Invoke-WebRequest -Uri $NginxZipUrl -OutFile $NginxZipPath -UseBasicParsing
        Write-Host '  Extracting...'
        Expand-Archive -Path $NginxZipPath -DestinationPath 'C:\' -Force
        # nginx zip extracts as nginx-x.x.x\; rename to C:\nginx
        $extracted = "C:\nginx-$NginxVersion"
        if (Test-Path $extracted) {
            if (Test-Path $NginxInstDir) { Remove-Item $NginxInstDir -Recurse -Force }
            Rename-Item $extracted $NginxInstDir
        }
        New-Item -ItemType Directory -Path $NginxSslDir -Force | Out-Null
        Write-Ok "Nginx installed to $NginxInstDir"
    } catch {
        Write-Fail "Failed to install Nginx: $_"
    }
}

# ── 5. Register Nginx as Windows Service via NSSM ─────────────────────────────
Write-Step 'Registering Nginx as a Windows Service'
$svc = Get-Service -Name 'nginx' -ErrorAction SilentlyContinue
if (-not $svc) {
    nssm install nginx "$NginxInstDir\nginx.exe" 2>&1 | Out-Null
    nssm set nginx AppDirectory $NginxInstDir 2>&1 | Out-Null
    nssm set nginx Description "Nginx Reverse Proxy for EIMS" 2>&1 | Out-Null
    nssm set nginx Start SERVICE_AUTO_START 2>&1 | Out-Null
    nssm set nginx AppStdout "$NginxInstDir\logs\nginx-stdout.log" 2>&1 | Out-Null
    nssm set nginx AppStderr "$NginxInstDir\logs\nginx-stderr.log" 2>&1 | Out-Null
    Write-Ok 'Nginx service registered'
} else {
    Write-Ok "Nginx service already registered (Status: $($svc.Status))"
}

# ── 6. PM2 and pm2-windows-service ────────────────────────────────────────────
Write-Step 'Installing PM2 and pm2-windows-service'
try {
    $pm2Check = npm list -g pm2 --depth=0 2>$null
    if ($pm2Check -match 'pm2@') {
        Write-Ok "PM2 already installed"
    } else {
        npm install -g pm2 | Out-Null
        Write-Ok 'PM2 installed globally'
    }
    $svcCheck = npm list -g pm2-windows-service --depth=0 2>$null
    if ($svcCheck -match 'pm2-windows-service@') {
        Write-Ok "pm2-windows-service already installed"
    } else {
        npm install -g pm2-windows-service | Out-Null
        Write-Ok 'pm2-windows-service installed globally'
    }
} catch {
    Write-Warn "npm global install issue: $_"
}

# ── 9. Application Directories ────────────────────────────────────────────────
Write-Step 'Creating application directories'
foreach ($dir in @($AppRoot, $FrontendPath, $BackendPath, "$BackendPath\logs", "$AppRoot\logs")) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        Write-Ok "Created: $dir"
    } else {
        Write-Ok "Exists:  $dir"
    }
}

# ── 10. Windows Firewall ──────────────────────────────────────────────────────
Write-Step 'Configuring Windows Firewall'
function Add-FWRule([string]$name, [int]$port, [string]$desc) {
    if (-not (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $name -Direction Inbound `
            -Protocol TCP -LocalPort $port -Action Allow -Description $desc | Out-Null
        Write-Ok "Firewall rule added: $name (port $port)"
    } else {
        Write-Ok "Firewall rule exists: $name"
    }
}
Add-FWRule 'EIMS - HTTP (Nginx)'  80  'EIMS HTTP via Nginx'
Add-FWRule 'EIMS - HTTPS (Nginx)' 443 'EIMS HTTPS via Nginx'
# Port 3001 (Node.js) is intentionally NOT opened externally - Nginx proxies it

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host '═══════════════════════════════════════════════════════' -ForegroundColor Cyan
Write-Host '  Prerequisites installation complete!' -ForegroundColor Green
Write-Host ''
Write-Host '  Installed:' -ForegroundColor White
Write-Host "    Node.js  : $(& node --version 2>$null)"
Write-Host "    Nginx    : $NginxInstDir\nginx.exe"
Write-Host "    NSSM     : $(& nssm version 2>$null | Select-Object -First 1)"
$pm2Ver = if (Get-Command pm2 -ErrorAction SilentlyContinue) { & pm2 --version 2>$null } else { 'installed - open a new shell to use it' }
Write-Host "    PM2      : $pm2Ver"
Write-Host "    IIS      : not required (Nginx serves static files directly)"
Write-Host ''
Write-Host '  Next step: run  .\02-deploy.ps1' -ForegroundColor White
Write-Host '═══════════════════════════════════════════════════════' -ForegroundColor Cyan
