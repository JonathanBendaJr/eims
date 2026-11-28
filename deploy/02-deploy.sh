#!/usr/bin/env bash
# =============================================================================
# EIMS – Step 2: Build and deploy  (Oracle Linux + Tomcat 9 + Apache httpd)
#
# What this script does:
#   1. Builds the React frontend       (npm run build -> dist/)
#   2. Packages dist/ as eims.war      (deployed to Tomcat webapps/)
#   3. Compiles the TypeScript backend (npm run build -> backend/dist/)
#   4. Deploys backend build + deps    -> /opt/eims/backend/
#   5. Deploys httpd-eims.conf         -> /etc/httpd/conf.d/eims.conf
#   6. Deploys .env                    -> /opt/eims/backend/.env (chmod 600)
#   7. Runs Prisma database migrations
#   8. Starts / reloads the backend via PM2
#   9. Reloads Tomcat and httpd
#
# Usage:
#   sudo bash deploy/02-deploy.sh
#   sudo TOMCAT_WEBAPPS=/opt/tomcat/webapps bash deploy/02-deploy.sh
#   sudo SOURCE_ROOT=/custom/path ENV_FILE=/custom/.env bash deploy/02-deploy.sh
# =============================================================================
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
ok()   { echo -e "${GREEN}  [OK]${NC} $*"; }
warn() { echo -e "${YELLOW}  [!!]${NC} $*"; }
fail() { echo -e "${RED} [ERR]${NC} $*"; exit 1; }
step() { echo -e "\n${CYAN}[STEP]${NC} $*"; }

[[ $EUID -eq 0 ]] || fail "Must be run as root.  Try: sudo bash $0"

# ── Paths ──────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(dirname "$(realpath "$0")")"
SOURCE_ROOT="${SOURCE_ROOT:-$(dirname "$SCRIPT_DIR")}"
ENV_FILE="${ENV_FILE:-/opt/eims/backend/.env}"

FRONTEND_SRC="$SOURCE_ROOT/frontend"
BACKEND_SRC="$SOURCE_ROOT/backend"
HTTPD_CONF="$SCRIPT_DIR/httpd-eims.conf"
WEBXML_SRC="$SCRIPT_DIR/WEB-INF/web.xml"
BACKEND_DEST="/opt/eims/backend"

# Auto-detect Tomcat webapps directory
if   [[ -n "${TOMCAT_WEBAPPS:-}" ]]; then : # already set by caller
elif [[ -d /var/lib/tomcat/webapps ]]; then   TOMCAT_WEBAPPS=/var/lib/tomcat/webapps
elif [[ -d /usr/share/tomcat/webapps ]]; then  TOMCAT_WEBAPPS=/usr/share/tomcat/webapps
elif [[ -d /opt/tomcat/webapps ]]; then         TOMCAT_WEBAPPS=/opt/tomcat/webapps
else fail "Cannot find Tomcat webapps directory. Set TOMCAT_WEBAPPS=/path/to/webapps"
fi

# ── Preflight checks ───────────────────────────────────────────────────────
step "Preflight checks"
[[ -d "$FRONTEND_SRC" ]] || fail "Frontend source not found: $FRONTEND_SRC"
[[ -d "$BACKEND_SRC"  ]] || fail "Backend source not found:  $BACKEND_SRC"
[[ -f "$ENV_FILE"     ]] || fail ".env not found: $ENV_FILE
Steps:
  1. cp \"$SOURCE_ROOT/deploy/.env.production.example\" \"$ENV_FILE\"
  2. Edit $ENV_FILE and replace every CHANGE_ME value
  3. Re-run this script"
[[ -f "$WEBXML_SRC" ]] || fail "WEB-INF/web.xml not found at $WEBXML_SRC"
[[ -d "$TOMCAT_WEBAPPS" ]] || fail "Tomcat webapps not found: $TOMCAT_WEBAPPS"

command -v npm    &>/dev/null || fail "npm not found — run: sudo bash deploy/01-install-prerequisites.sh"
command -v pm2    &>/dev/null || fail "pm2 not found — run: npm install -g pm2"
command -v httpd  &>/dev/null || fail "httpd not found — run: sudo bash deploy/01-install-prerequisites.sh"
command -v zip    &>/dev/null || fail "zip not found — run: dnf install -y zip"

ok "npm     $(npm --version)"
ok "node    $(node --version)"
ok "pm2     $(pm2 --version)"
ok "Tomcat  webapps: $TOMCAT_WEBAPPS"

# ── 1. Build Frontend ──────────────────────────────────────────────────────
step "Building React frontend"
cd "$FRONTEND_SRC"
npm ci --prefer-offline --silent
npm run build
ok "Frontend build complete (dist/)"

# ── 2. Package frontend as WAR for Tomcat ─────────────────────────────────
step "Packaging eims.war for Tomcat"
DIST_DIR="$FRONTEND_SRC/dist"
WAR_WEBINF="$DIST_DIR/WEB-INF"

# Inject web.xml into the dist directory for SPA routing in Tomcat
mkdir -p "$WAR_WEBINF"
cp "$WEBXML_SRC" "$WAR_WEBINF/web.xml"

