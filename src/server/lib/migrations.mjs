// Database migrations, applied in order and recorded in schema_migrations
// A released migration is never edited, a change goes into a new migration
export const MIGRATIONS = [
  {
    version: 1,
    name: '001_initial_schema',
    sql: `
-- ---------------------------------------------------------------- accounts
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('supplier','item_manager','procurement','admin')),
  vendor TEXT,                       -- SAP vendor number for supplier accounts
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  disabled INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL,
  created_by INTEGER,
  CHECK ((role = 'supplier') = (vendor IS NOT NULL))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- ---------------------------------------------------------------- legacy copy (read-only import from exported files)
CREATE TABLE import_runs (
  id INTEGER PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  exports_dir TEXT, company_dir TEXT,
  ok INTEGER NOT NULL DEFAULT 0,
  costing_date TEXT,
  recost_ok INTEGER,
  summary TEXT
);
CREATE TABLE import_issues (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES import_runs(id),
  kind TEXT NOT NULL,
  detail TEXT NOT NULL
);
CREATE TABLE legacy_vendors (vendor TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT, city TEXT, currency TEXT);
CREATE TABLE legacy_materials (material TEXT PRIMARY KEY, mtype TEXT, mgroup TEXT, description TEXT, uom TEXT);
CREATE TABLE legacy_costed_bom (
  product TEXT NOT NULL, product_desc TEXT, item_no TEXT NOT NULL, component TEXT NOT NULL,
  qty TEXT NOT NULL, uom TEXT, unit_cost TEXT NOT NULL, value TEXT NOT NULL, source TEXT,
  PRIMARY KEY (product, item_no)
);
CREATE TABLE legacy_product_totals (product TEXT PRIMARY KEY, material_cost TEXT NOT NULL, costing_date TEXT NOT NULL);
CREATE TABLE legacy_prices (
  vendor TEXT NOT NULL, material TEXT NOT NULL, price TEXT NOT NULL, precise_price TEXT NOT NULL,
  currency TEXT NOT NULL, per TEXT NOT NULL, uom TEXT, valid_from TEXT NOT NULL, valid_to TEXT NOT NULL, source TEXT,
  PRIMARY KEY (vendor, material, valid_from)
);
CREATE TABLE legacy_fx (currency TEXT NOT NULL, valid_from TEXT NOT NULL, rate TEXT NOT NULL, PRIMARY KEY (currency, valid_from));
CREATE TABLE legacy_old_bom (
  product TEXT PRIMARY KEY, product_desc TEXT, costing_date TEXT, material_cost TEXT, file TEXT
);
CREATE TABLE legacy_old_bom_lines (
  product TEXT NOT NULL, component TEXT NOT NULL, item_no TEXT, description TEXT, qty TEXT, unit_cost TEXT,
  ext_cost TEXT, row INTEGER, PRIMARY KEY (product, component)
);
CREATE VIEW supplier_items AS
  SELECT DISTINCT p.vendor, p.material, m.description, m.uom
  FROM legacy_prices p LEFT JOIN legacy_materials m ON m.material = p.material;

-- ---------------------------------------------------------------- submissions (history is never overwritten)
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  vendor TEXT NOT NULL,
  material TEXT NOT NULL,
  price TEXT NOT NULL,               -- exact decimal
  currency TEXT NOT NULL,
  per INTEGER NOT NULL CHECK (per IN (1, 100, 1000)),
  effective_date TEXT NOT NULL,      -- YYYY-MM-DD, Asia/Kuala_Lumpur
  reason TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  previous_price TEXT, previous_currency TEXT, previous_per INTEGER, previous_source TEXT,
  change_pct TEXT,
  flagged_large INTEGER NOT NULL DEFAULT 0,
  flag_note TEXT,
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  submitted_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_note TEXT,
  exported_at TEXT
);
-- double submissions: one live (pending or approved) price per supplier, item and date
CREATE UNIQUE INDEX submissions_one_live ON submissions (vendor, material, effective_date)
  WHERE status IN ('pending','approved');
CREATE INDEX submissions_status ON submissions (status);

-- ---------------------------------------------------------------- audit trail (append only)
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor_id INTEGER,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  request_id TEXT
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- ---------------------------------------------------------------- simulated e-mail (outbox shown on the page)
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER REFERENCES users(id), role TEXT,
  message TEXT NOT NULL, read_at TEXT
);

-- ---------------------------------------------------------------- AI calls (cost cap, rate limit, run log)
CREATE TABLE ai_calls (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, user_id INTEGER, product TEXT, provider TEXT,
  model TEXT, prompt_version TEXT, tokens_in INTEGER, tokens_out INTEGER, cost_usd TEXT, ms INTEGER,
  valid INTEGER, error TEXT, input TEXT, output TEXT
);
CREATE INDEX ai_calls_day ON ai_calls (day);
`,
  },
]
