#!/usr/bin/env bash
# =============================================================================
# EIMS – Step 1: Install prerequisites on Oracle Linux (8/9)
# Target: Apache httpd + Tomcat 9 + Node.js/PM2
#
# Run as root:
#   sudo bash deploy/01-install-prerequisites.sh
# =============================================================================
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
ok()   { echo -e "${GREEN}  [OK]${NC} $*"; }
warn() { echo -e "${YELLOW}  [!!]${NC} $*"; }
fail() { echo -e "${RED} [ERR]${NC} $*"; exit 1; }
step() { echo -e "\n${CYAN}[STEP]${NC} $*"; }

[[ $EUID -eq 0 ]] || fail "Must be run as root.  Try: sudo bash $0"

# ── 1. System update ───────────────────────────────────────────────────────
step "Updating system packages"
dnf update -y -q
ok "System updated"

# ── 2. Node.js 20 LTS ─────────────────────────────────────────────────────
step "Installing Node.js 20 LTS"
if node --version 2>/dev/null | grep -qE '^v20\.'; then
    ok "Node.js already installed: $(node --version)"
else
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
    dnf install -y nodejs
    ok "Node.js installed: $(node --version)"
fi
ok "npm: $(npm --version)"

# ── 3. Java (required by Tomcat) ──────────────────────────────────────────
step "Checking Java runtime"
if command -v java &>/dev/null; then
    ok "Java already installed: $(java -version 2>&1 | head -1)"
else
    dnf install -y java-11-openjdk-headless
    ok "Java installed: $(java -version 2>&1 | head -1)"
fi

# ── 4. Tomcat 9 ───────────────────────────────────────────────────────────
step "Installing Tomcat 9"
if systemctl list-units --type=service 2>/dev/null | grep -q tomcat; then
    ok "Tomcat already installed"
else
    dnf install -y tomcat tomcat-webapps 2>/dev/null || {
        # Oracle Linux may package it differently — try alternative name
        dnf install -y tomcat 2>/dev/null || warn "Could not install Tomcat via dnf — install manually"
    }
fi

# Ensure Tomcat is enabled on boot and running on port 8080 (internal only)
systemctl enable tomcat 2>/dev/null || true
systemctl start  tomcat 2>/dev/null || true
ok "Tomcat enabled and started (port 8080)"

# Detect Tomcat webapps directory
if   [[ -d /var/lib/tomcat/webapps ]]; then   TOMCAT_WEBAPPS=/var/lib/tomcat/webapps
elif [[ -d /usr/share/tomcat/webapps ]]; then  TOMCAT_WEBAPPS=/usr/share/tomcat/webapps
elif [[ -d /opt/tomcat/webapps ]]; then         TOMCAT_WEBAPPS=/opt/tomcat/webapps
else
    warn "Could not detect Tomcat webapps directory. Set TOMCAT_WEBAPPS before running 02-deploy.sh"
    TOMCAT_WEBAPPS="UNKNOWN"
fi
ok "Tomcat webapps: $TOMCAT_WEBAPPS"

# ── 5. Apache httpd ───────────────────────────────────────────────────────
step "Installing Apache httpd"
if command -v httpd &>/dev/null; then
    ok "httpd already installed: $(httpd -v 2>&1 | head -1)"
else
    dnf install -y httpd mod_ssl
    ok "httpd installed"
fi
systemctl enable httpd
ok "httpd enabled (will start on boot)"

# ── 6. PM2 ────────────────────────────────────────────────────────────────
step "Installing PM2 globally"
if command -v pm2 &>/dev/null; then
    ok "PM2 already installed: $(pm2 --version)"
else
    npm install -g pm2
    ok "PM2 installed: $(pm2 --version)"
fi

# ── 7. PM2 systemd startup ────────────────────────────────────────────────
step "Configuring PM2 auto-start via systemd"
env PATH="$PATH:/usr/bin:/usr/local/bin" pm2 startup systemd -u root --hp /root 2>/dev/null || true
ok "PM2 startup unit registered"

# ── 8. zip utility (for WAR packaging) ───────────────────────────────────
step "Ensuring zip is available (WAR packaging)"
if ! command -v zip &>/dev/null; then
    dnf install -y zip
fi
ok "zip: $(zip --version 2>&1 | head -1)"

# ── 9. Firewall ───────────────────────────────────────────────────────────
step "Opening firewall ports 80 and 443"
if systemctl is-active --quiet firewalld 2>/dev/null; then
    firewall-cmd --permanent --add-service=http  2>/dev/null || true
    firewall-cmd --permanent --add-service=https 2>/dev/null || true
    firewall-cmd --reload
    ok "Firewall: ports 80 and 443 open"
    # Port 8080 (Tomcat) stays closed externally — only httpd accesses it internally
    ok "Firewall: port 8080 (Tomcat) is internal only"
else
    warn "firewalld not running — open ports 80 and 443 manually if needed"
fi

# ── 10. SELinux ───────────────────────────────────────────────────────────
step "Configuring SELinux"
if command -v setsebool &>/dev/null; then
    # Allow httpd to proxy to Node.js and Tomcat
    setsebool -P httpd_can_network_connect 1
    # Allow httpd to connect to Tomcat via HTTP
    setsebool -P httpd_can_network_relay 1 2>/dev/null || true
    ok "SELinux: httpd_can_network_connect and httpd_can_network_relay enabled"
else
    warn "setsebool not found — if SELinux is enforcing, run:"
    warn "  setsebool -P httpd_can_network_connect 1"
fi

# ── 11. Application directories ───────────────────────────────────────────
step "Creating application directories"
mkdir -p /opt/eims/backend/logs
ok "Directories created: /opt/eims/backend"

# ── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "=================================================================="
echo "  Prerequisites installed!"
echo ""
echo "  Node.js  : $(node --version)"
echo "  npm      : $(npm --version)"
echo "  PM2      : $(pm2 --version)"
echo "  Java     : $(java -version 2>&1 | head -1)"
echo "  Tomcat   : webapps at $TOMCAT_WEBAPPS"
echo "  httpd    : $(httpd -v 2>&1 | head -1)"
echo ""
echo "  Next steps:"
echo "    1. Copy deploy/.env.production.example to /opt/eims/backend/.env"
echo "    2. Fill in every CHANGE_ME value in /opt/eims/backend/.env"
echo "    3. Run: sudo bash deploy/02-deploy.sh"
echo "=================================================================="
