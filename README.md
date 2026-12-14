# rAIone License Dashboard

Tracks every license rAIone **pays for** (subscriptions, domains, servers) and every license it **sells** (client products and renewals) in one place: monthly money in and out, upcoming renewals, and items that still need details.

| Part | Stack | Runs on |
|---|---|---|
| `frontend/` | React 19, Tailwind CSS 4, Motion, TanStack Query (Vite) | Vercel, on your dashboard subdomain |
| `backend/` | Node 22+, Express 5, PostgreSQL | the VPS, behind nginx |

The examples below use `licenses.raione.net` for the dashboard and `licenses-api.raione.net` for the API. Use your own subdomains, but **keep both under `raione.net`**: the sign-in cookie is `SameSite=Strict` and only works when the dashboard and API share the same parent domain.

## What it does

- **Overview**: net monthly recurring (income − spend, annual ÷ 12), a 12-month projection of payments in and out, renewals due in the next 30 days, income by client, spend by license, and a "needs attention" list (trials, pending amounts, missing contacts or schedules, overdue renewals).
- **Licenses**: search, filter, sort, add, edit, delete and CSV export. Tabs for *We get paid* and *We pay*.
- **Renewals**: timeline by month, an overdue section, and *Mark renewed*, which moves an annual or quarterly date forward one cycle. Monthly renewals roll forward automatically from their renewal day.
- **Activity** (admins): append-only log of every sign-in, failed sign-in and change, with before/after values.
- **Users** (admins): create accounts, set roles (`admin`, `editor`, `viewer`), reset passwords, disable accounts. There is no public sign-up.

## Deploying the API on the VPS

Run these on the server (Ubuntu with nginx and Virtualmin).

**1. Node.js 22 or newer and PostgreSQL**

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs postgresql
```

**2. Code and a dedicated system user**

```bash
sudo useradd --system --home /opt/raione-licenses --shell /usr/sbin/nologin raione-licenses
sudo git clone https://github.com/absolute-solutions-sal/raione_license.git /opt/raione-licenses
sudo chown root:raione-licenses /opt/raione-licenses && sudo chmod 750 /opt/raione-licenses
cd /opt/raione-licenses/backend
sudo npm ci --ignore-scripts && sudo npm run build && sudo npm prune --omit=dev
```

The code stays owned by root: the service can read it but never change it.

**3. Database** (prompts for the role's password; generate one with `openssl rand -hex 32`)

```bash
sudo -u postgres psql -f /opt/raione-licenses/backend/deploy/setup-db.sql
```

PostgreSQL must listen on localhost only (the Ubuntu default). Never open port 5432 in the firewall.

**4. Configuration**

```bash
sudo cp .env.example .env
sudo nano .env        # DATABASE_URL password, CORS_ORIGINS = your dashboard URL
sudo chown root:root .env && sudo chmod 600 .env    # systemd reads it as root; the service user never can
```

**5. Create the tables, import the Excel sheet, create the first admin**

Copy `Licenses.xlsx` to the server (for example with `scp`), then:

```bash
sudo npm run migrate
sudo npm run import:excel -- /path/to/Licenses.xlsx --dry-run   # preview
sudo npm run import:excel -- /path/to/Licenses.xlsx             # import
sudo npm run user:create -- --email you@raione.net --name "Your Name" --role admin
rm /path/to/Licenses.xlsx                                        # the data now lives in the database
```

`user:create` asks for the password at a hidden prompt; add `--generate` to get a strong random one instead. Re-running the import only adds rows that are not already there (matched by name + license + payment direction).

**6. Run it as a sandboxed service**

```bash
sudo cp deploy/raione-licenses-api.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now raione-licenses-api
sudo journalctl -u raione-licenses-api -f      # should say "listening on http://127.0.0.1:4380"
```

**7. HTTPS with nginx**

Add a DNS `A` record for `licenses-api` pointing at the VPS. In Cloudflare, set it to **DNS only** (grey cloud): behind the proxy every visitor would share Cloudflare's IP address, and the per-IP sign-in limits would lock everyone out together. Then:

```bash
sudo deploy/enable-https.sh licenses-api.raione.net
```

The script checks that the name points at this server, issues the Let's Encrypt certificate, installs `deploy/nginx-licenses-api.conf`, and reloads nginx only if `nginx -t` passes. Renewal is automatic. Check with:

```bash
curl https://licenses-api.raione.net/api/health    # {"status":"ok"}
```

**8. Backups**

```bash
echo "0 3 * * * root /opt/raione-licenses/backend/deploy/backup.sh 2>&1 | logger -t raione-licenses-backup" | sudo tee /etc/cron.d/raione-licenses-backup
```

Results go to the system log (`journalctl -t raione-licenses-backup`).

Also copy `/var/backups/raione-licenses` off the server regularly.

**Updating later**

```bash
cd /opt/raione-licenses && sudo git pull
cd backend && sudo npm ci --ignore-scripts && sudo npm run build && sudo npm prune --omit=dev
sudo npm run migrate && sudo systemctl restart raione-licenses-api
```

## Deploying the dashboard on Vercel

1. Import the GitHub repository in Vercel and set **Root Directory** to `frontend` (framework: Vite).
2. Under **Settings → Environment Variables**, add `VITE_API_URL` = `https://licenses-api.raione.net`. The build stops with a clear error if this is missing or not `https`.
3. Under **Settings → Domains**, add your dashboard subdomain.
4. Make sure the API's `CORS_ORIGINS` in `backend/.env` is exactly that dashboard address, for example `https://licenses.raione.net`.

