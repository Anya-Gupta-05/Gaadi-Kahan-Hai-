/**
 * The only way to reach the database (CLAUDE.md section 13).
 *
 * - One connection per server process, kept on globalThis so dev hot-reload does not open more.
 * - On first use: create tables if missing, then seed from data/*.json if the DB is empty.
 *   This runs on the first request after the server starts, never during `next build`.
 * - The app's database (getDb, Reset demo) also gets three demo trips with chat history
 *   (lib/trips/demo.ts). openDatabase() alone (tests) does not, unless asked.
 * - Server-only: import from route handlers (`export const runtime = 'nodejs'`) and
 *   force-dynamic pages, never from client components.
 */
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { SCHEMA_SQL, SCHEMA_VERSION, TABLES_IN_DELETE_ORDER } from "./schema";
import { seedDemoTrips } from "../trips/demo";
import { DATA_DIR, insertSeed, loadSeedFiles, seedIfEmpty, type SeedData } from "./seed";

export type Db = Database.Database;

/**
 * The database file: data/app.db, or $DB_DIR/app.db when DB_DIR is set (a hosting volume mounted
 * there keeps the data across restarts without hiding the seed files in data/).
 */
export const DB_FILE = join(process.env.DB_DIR?.trim() || DATA_DIR, "app.db");

const globalForDb = globalThis as typeof globalThis & { __gaadiDb?: Db };

export type SeedOptions = { /** Also load the demo trips (lib/trips/demo.ts). */ demoTrips?: boolean };

/** Opens (or creates) a database, applies the schema and seeds it if empty. */
export function openDatabase(file: string = DB_FILE, seedData?: SeedData, { demoTrips = false }: SeedOptions = {}): Db {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  db.exec(SCHEMA_SQL);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
  if (seedIfEmpty(db, seedData ?? loadSeedFiles()) && demoTrips) seedDemoTrips(db);
  return db;
}

/** Drops all tables of a database made with an older schema version (demo data only). */
function migrate(db: Db): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  const hasTables = (db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'business'").get() as { n: number }).n > 0;
  if (!hasTables || version === SCHEMA_VERSION) return;
  db.pragma("foreign_keys = OFF");
  db.transaction(() => {
    for (const table of TABLES_IN_DELETE_ORDER) db.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  })();
  db.pragma("foreign_keys = ON");
}

/** The shared connection for this server process. */
export function getDb(): Db {
  if (!globalForDb.__gaadiDb) globalForDb.__gaadiDb = openDatabase(DB_FILE, undefined, { demoTrips: true });
  return globalForDb.__gaadiDb;
}

/** Wipes every table and reseeds, in one transaction (POST /api/demo/reset). */
export function resetDatabase(db: Db = getDb(), seedData: SeedData = loadSeedFiles(), { demoTrips = false }: SeedOptions = {}): void {
  db.transaction(() => {
    for (const table of TABLES_IN_DELETE_ORDER) db.prepare(`DELETE FROM ${table}`).run();
    insertSeed(db, seedData);
    if (demoTrips) seedDemoTrips(db);
  })();
}

/** Runs fn inside a transaction on the shared connection. */
export function withTransaction<T>(fn: (db: Db) => T, db: Db = getDb()): T {
  return db.transaction(() => fn(db))();
}

/** Prefixed unique id, e.g. newId("trip") → "trip_m3k9x2a7f1". */
export function newId(prefix: string): string {
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, "0");
  return `${prefix}_${time}${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export * from "./catalog";