# Build the WAR (a WAR file is a ZIP with a WEB-INF/web.xml inside)
WAR_TMP="$(mktemp /tmp/eims-XXXX.war)"
(cd "$DIST_DIR" && zip -qr "$WAR_TMP" .)

# Remove WEB-INF from dist so it doesn't interfere with local dev
rm -rf "$WAR_WEBINF"

# Deploy WAR to Tomcat webapps/ — Tomcat will auto-unpack it
cp -f "$WAR_TMP" "$TOMCAT_WEBAPPS/eims.war"
rm -f "$WAR_TMP"
ok "eims.war deployed to $TOMCAT_WEBAPPS"

# ── 3. Build Backend ───────────────────────────────────────────────────────
step "Compiling TypeScript backend"
cd "$BACKEND_SRC"
npm ci --prefer-offline --silent
npm run build
ok "Backend build complete"

# ── 4. Deploy Backend ──────────────────────────────────────────────────────
step "Deploying backend to $BACKEND_DEST"
mkdir -p "$BACKEND_DEST/logs"

for item in dist prisma ecosystem.config.cjs package.json package-lock.json; do
    src="$BACKEND_SRC/$item"
    if [[ -e "$src" ]]; then
        if [[ -d "$src" ]]; then
            rsync -a --delete "$src/" "$BACKEND_DEST/$item/"
        else
            cp -f "$src" "$BACKEND_DEST/"
        fi
        ok "Copied $item"
    fi
done

cd "$BACKEND_DEST"
npm ci --omit=dev --prefer-offline --silent
ok "node_modules (production) installed"

# ── 5. Deploy .env ─────────────────────────────────────────────────────────
step "Deploying .env"
cp -f "$ENV_FILE" "$BACKEND_DEST/.env"
chmod 600 "$BACKEND_DEST/.env"
chown root:root "$BACKEND_DEST/.env"
ok ".env deployed (permissions: 600)"

# ── 6. Run Prisma Migrations ───────────────────────────────────────────────
step "Running database migrations"
cd "$BACKEND_DEST"
set -a
# shellcheck disable=SC1091
source "$BACKEND_DEST/.env"
set +a
npx prisma migrate deploy
ok "Migrations applied"

# ── 7. Deploy httpd Configuration ─────────────────────────────────────────
step "Deploying httpd config to /etc/httpd/conf.d/eims.conf"
if [[ -f "$HTTPD_CONF" ]]; then
    cp -f "$HTTPD_CONF" /etc/httpd/conf.d/eims.conf
    httpd -t
    ok "httpd config syntax OK"

    if systemctl is-active --quiet httpd; then
        systemctl reload httpd
        ok "httpd reloaded"
    else
        systemctl start httpd
        ok "httpd started"
    fi
else
    warn "httpd-eims.conf not found at $HTTPD_CONF — skipping httpd reload"
fi

# ── 8. Start / Reload PM2 Backend ─────────────────────────────────────────
step "Starting EIMS backend via PM2"
cd "$BACKEND_DEST"

if pm2 describe eims-backend &>/dev/null; then
    pm2 reload eims-backend
    ok "PM2: reloaded eims-backend (zero-downtime)"
else
    pm2 start ecosystem.config.cjs --env production
    ok "PM2: started eims-backend"
fi

pm2 save
ok "PM2 state saved"

# Ensure PM2 survives reboots
env PATH="$PATH:/usr/bin:/usr/local/bin" pm2 startup systemd -u root --hp /root 2>/dev/null || true
systemctl enable pm2-root 2>/dev/null || true

# ── 9. Reload Tomcat ──────────────────────────────────────────────────────
step "Reloading Tomcat (auto-deploys eims.war)"
if systemctl is-active --quiet tomcat 2>/dev/null; then
    # Give Tomcat a moment to auto-detect and unpack the new WAR
    # (Tomcat watches webapps/ and hot-deploys on WAR change)
    sleep 3
    # If the war wasn't auto-picked up, restart Tomcat
    if [[ ! -d "$TOMCAT_WEBAPPS/eims" ]]; then
        systemctl restart tomcat
        ok "Tomcat restarted — WAR will unpack in ~10 seconds"
    else
        ok "Tomcat auto-deployed eims.war"
    fi
else
    systemctl start tomcat
    ok "Tomcat started"
fi

# ── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "=================================================================="
echo "  Deployment complete!"
echo ""
echo "  Frontend : Tomcat $TOMCAT_WEBAPPS/eims/"
echo "             (served by httpd proxy at /)"
echo "  Backend  : $BACKEND_DEST  (PM2 / Node.js :3001)"
echo "  httpd    : /etc/httpd/conf.d/eims.conf  (port 80)"
echo ""
echo "  Ports:"
echo "    80 / 443  -->  Apache httpd  (public entry point)"
echo "    8080      -->  Tomcat        (eims.war, internal only)"
echo "    3001      -->  PM2 Node.js   (API, internal only)"
echo ""
echo "  Verify:"
echo "    systemctl status httpd tomcat"
echo "    pm2 list"
echo "    curl http://localhost/api/health"
echo "    curl -I http://localhost/"
echo "=================================================================="
