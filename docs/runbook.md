# Runbook (PR-16)

For the person who runs the system. Commands are run in `src/` unless they start with `docker compose`.

## 1. Install
**Server (recommended): Docker.** Needs Docker Engine with Compose, 1 CPU, 1 GB RAM, 2 GB disk.
```bash
git clone https://github.com/mimr05-dev/price-change-explainer-extended.git && cd price-change-explainer-extended
cp .env.example .env          # edit it (section 2)
docker compose up --build -d
docker compose exec app npm run create-admin -- --email it.admin@company.my --name "IT Admin"
curl http://127.0.0.1:3000/api/health
```
**Server without Docker:** Node.js 22 LTS. `cd src && npm ci && npm run build && npm start`. Run it as a service
(Windows: NSSM or Task Scheduler "at startup"; Linux: systemd with `Restart=always`).
**Single PC:** the Windows installer (README). It keeps everything in `%APPDATA%\PriceChangeExplainerExtended`.

## 2. Configuration
All settings are environment variables (or `.env`, or the installed copy's `settings.json`); see `.env.example`.
Important ones: `LLM_API_KEY`, `LLM_MODEL`, `EXPORTS_DIR` / `COMPANY_DIR` (or `LEGACY_EXPORTS` / `LEGACY_COMPANY`
for Docker, mounted read only), `DATA_DIR`, `COOKIE_SECURE`, `LARGE_CHANGE_PCT`, `AI_DAILY_COST_CAP_USD`.
`SAMPLE_MODE` must be `0` in production (it creates demo accounts).
Time zone: business dates are Malaysian calendar dates (`TZ_BUSINESS=Asia/Kuala_Lumpur`); timestamps are UTC.

### HTTPS (reverse proxy)
The app listens on 127.0.0.1:3000. Put a reverse proxy in front with the company certificate, for example Caddy:
```
prices.randicor.my {
  reverse_proxy 127.0.0.1:3000
}
```
Then set `COOKIE_SECURE=1` (Secure cookie and HSTS) and restart.

## 3. Start and stop
| | Docker | Node |
|---|---|---|
| Start | `docker compose up -d` | `npm start` |
| Stop | `docker compose stop` (SIGTERM, clean close of the database) | Ctrl+C or stop the service |
| Restart | `docker compose restart` | restart the service |
| Status | `curl http://127.0.0.1:3000/api/health` | same |
Health returns `{"status":"ok","database":"ok",...}` or HTTP 503 with `"database":"unavailable"`.
Migrations run automatically at start (`npm run migrate` runs them alone).

## 4. Users
- First administrator: `npm run create-admin -- --email ... --name ...` (asks for the password; never a default).
- Other accounts: Administration page, **Create an account**. Supplier accounts must be linked to the SAP vendor.
  Give the initial password in person or by phone, never in the same email as the address; the person must change
  it at first sign-in.
- Someone leaves: **Disable** (ends their sessions at once). Locked out after 5 wrong passwords: wait 15 minutes or
  **Unlock**.

## 5. Legacy import (keeping in step with SAP)
1. In SAP: EXPORT screen, **Re-create SAP downloads** (or copy the latest files to the exports folder).
2. Approvals page, **Re-read the SAP export files** (or `npm run import`). It is read only and can be run any time.
3. Check: "Re-costing reproduces SAP: yes". If **NO**, do not use the procurement figures until it is solved: the
   SAP files may be incomplete, or SAP's costing rule changed. The flagged list shows unknown suppliers and items.
4. Approved prices: item manager downloads **new approved prices for SAP**, enters them in SAP (ME12), then re-runs
   the import; the Approvals page then shows **in SAP** for each.

## 6. Backup and restore
- **Backup** (safe while running): `npm run backup` (Docker: `docker compose exec app npm run backup`). Writes
  `DATA_DIR/backups/app-<time>.sqlite`. Schedule it daily (cron / Task Scheduler) and copy the backups to another
  machine; keep 90 days.
- **Restore:** stop the app; `npm run restore -- --from <backup file>`; start the app; check health and sign in.
  The replaced database is kept as `app.sqlite.before-restore`.
- Tested: [backup_restore_test.md](backup_restore_test.md) and `tests/unit/backup.test.ts`.

## 7. Rotating secrets
- **AI key:** create a new key with the provider; set `LLM_API_KEY` (or Administration, Test key, then save in
  settings for the installed copy); restart; revoke the old key with the provider.
- **Sessions:** to sign everyone out, `sqlite3 app.sqlite "DELETE FROM sessions"` or restart after disabling users.
- If a key was ever committed to git: revoke it first, then remove it from history.

## 8. Reading logs
One JSON object per line on the console (`docker compose logs -f app`). Fields: `time`, `level`, `msg`, `requestId`,
`method`, `path`, `status`, `ms`, `user` (id only). Every response has an `X-Request-Id` header: ask users for it and
search the logs. AI calls log `model`, `prompt`, `tokensIn`, `tokensOut`, `ms`, `valid`, `error`. Logs never contain
passwords, keys, cookies or supplier reasons. The audit trail (who changed what) is on the Administration page.
Set `LOG_LEVEL=debug` for more detail.

## 9. When something is down
| Situation | What users see | What to do |
|---|---|---|
| AI service down, slow, key rejected or cost cap reached | "Answer built without AI" with the reason; all figures and supplier reasons still shown | Check the AI provider status page; check the key; raise `AI_DAILY_COST_CAP_USD` only if the spend is expected. Nothing is lost. |
| Database unavailable (disk full, file locked, corrupt) | Error pages; health returns 503 | Check disk space and `DATA_DIR` permissions; restart. If the file is corrupt: stop, restore the last backup (section 6), tell the item managers which submissions after the backup must be entered again (see the backup time). |
| Import fails or re-costing does not reproduce SAP | Red mark on procurement and approvals pages | Re-create the SAP downloads; check the files are complete; read the flagged list. |
| Too many requests (HTTP 429) | "Too many requests" | Normal protection; if it is legitimate load, raise `API_RATE_PER_MIN`. |

## 10. Data protection
See README "Data protection (PDPA)". To delete a person's data on request: disable the account; the audit trail
keeps their past actions for the retention period (legal basis: business records).
