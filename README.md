# Enterprise Infrastructure Monitoring System (EIMS)

A production-ready monitoring platform for databases, web services, and network devices with real-time incident management and email alerting.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS v4 |
| Backend | Node.js + Express 5 + TypeScript + Socket.IO |
| Database | Microsoft SQL Server (Prisma v5 ORM) |
| Scheduler | node-cron (runs every 30 s) |
| Auth | JWT (access + refresh tokens) + bcrypt |
| Email | Nodemailer (SMTP) |

---

## Prerequisites

- Node.js 20 LTS or later
- npm 10+
- Microsoft SQL Server 2019+ (Express edition is free)
- An SMTP server for email notifications

---

## Quick Start (Development)

### 1. Clone & install dependencies

```bash
git clone <repo-url>
cd eims

# Backend
cd backend && npm install

# Frontend
cd ../frontend && npm install
```

### 2. Configure environment

```bash
cd backend
cp ../.env.example .env
# Edit .env with your SQL Server connection, SMTP, and secret values
```

**Generate a 64-character hex encryption key:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Paste the output as `ENCRYPTION_KEY` in `.env`.

**Generate JWT secrets (run twice for two different values):**
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 3. Set up the database

```bash
cd backend
npm run db:push     # Creates all tables from schema.prisma
npm run db:seed     # Seeds roles, permissions, and default admin user
```

### 4. Start development servers

```bash
# Terminal 1 — backend
cd backend && npm run dev

# Terminal 2 — frontend
cd frontend && npm run dev
```

Open [http://localhost:5173](http://localhost:5173).  
Default admin credentials are set via `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`.

---

## Environment Variables

See [`.env.example`](.env.example) for all variables. Critical ones:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | Full SQL Server connection string (auto-built from components if not set) |
| `DB_SERVER` | SQL Server hostname |
| `DB_PORT` | SQL Server port (default 1433) |
| `DB_NAME` | Database name |
| `DB_USER` / `DB_PASSWORD` | Credentials |
| `ENCRYPTION_KEY` | 64-char hex string for AES-256-GCM (database password encryption) |
| `JWT_SECRET` | 64-char hex string for access token signing |
| `JWT_REFRESH_SECRET` | 64-char hex string for refresh token signing |
| `SMTP_HOST` / `SMTP_PORT` | SMTP server for email notifications |
| `SMTP_USER` / `SMTP_PASS` | SMTP credentials |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Initial superadmin account |

---

## Production Deployment (Windows Server 2022)

### 1. Install Node.js and PM2

```powershell
# Download and install Node.js 20 LTS from https://nodejs.org
# Then install PM2 globally
npm install -g pm2 pm2-windows-startup
pm2-startup install
```

### 2. Build the applications

```bash
# Backend
cd backend
npm install --production=false
npm run db:generate
npm run build

# Frontend
cd ../frontend
npm install
npm run build
```

### 3. Configure PM2

Create `ecosystem.config.js` in the project root:

```javascript
module.exports = {
  apps: [{
    name: 'eims-backend',
    script: './backend/dist/index.js',
    cwd: './backend',
    instances: 1,
    env: {
      NODE_ENV: 'production',
      PORT: 3001,
    },
    env_file: './backend/.env',
    max_memory_restart: '500M',
    error_file: './logs/backend-error.log',
    out_file: './logs/backend-out.log',
  }]
};
```

```bash
pm2 start ecosystem.config.js
pm2 save
```

### 4. Serve the frontend

Copy `frontend/dist/` to your web server (IIS or Nginx on Windows).

**IIS web.config** (place in the `dist/` folder):
```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="SPA fallback" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
    <staticContent>
      <mimeMap fileExtension=".woff2" mimeType="font/woff2" />
    </staticContent>
  </system.webServer>
</configuration>
```

**Nginx proxy** (alternative):
```nginx
server {
    listen 80;
    server_name your-domain.com;
    root /var/www/eims;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
    }

    location /ws/ {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
    }
}
```

---

## Production Deployment (Ubuntu 22.04 / 24.04)

```bash
# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2
sudo npm install -g pm2

# Install SQL Server tools (optional, for sqlcmd)
# See https://docs.microsoft.com/sql/linux/sql-server-linux-setup-tools

# Clone and build
git clone <repo-url> /opt/eims
cd /opt/eims
cd backend && npm ci && npm run build
cd ../frontend && npm ci && npm run build

# Start
pm2 start ecosystem.config.js
pm2 startup systemd
pm2 save
```

---

## Database Maintenance

```bash
# Apply schema changes without resetting data
npm run db:push

# Open Prisma Studio (GUI database browser)
npm run db:studio

# Re-run seeds (idempotent — safe to re-run)
npm run db:seed
```

---

## Optional Database Drivers

EIMS monitors SQL Server databases out of the box. To monitor MySQL, PostgreSQL, or Oracle, install the driver in the backend:

```bash
# MySQL
npm install mysql2

# PostgreSQL
npm install pg

# Oracle (requires Oracle Instant Client — see https://oracle.github.io/node-oracledb)
npm install oracledb
```

---

## Roles & Permissions

| Role | Level |
|------|-------|
| Super Administrator | Full access, bypasses all permission checks |
| Administrator | Full access except system settings |
| Security Analyst | Read-only on all modules + incidents |
| Operations Engineer | Resources, monitoring, incidents |
| Network Engineer | Network resources + monitoring |
| Reporting Analyst | Reports + read-only dashboard |
| Viewer | Dashboard + live monitoring (read-only) |

---

## Architecture

```
frontend/           React SPA (Vite)
  src/
    pages/          One component per route
    components/     Shared UI
    contexts/       Auth context (JWT management)
    lib/api.ts      Axios instance with token refresh

backend/
  prisma/
    schema.prisma   SQL Server schema
  src/
    config/         Env vars, database client
    controllers/    Request handlers
    middleware/     Auth, RBAC, audit log
    routes/         Express routers
    services/
      monitoring/   httpMonitor, databaseMonitor, networkMonitor, monitoringEngine
      incidentService.ts
      notification/emailService.ts
    utils/          Encryption, logger, asyncHandler
    seed.ts         Initial data
```

---

## Security Notes

- Database passwords are encrypted at rest with AES-256-GCM before storage
- Encryption key lives only in the environment, never in the database
- JWT access tokens expire in 1 hour; refresh tokens rotate on use
- Audit logs sanitize all keys containing "password", "token", or "secret"
- HTTP monitoring blocks SSRF targets (169.254.169.254, file://, etc.)
- Rate limiting: 10 login attempts per 15 min, 1000 API calls per 15 min
