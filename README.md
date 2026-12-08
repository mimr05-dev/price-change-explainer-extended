# Price change explainer extended (Scenario 2)

**Author:** Mohamed Irsshad bin Mohamed Ridzuan · Capstone 1 · Licence: [MIT](LICENSE) · Node.js 22 · Nuxt 4

## Which scenario fits you?
This is **Scenario 2**: a new supplier price submission system that the company has to roll out and adopt.
If your company is **not ready to roll out and adopt a new system** and needs a workaround on its existing files,
go to [Price change explainer](https://github.com/mimr05-dev/price-change-explainer) (Scenario 1).

## Problem
Randicor Epic Sdn Bhd builds products from 15 to 20 purchased items, most from several local and overseas suppliers.
Suppliers email new prices; the item manager types them into an Excel master list and jots down the reason, often
vaguely or not at all; SAP has no field for the reason. When a distributor asks why a product costs more,
procurement spends most of an hour comparing BOMs and reading Excel remarks, and often finds no reason.

**"Fast" means:** suppliers enter each price **with a required reason**, the item manager approves it in a queue,
and procurement picks a product and sees, in seconds, the product re-costed with the new prices next to SAP's
cost and last year's, which items go up or down, how much each contributes, and the reason each supplier gave,
traced to the submission (supplier and date).

## What it does
| Page | Who | What |
|---|---|---|
| Sign in | everyone | email + password; 5 wrong passwords lock the account for 15 minutes |
| My prices | supplier | form (item: only its own; price; currency; price per 1, 100 or 1000; effective date; **required reason**), checked in the page and again on the server; full history with status |
| Approvals | item manager | queue with the latest price, the change in %, flags (over 30 %, currency change, no earlier price), approve or reject (reject needs a reason); download approved prices as a file for SAP; shows which approved prices SAP already has |
| Administration | administrator | create accounts (initial password must be changed at first sign-in), disable, unlock; audit trail; AI use and cost per day |
| Procurement | procurement | choose a product: last year (Old Product Bom), SAP today (costed BOM), re-costed with the submitted prices on a chosen date; items up/down with their share; the AI explanation with each reason quoted and traced to its submission |

Behind the pages: a read-only, re-runnable **import** of the SAP export files and company Excel files into our own
SQLite database (the legacy database is never touched); **re-costing that reproduces today's SAP cost exactly**
(214 of 214 lines) before any submission is applied; an **append-only audit trail**; and the **AI called from the
server only**, with checks, a fallback, a rate limit and a daily cost cap.

**Screens** (sample data):

| Supplier | Item manager | Procurement |
|---|---|---|
| ![Supplier](docs/supplier.png) | ![Approvals](docs/manager.png) | ![Procurement](docs/procurement.png) |

## Install and use (user copy, Windows)
1. **Download** `PriceChangeExplainerExtended-Setup-<version>.exe` from the
   [Releases page](https://github.com/mimr05-dev/price-change-explainer-extended/releases).
2. **Run it.** If Windows says "Windows protected your PC" (the installer is not code-signed), click **More info**,
   then **Run anyway**. Keep the default folder or choose a short one such as `D:\PriceChangeExplainerExtended`
   (a deep folder breaks Windows' 260-character path limit). Next, Finish. (Tested on my own Windows 11 computer.)
3. **Open** "Price Change Explainer Extended" from the Start menu or desktop. A console window opens (closing it
   stops the system) and the browser opens the page.
4. **First time only:** paste your AI key and press **Test key**; enter the folder with the SAP export files and the
   folder with the company's Excel files, or tick **Use sample data**; create the first administrator (your own
   password; there is no default password); press **Save and start**.
5. **Use it:** sign in. A supplier submits a price, the item manager approves it, procurement reads the explanation.

Your key, your cost: the AI service bills your account, about **USD 0.0001 to 0.0004 per explanation** with gpt-6-luna
([cost estimate](submission/cost_estimate.md)). Data lives in `%APPDATA%\PriceChangeExplainerExtended` (database,
backups, settings); updating keeps it; uninstalling asks whether to remove it (default: keep).

**Sample data:** products 200001 RICE COOKER 1.8L, 200003 ELECTRIC KETTLE 1.7L, 200006 STANDING FAN 16IN. With
"Use sample data" these **demo accounts** exist, password `Demo-Password-2026` (sample mode only):
`harmoni@demo.example` and `hochiminh@demo.example` (suppliers), `manager@demo.example`,
`procurement@demo.example`, `admin@demo.example`. Try first: sign in as `hochiminh@demo.example`, submit a new price
for MOTOR 120W effective 1 January 2027 with a reason; approve it as `manager@`; open STANDING FAN 16IN as
`procurement@` and press **Explain the change**.

**Troubleshooting:** *page does not open*: the console window prints the address; open it. *Key rejected*:
Administration, test the key again; explanations still work without AI (built by the program). *Port in use*: the
launcher picks the next free port. *Folder not accepted*: the SAP folder must hold `SAP_EXPORT_COSTED_BOM.csv` and
the other downloads; the company folder must hold `price_lists` and `Old Product Bom`. *Error 206, the filename
or extension is too long* (during install): keep the default install folder; a deep folder makes the paths of the
app's files longer than the 260 characters Windows allows.

## Run as a server (operator)
From a clean checkout, with Docker:
```bash
cp .env.example .env        # set LLM_API_KEY, LEGACY_EXPORTS, LEGACY_COMPANY; SAMPLE_MODE=0
docker compose up --build -d
docker compose exec app npm run create-admin -- --email you@company.my --name "Your Name"
```
Without Docker (Node.js 22): `cd src && npm ci && npm run build && npm start`. The production start applies
database migrations and runs the built server (`.output`), never the development server. Everything an operator
needs (configuration, HTTPS proxy, users, backup and restore, logs, secrets, outages) is in
[docs/runbook.md](docs/runbook.md).

## Demo video


https://github.com/user-attachments/assets/22a5b0b0-605d-4ca3-80f9-29d628c037a2



*(About 2 minutes: install from the release, first-run setup, a supplier submits a price with a reason, the item
manager approves, procurement gets the explanation, and the administrator's audit trail.)*

## Architecture
![Architecture and data flow](docs/architecture.png)

Details: [ARCHITECTURE.md](ARCHITECTURE.md). Developers: [DEVELOPING.md](DEVELOPING.md).

## Production readiness (PR-1 to PR-17)
| ID | How it is met | Evidence |
|---|---|---|
| PR-1 | `docker compose up` or `npm run build && npm start` (production build); all settings from environment / `.env`; Node 22 stated (`engines`, Dockerfile) | Dockerfile, docker-compose.yml, scripts/start.mjs |
| PR-2 | `/api/health` (app, database, schema version, last import); JSON logs to the console with a request id; clean stop on SIGTERM | server/api/health.get.ts, server/middleware/00.base.ts |
| PR-3 | SQLite with numbered migrations; Docker volume / user data folder; prices stored as exact decimal text, maths in decimal.js (SAP's own float rounding mirrored only where we reproduce SAP); dates are Malaysia calendar dates, a price takes effect at 00:00 MYT | server/lib/migrations.mjs, db.mjs |
| PR-4 | every login (and failure), submission, approval, rejection, price change, export, account change, import: who, what, when, old, new, reason, request id; database triggers refuse UPDATE/DELETE on `audit_log` | migrations (triggers), tests/unit/approval.test.ts |
| PR-5 | `npm run backup` (online SQLite backup), `npm run restore`; tested: a submission made before the backup is back after the restore | tests/unit/backup.test.ts, [docs/backup_restore_test.md](docs/backup_restore_test.md) |
| PR-6 | roles supplier / item manager / procurement / admin; bcrypt (12 rounds); cookie httpOnly, SameSite=Strict, Secure via `COOKIE_SECURE=1`; 20 sign-ins per minute per address and lock after 5 failures; admin creates/disables; no default password (first admin chosen at setup or with `create-admin`) | server/utils/auth.ts |
| PR-7 | every route calls `requireUser(event, roles)`; supplier data filtered by the vendor in the session, never by a request value | tests/unit/permissions.test.ts, tests/e2e |
| PR-8 | pending, then approved or rejected (reject needs a reason), takes effect on its date; one live price per supplier, item and date (unique index); over 30 % or currency change flagged; suppliers see status | server/utils/prices.ts |
| PR-9 | re-runnable read-only import; re-costing check; export file for SAP entry; unknown suppliers/items flagged | server/lib/importer.mjs, /api/manager/export |
| PR-10 | zod schemas on every input (strict, no extra fields); Vue escapes output; 32 KB request limit | server/utils/schemas.ts |
| PR-11 | CSP, nosniff, no framing, no-referrer; API rate limit; same-origin check on writes; no secrets in logs or browser; `npm audit --omit=dev` has no high or critical | middleware, CI |
| PR-12 | server only; 25 s timeout, 1 retry; fallback without AI; 5 per user per minute; daily cost cap; versioned prompts; minimal facts; every cited id checked; every call logged | server/utils/ai.ts, tests/unit/ai.test.ts |
| PR-13 | `npm test`: re-costing, validation, permissions, approval flow, AI controls, backup, and an end-to-end journey on the production build; GitHub Actions runs lint, type check, build, tests | .github/workflows/ci.yml |
| PR-14 | phone and desktop layouts, keyboard and visible focus, labelled fields, plain errors, loading / empty / failure states, contrast checked | ![phone](docs/procurement_phone.png) |
| PR-15 | 20 users at once, worst page p95 **222 ms**; AI answer shows progress and falls back after 25 s | [docs/capacity.md](docs/capacity.md) |
| PR-16 | [docs/runbook.md](docs/runbook.md) | |
| PR-17 | only email and company name stored; no phone numbers; retention and PDPA notes | runbook, "Data protection" |

**Simulated:** e-mail (messages appear on the page and in the log), single sign-on (local accounts instead),
HTTPS (reverse proxy documented; `COOKIE_SECURE=1` switches the secure cookie on), cloud hosting, and writing to
SAP (the export file stands in for it).

## Time saved
Question: "why will product X cost more from January?" for a 15 to 19 item product where 4 items have new prices
from 2 to 4 suppliers. "Before" is the manual process of the brief; "after" was timed on the prototype
(procurement page loads in under 0.3 s; explanation 0 to 25 s; reading timed by hand).

| Step | Before (minutes) | After (minutes) |
| --- | --- | --- |
| Item manager: read supplier email, type price into Excel and note the reason (per submission, 4 submissions) | 4 x 5 = 20 | 4 x 1.5 = 6 (read reason, approve) |
| Item manager: enter approved prices in SAP | 4 x 2 = 8 | 4 x 2 = 8 (same, from the export file) |
| Procurement: download new BOM, find last year's sheet | 5 | 0 |
| Compare BOMs, find items up and down | 15 | 0.1 |
| Open price lists and find this year's reasons | 20 | 0.5 |
| Work out contributions and write the reply | 10 | 3 |
| **Total** | **78** | **17.6** |

Time saved: **about 60 minutes (77 %)** per question including the item manager's work; procurement alone goes
from 50 to 3.6 minutes. Assumptions: experienced staff, 4 changed items, no interruptions. Timed on my own computer
in the demo: the explanation appeared about 5 s after pressing **Explain the change**.

## Cost estimate
Measured on the evaluation run: about 565 input and 75 output tokens for a product with one or two submissions,
**USD 0.0001 per explanation** with gpt-6-luna. A product with 10 submissions is about USD 0.0004, so about
**USD 0.20 a month** at 500 explanations. Daily cap: USD 2.
Details: [submission/cost_estimate.md](submission/cost_estimate.md).

## Evaluation
6 questions with known answers on products not used while building (vague reason, several suppliers, prompt
injection, flagged large change, pending submission). With gpt-6-luna and with gpt-5.6-luna: **5/5 reasons found,
0 made up, every check passed**. Details, and an error in my own scoring that I found and fixed:
[submission/evaluation.md](submission/evaluation.md).

## Security
Each supplier sees and changes only its own items and prices, checked on the server for every route (tested by
calling the API directly as another supplier). All input is validated with strict zod schemas; supplier text is
shown with Vue's escaping and never as HTML; the export file neutralises spreadsheet formulas. Supplier reasons are
untrusted: they go to the AI inside a facts block, reasons that read like instructions are marked "suspicious"
and can never support a theme, and every answer is checked against the data before it is shown. The AI key is
only on the server (settings file or environment) and never sent to the browser; `.env` is git-ignored.

## Data protection (PDPA)
- **Stored about people:** account email, display name, role, the supplier company it belongs to, sign-in failures
  and the audit trail of what they did. No phone numbers, addresses or personal IDs; supplier contacts beyond the
  sign-in email are not needed and not collected.
- **Kept:** accounts until disabled plus 2 years; submissions, prices and the audit trail 7 years (business and tax
  records); AI call log 1 year; backups 90 days. An administrator disables accounts when someone leaves.
- **PDPA 2010 notes:** purpose (managing supplier prices) is told to users on the sign-in page notice and contract;
  access only by role; data is kept in Malaysia (on-premise or a Malaysian region); the AI provider receives no
  personal data (only item numbers, company names, prices and reasons); a person may ask the administrator for
  access or correction; breaches are reported per the runbook.

## Assumptions, risks and limits
- SAP costs a BOM as the simple average of all supplier prices valid on the costing date at that date's rate (stated
  in the Old Product Bom sheets, checked against the costed BOM on every import). If SAP's rule changes, the import
  reports "re-costing does not reproduce SAP" and procurement sees a red mark.
- The SAP price download prints 2 decimals; 4-decimal prices are taken from the item managers' price lists when they
  round to SAP's figure.
- The re-costed figure uses the latest exchange rate in `SE16_TCURR.txt` on the chosen date; rates are not entered in
  this system.
- **When not to trust the answer:** reasons are what suppliers typed; flagged and pending submissions; any amount
  listed as "not from a submission"; and the change since last year that happened before this system (its reasons
  are in the Excel price lists, see Scenario 1).
- Built: everything in the table above. Only designed: real e-mail, SSO, automatic SAP update.

## Improvement plan
**Prototype:** send real e-mail (Microsoft 365) and support SSO; let the item manager ask the supplier a question
instead of only approving or rejecting; import the 2026 Excel remarks once so last year's change is explained too;
a nightly scheduled import and backup; Postgres when more than one server is needed; code-sign the installer.

**Roll-out and keeping SAP in step:** start with the 10 suppliers that cause most of the cost change (most of the
spend sits with few suppliers). Suppliers who will not use the page: the item manager submits on their behalf from
their email, marked "entered by item manager", so every price still has a reason. Approval stays with the item
manager for the item; changes above 30 % need procurement too (a second approval is a small change to the workflow).
SAP entry stays with the item manager, from the export file, until IT agrees to an SAP upload (LSMW or a BAPI job)
that reads the same file; the "in SAP" mark on the Approvals page shows anything not entered yet.

**Plan:** (1) pilot 6 weeks with 10 suppliers and 2 item managers, about 15 hours of setup and training, server cost
under RM 100 a month; (2) all suppliers before the next year-end price round; (3) SAP upload job with IT. Who must
change: suppliers (use the page), item managers (approve in the queue instead of Excel), procurement (use the page
for answers). Risks: suppliers ignore the page (mitigation: price only accepted through it after the pilot, the item
manager can enter on their behalf); vague reasons (rejected with a note); SAP and the system drift (the "in SAP"
check and the weekly import).

## AI assistance
I used an AI coding assistant (Claude) to help write and review code and documents. I ran every test and can
explain each part.

## License
MIT, see [LICENSE](LICENSE).