`frontend/vercel.json` already sets the security headers and the single-page-app routing.

## Local development

```bash
# API (needs a local PostgreSQL; put its URL in backend/.env with NODE_ENV=development)
cd backend && npm install && npm run build && npm run migrate && npm run dev

# Dashboard: http://localhost:5173, proxies /api to the API on port 4000
cd frontend && npm install && npm run dev
```

## Security

**Sign-in and sessions**
- Passwords are hashed with Argon2id (19 MiB, 2 passes). They are at least 12 characters and are never logged or returned by the API.
- Sessions live on the server. The browser only holds a random 256-bit token in a `__Host-` cookie that is `HttpOnly`, `Secure` and `SameSite=Strict`, so page scripts cannot read it and other sites cannot send it. The database stores only a SHA-256 hash of the token.
- Sessions end after 60 minutes idle or 12 hours in total. Signing out, changing a password, a reset or disabling an account ends sessions on the server immediately.
- Brute force is limited three ways: nginx (10 sign-ins a minute per IP), the app (10 failures per 15 minutes per IP), and a per-e-mail lockout after 5 failures. The lockout also applies to e-mails that don't exist, and unknown e-mails take as long as real ones, so nobody can find out which accounts exist.

**Requests**
- Cross-site request forgery is blocked by the SameSite cookie, an exact origin allow-list, refusal of browser-flagged cross-site requests, and a required custom header with a JSON body.
- Every input is validated against a strict schema: unknown fields are rejected and lengths, dates and amounts are checked. Every SQL query is parameterised.
- Roles are enforced by the API on every request, not just hidden in the UI.
- Errors never reveal internals. Responses are `no-store`, so financial data is not cached.

**Browser**
- A strict Content Security Policy allows only the app's own scripts and styles and the one API origin, and requires Trusted Types against DOM XSS.
- No framing, no referrer, `noindex`, and HSTS.
- CSV exports neutralise spreadsheet formula injection.

**Server**
- The API listens on localhost only, behind nginx with TLS 1.2+ and request size and time limits.
- The service runs as an unprivileged user inside a systemd sandbox: read-only system, no capabilities, filtered system calls.
- The database role has no superuser rights and the database is closed to other roles. The audit log is append-only at the database level.
- The production API refuses to start on unsafe settings (non-https origins, trusting any forwarded IP, missing config). Dependencies had no known vulnerabilities when this was built (`npm audit`).

**Still up to you**
- Keep Ubuntu patched (`unattended-upgrades`) and allow only SSH, HTTP and HTTPS in the firewall (`ufw`).
- Restrict server control panels (Webmin/Virtualmin) to your own IP addresses or a VPN, and turn on two-factor authentication for them.
- Give each person their own account with the lowest role they need. Disable accounts when people leave.
- Keep off-site copies of the backups.
- Review the Activity page now and then.
