# Architecture and data flow

![Architecture and data flow](docs/architecture.png)

## Legacy versus new
| From the legacy system (read only) | Used for |
|---|---|
| `SAP_EXPORT_COSTED_BOM.csv` | today's BOM lines, unit costs, material cost per product, costing date |
| `SAP_EXPORT_PRICE_CONDITIONS.csv` | which supplier supplies which item (what a supplier may submit), current prices and validity |
| `SE16_TCURR.txt` | exchange rates (date stored as 99999999 minus the date) |
| `SE16_LFA1.txt`, `SE16_MARA.txt` | supplier and item names; unknown ones are flagged |
| `SAP_EXPORT_BOM.csv` | BOM structure (the costed BOM carries the same lines) |
| `company_files/price_lists/*.xlsx` | 4-decimal prices (SAP's list prints 2) so the re-costing matches SAP exactly |
| `company_files/Old Product Bom/*.xlsx` | last year's cost per item and product |

| New | |
|---|---|
| Nuxt 4 app (pages + `server/api` routes), one Node 22 process | `src/` |
| SQLite database with migrations | users, sessions, `legacy_*` copy, submissions, append-only `audit_log`, `notifications`, `ai_calls` |
| Export file `SAP_PRICE_UPDATE_<date>.csv` | approved prices for the item manager to enter in SAP |

Nothing connects to the SAP database; the legacy folders are mounted read only in Docker.

## The path of one submission
1. **Supplier page** (`app/pages/supplier.vue`): the form checks the fields, then `POST /api/supplier/submissions`.
2. **Server** (`server/api/supplier/submissions.post.ts`): middleware adds a request id, headers, rate and size limits;
   `requireUser(event, ['supplier'])`; zod schema; `createSubmission` checks the item belongs to the supplier's vendor
   (from the session), compares with the latest price (approved submission or SAP), flags > 30 % or currency change,
   and inserts it as `pending` (a unique index refuses a second live price for the same item and date).
   Audit record `submission_created`; message to the item managers' outbox.
3. **Database**: row in `submissions` with the exact decimal price, currency, price unit, effective date and reason.
4. **Approval** (`app/pages/manager.vue` → `POST /api/manager/submissions/:id/approve|reject`): only item managers or
   admins; one decision per submission; reject needs a reason. Audit `submission_approved` and `price_changed`
   (old and new price); supplier notified.
5. **Takes effect** on its effective date (Malaysia time): `latestPrice()` uses it from that date.
6. **Procurement** (`GET /api/procurement/products/:id?asOf=...`): `recost()` first reproduces SAP's figure from the
   imported prices, then re-costs with the approved (optionally pending) submissions, and compares with SAP and last
   year item by item, with each submission's effect.
7. **AI** (`POST .../explain`): only the changed items and their submissions are sent (ids, supplier names, reasons,
   effects; no personal data). The reply must cite submission ids that exist, belong to the items and are
   specific reasons; no new numbers. Otherwise the answer is built by code. The call is logged in `ai_calls`.
8. **SAP** (`GET /api/manager/export`): approved prices as a file; the item manager enters them in SAP; the next
   import shows them as "in SAP".

## Keeping SAP in step without writing to it
SAP stays the record for costing. This system holds what SAP cannot: the reason and the approval. The loop is:
approved price → export file → item manager enters it in SAP → SAP EXPORT → re-import → "in SAP" mark. Until the
mark appears, procurement's re-costed figure is ahead of SAP's, and both are shown side by side.

## Two layouts
| | Server (Docker or Node) | Installed (Windows) |
|---|---|---|
| Start | `docker compose up` / `npm start` | Start-menu shortcut → `node scripts/launch.mjs` (console window) |
| Runtime | Node 22 image / installed Node | bundled `node.exe` |
| Settings | environment / `.env` | `%APPDATA%\PriceChangeExplainerExtended\settings.json` from the first-run page |
| Database | `/data/app.sqlite` (volume) | `%APPDATA%\PriceChangeExplainerExtended\app.sqlite` |
| First admin | `npm run create-admin` | first-run page (local only) |
| Address | behind the HTTPS reverse proxy | `http://127.0.0.1:<free port>` |
