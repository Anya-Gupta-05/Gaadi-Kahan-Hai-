/**
 * SQLite schema (CLAUDE.md section 7). Columns are snake_case; lib/db/rows.ts maps them to the
 * camelCase types in lib/types.ts. JSON columns hold arrays/objects as TEXT. Timestamps are
 * ISO-8601 UTC strings. Additions beyond section 7 are listed in docs/DECISIONS.md.
 */

/**
 * Bump when the schema changes. A database with an older version is dropped and reseeded on
 * open (it only ever holds demo data). Stored in SQLite's PRAGMA user_version.
 * 1 = Phase 0, 2 = Phase 1/2 (nullable invoice_number, pending_commands.card/result),
 * 3 = Phase 3 (Devanagari rep names), 4 = UI languages (messages.text_en / text_hinglish),
 * 5 = tracking (checkpoints, auto_runs, weighbridges.operator_name_hi).
 */
export const SCHEMA_VERSION = 5;

export const TABLES_IN_DELETE_ORDER = [
  "auto_runs",
  "checkpoints",
  "events",
  "messages",
  "bills",
  "trips",
  "pending_commands",
  "invoice_counters",
  "trucks",
  "drivers",
  "sites",
  "weighbridges",
  "routes",
  "customers",
  "materials",
  "business",
] as const;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS business (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  name           TEXT NOT NULL,
  gstin          TEXT NOT NULL,
  address        TEXT NOT NULL,
  state_code     TEXT NOT NULL,
  invoice_prefix TEXT NOT NULL,
  phone          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  name_hi           TEXT NOT NULL,
  aliases           TEXT NOT NULL DEFAULT '[]',
  gstin             TEXT,
  main_phone        TEXT NOT NULL,
  default_rep_name  TEXT NOT NULL,
  default_rep_name_hi TEXT,       -- Devanagari, for Hindi messages; falls back to default_rep_name
  default_rep_phone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routes (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  toll_points   TEXT NOT NULL DEFAULT '[]',
  total_minutes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS weighbridges (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  operator_name  TEXT NOT NULL,
  operator_name_hi TEXT NOT NULL,
  operator_phone TEXT NOT NULL,
  near_site_ids  TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sites (
  id             TEXT PRIMARY KEY,
  customer_id    TEXT NOT NULL REFERENCES customers(id),
  name           TEXT NOT NULL,
  name_hi        TEXT NOT NULL,
  aliases        TEXT NOT NULL DEFAULT '[]',
  address        TEXT NOT NULL,
  pin            TEXT NOT NULL,
  state_code     TEXT NOT NULL,
  rep_name       TEXT,
  rep_name_hi    TEXT,           -- Devanagari; falls back to rep_name
  rep_phone      TEXT,
  weighbridge_id TEXT REFERENCES weighbridges(id),
  route_id       TEXT REFERENCES routes(id)
);
CREATE INDEX IF NOT EXISTS idx_sites_customer ON sites(customer_id);

CREATE TABLE IF NOT EXISTS drivers (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  phone   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trucks (
  id                TEXT PRIMARY KEY,
  reg_number        TEXT NOT NULL UNIQUE,
  display           TEXT NOT NULL,
  rto               TEXT NOT NULL,
  last4             TEXT NOT NULL,
  default_driver_id TEXT REFERENCES drivers(id)
);

CREATE TABLE IF NOT EXISTS materials (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  name_hi  TEXT NOT NULL,
  size_mm  INTEGER,
  aliases  TEXT NOT NULL DEFAULT '[]',
  hsn      TEXT NOT NULL,
  gst_rate REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id                      TEXT PRIMARY KEY,
  customer_id             TEXT NOT NULL REFERENCES customers(id),
  site_id                 TEXT NOT NULL REFERENCES sites(id),
  material_id             TEXT NOT NULL REFERENCES materials(id),
  quantity_tons           REAL NOT NULL,
  expected_at             TEXT,
  truck_id                TEXT REFERENCES trucks(id),
  driver_id               TEXT REFERENCES drivers(id),
  stage                   TEXT NOT NULL CHECK (stage IN (
                            'ORDERED','LOADING','BILL_PENDING','BILLED','IN_TRANSIT',
                            'AT_WEIGHBRIDGE','WEIGHED','DELIVERED','CANCELLED')),
  last_location           TEXT,
  eta                     TEXT,
  weighbridge_weight_tons REAL,
  created_at              TEXT NOT NULL,
  updated_at              TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trips_stage ON trips(stage);
CREATE INDEX IF NOT EXISTS idx_trips_truck ON trips(truck_id);

CREATE TABLE IF NOT EXISTS bills (
  id             TEXT PRIMARY KEY,
  trip_id        TEXT NOT NULL REFERENCES trips(id),
  invoice_number TEXT UNIQUE,  -- NULL while DRAFT; assigned at approval
  quantity_tons  REAL NOT NULL,
  rate_per_ton   REAL NOT NULL,
  taxable_value  REAL NOT NULL,
  cgst           REAL NOT NULL DEFAULT 0,
  sgst           REAL NOT NULL DEFAULT 0,
  igst           REAL NOT NULL DEFAULT 0,
  round_off      REAL NOT NULL DEFAULT 0,
  total          REAL NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('DRAFT','APPROVED','REJECTED')),
  approved_by    TEXT CHECK (approved_by IN ('ACCOUNTANT','OWNER')),
  approved_at    TEXT,
  notes          TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bills_trip ON bills(trip_id);

-- Last invoice number issued per financial year, so numbers are sequential and never reused.
CREATE TABLE IF NOT EXISTS invoice_counters (
  fy          TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id           TEXT PRIMARY KEY,
  trip_id      TEXT REFERENCES trips(id),
  contact_role TEXT NOT NULL CHECK (contact_role IN
                 ('DRIVER','RECEIVER_REP','WEIGHBRIDGE','CUSTOMER_MAIN','OWNER')),
  contact_id   TEXT NOT NULL,
  direction    TEXT NOT NULL CHECK (direction IN ('OUT','IN')),
  text         TEXT NOT NULL,
  text_lang    TEXT NOT NULL CHECK (text_lang IN ('hi','en')),
  kind         TEXT NOT NULL CHECK (kind IN ('TEXT','VOICE_NOTE','DOCUMENT')),
  document_url TEXT,
  created_at   TEXT NOT NULL,
  text_en      TEXT,            -- owner alerts only: English, for the UI language switch
  text_hinglish TEXT            -- owner alerts only: Hinglish (Roman Hindi)
);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_contact ON messages(contact_role, contact_id);

CREATE TABLE IF NOT EXISTS events (
  id         TEXT PRIMARY KEY,
  trip_id    TEXT NOT NULL REFERENCES trips(id),
  type       TEXT NOT NULL,
  from_stage TEXT,
  to_stage   TEXT,
  payload    TEXT NOT NULL DEFAULT '{}',
  actor      TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_trip ON events(trip_id);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);

CREATE TABLE IF NOT EXISTS pending_commands (
  id             TEXT PRIMARY KEY,
  transcript     TEXT NOT NULL,
  source         TEXT NOT NULL DEFAULT '"OWNER"',
  parsed         TEXT NOT NULL,
  missing_fields TEXT NOT NULL DEFAULT '[]',
  clarification  TEXT,
  card           TEXT,           -- ConfirmationCard JSON while AWAITING_CONFIRMATION
  result         TEXT,           -- ExecutionResult JSON once DONE (makes confirm idempotent)
  status         TEXT NOT NULL CHECK (status IN
                   ('AWAITING_CLARIFICATION','AWAITING_CONFIRMATION','DONE','CANCELLED')),
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_status ON pending_commands(status);

-- Toll points of a dispatched trip with their expected times (section 15), and the
-- missed-checkpoint follow-up state: asked_at → asked_again_at → alerted_at (once).
-- cleared_at: a driver location reply answered the follow-up.
CREATE TABLE IF NOT EXISTS checkpoints (
  trip_id                TEXT NOT NULL REFERENCES trips(id),
  idx                    INTEGER NOT NULL,
  name                   TEXT NOT NULL,
  name_hi                TEXT NOT NULL,
  minutes_from_dispatch  INTEGER NOT NULL,
  expected_at            TEXT NOT NULL,
  crossed_at             TEXT,
  cleared_at             TEXT,
  asked_at               TEXT,
  asked_again_at         TEXT,
  alerted_at             TEXT,
  PRIMARY KEY (trip_id, idx)
);

-- Trips on "Auto-run trip": POST /api/tick crosses their tolls at the expected times, then arrives.
CREATE TABLE IF NOT EXISTS auto_runs (
  trip_id    TEXT PRIMARY KEY REFERENCES trips(id),
  started_at TEXT NOT NULL
);
`;
