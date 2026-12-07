# Developing

Users install the Windows program; operators follow [docs/runbook.md](docs/runbook.md). This page is for developers.

## Requirements
Node.js **22** (LTS) and npm 10. Docker for the container deployment. Python 3 only to cut the sample data again.
Commands are for Windows cmd. On macOS or Linux, use `cp` in place of `copy` and `export NAME=value` in place of `set NAME=value`.

## Get the code and run it
```cmd
git clone https://github.com/mimr05-dev/price-change-explainer-extended.git
cd price-change-explainer-extended
copy .env.example .env
cd src
npm ci
set SAMPLE_MODE=1
npm run build
npm start
```
1. Put your own key in `.env`. Never share or commit it.
2. `SAMPLE_MODE=1` uses the sample data. For the legacy folders, set `EXPORTS_DIR` and `COMPANY_DIR` in `.env`.
3. `npm start` runs the production build at `http://127.0.0.1:3000`.
4. `npm run dev` is the development server with hot reload, never for production.

The legacy system's folders are `exports` and `company_files` next to its docker-compose.yml. Set them in
`EXPORTS_DIR` and `COMPANY_DIR`, then run `npm run import`.

## Tests (no AI cost)
```cmd
npm run lint
npm run typecheck
npm run build
npm test
```
`npm test` runs the unit tests (costing gives the same figures as SAP, price checks, role permissions, approval flow,
AI checks with stand in models, backup and restore) and the end to end journey against the production build. The AI is
switched off (`LLM_PROVIDER=stub`) or replaced by fake answers, so the tests cost nothing. CI runs the same
(`.github/workflows/ci.yml`).

## Evaluation (uses your AI key)
```cmd
cd src
npx vite-node ../eval/run_eval.ts -- --exports <full exports> --company <full company_files> --model gpt-6-luna
npx vite-node ../eval/run_eval.ts -- --exports <full exports> --company <full company_files> --model gpt-5.6-luna
```
Writes `eval/results_<model>.json` and appends every call to `logs/run_log.jsonl`. Paste the tables into
`submission/evaluation.md`.

## Sample data
Cut by script from the full legacy folders: `python sample_data/make_sample.py <exports> <company_files>`
(products 200001, 200003, 200006; evaluation products are not included).

## Build the Windows installer
Push a tag: `git tag v1.0.0` then `git push origin v1.0.0`. `.github/workflows/release.yml` builds on a Windows runner
(the SQLite driver needs the Windows binary), bundles `node.exe`, the built app, the production `node_modules`
and the sample data, runs Inno Setup (`installer/pcx.iss`) and attaches
`PriceChangeExplainerExtended-Setup-<version>.exe` to the Release. The installer has no key, no `.env`, no accounts
and no company data. Test it on a clean Windows PC or Windows Sandbox without Node.js.

## Working rules
Work on a branch, commit small, and open a pull request that says what changed and how you checked it. Never commit
`.env`, a key, `*.sqlite`, installer files or company files. Before every push, both commands must print nothing:
```cmd
git ls-files | findstr /R "\.env$"
git grep -n -I -E "sk-[A-Za-z0-9_-]{20,}"
```

## Where things live
| To change | Edit |
|---|---|
| Database schema (add a new migration, never edit an old one) | `src/server/lib/migrations.mjs` |
| Reading the SAP downloads / Excel files | `src/server/lib/legacy-sap.mjs`, `legacy-xlsx.mjs` |
| Import job and re-costing check | `src/server/lib/importer.mjs` |
| Costing rule | `src/server/lib/costing.mjs` |
| Latest price, submission rules, flags, SAP export file | `src/server/utils/prices.ts` |
| Procurement comparison | `src/server/utils/recost.ts` |
| AI call, checks, fallback, limits | `src/server/utils/ai.ts`; prompt `src/server/prompts/explain_v1.ts` (new version = new file) |
| Input rules | `src/server/utils/schemas.ts` |
| Sign-in, sessions, lock-out, role check | `src/server/utils/auth.ts` |
| Who may call which route | the `requireUser(event, [...roles])` line at the top of each file in `src/server/api` |
| Security headers, rate limit, logs | `src/server/middleware/00.base.ts` |
| Pages | `src/app/pages/*.vue`; styles `src/app/assets/main.css` |
| Settings and their defaults | `src/server/lib/config.mjs`, `.env.example` |
| Container / installer | `Dockerfile`, `docker-compose.yml`, `installer/pcx.iss`, `.github/workflows/release.yml` |
