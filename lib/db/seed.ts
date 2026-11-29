/**
 * Loads data/business.json + data/seed.json into the database.
 * Idempotent: seedIfEmpty() only seeds a database with no business row, and every insert is
 * INSERT OR IGNORE, so running it twice never duplicates or fails.
 */
import type Database from "better-sqlite3";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BusinessFileSchema, SeedSchema, type Business, type Seed } from "../types";
import {
  insertSql,
  toBusinessRow,
  toCustomerRow,
  toDriverRow,
  toMaterialRow,
  toRouteRow,
  toSiteRow,
  toTruckRow,
  toWeighbridgeRow,
} from "./rows";

export const DATA_DIR = join(process.cwd(), "data");

export type SeedData = { business: Business; seed: Seed };

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(join(DATA_DIR, file), "utf8"));
}

/** Reads and validates the seed files. Throws with the zod issue list if a file is invalid. */
export function loadSeedFiles(): SeedData {
  const business = BusinessFileSchema.parse(readJson("business.json"));
  const seed = SeedSchema.parse(readJson("seed.json"));
  checkReferences(seed);
  const { _note: _ignored, ...businessFields } = business;
  void _ignored;
  return { business: businessFields, seed };
}

/** Cross-reference checks zod cannot express (ids that must exist, unique ids). */
export function checkReferences(seed: Seed): void {
  const problems: string[] = [];
  const ids = (list: { id: string }[]) => new Set(list.map((x) => x.id));
  const customers = ids(seed.customers);
  const sites = ids(seed.sites);
  const drivers = ids(seed.drivers);
  const weighbridges = ids(seed.weighbridges);
  const routes = ids(seed.routes);

  const all = [
    ...seed.customers,
    ...seed.sites,
    ...seed.drivers,
    ...seed.trucks,
    ...seed.materials,
    ...seed.weighbridges,
    ...seed.routes,
  ];
  const seen = new Set<string>();
  for (const { id } of all) {
    if (seen.has(id)) problems.push(`duplicate id ${id}`);
    seen.add(id);
  }

  for (const s of seed.sites) {
    if (!customers.has(s.customerId)) problems.push(`${s.id}: unknown customer ${s.customerId}`);
    if (s.weighbridgeId && !weighbridges.has(s.weighbridgeId)) problems.push(`${s.id}: unknown weighbridge ${s.weighbridgeId}`);
    if (s.routeId && !routes.has(s.routeId)) problems.push(`${s.id}: unknown route ${s.routeId}`);
    if ((s.repName === null) !== (s.repPhone === null)) problems.push(`${s.id}: repName and repPhone must both be set or both null`);
    if (s.repName === null && s.repNameHi !== null) problems.push(`${s.id}: repNameHi without repName`);
  }
  for (const t of seed.trucks) {
    if (t.defaultDriverId && !drivers.has(t.defaultDriverId)) problems.push(`${t.id}: unknown driver ${t.defaultDriverId}`);
    if (!t.regNumber.startsWith(t.rto) || !t.regNumber.endsWith(t.last4)) problems.push(`${t.id}: rto/last4 do not match regNumber`);
  }
  for (const w of seed.weighbridges) {
    for (const siteId of w.nearSiteIds) if (!sites.has(siteId)) problems.push(`${w.id}: unknown site ${siteId}`);
  }
  for (const r of seed.routes) {
    const minutes = r.tollPoints.map((t) => t.minutesFromDispatch);
    if (minutes.some((m, i) => i > 0 && m <= minutes[i - 1])) problems.push(`${r.id}: toll points must be in time order`);
    if (minutes[minutes.length - 1] >= r.totalMinutes) problems.push(`${r.id}: totalMinutes must be after the last toll`);
  }

  if (problems.length) throw new Error(`data/seed.json is inconsistent:\n- ${problems.join("\n- ")}`);
}

/** Inserts seed data in one transaction. Order respects foreign keys. */
export function insertSeed(db: Database.Database, { business, seed }: SeedData): void {
  const insertAll = <T>(table: string, items: T[], toRow: (item: T) => Record<string, unknown>) => {
    if (items.length === 0) return;
    const stmt = db.prepare(insertSql(table, toRow(items[0]), "INSERT OR IGNORE"));
    for (const item of items) stmt.run(toRow(item));
  };
  db.transaction(() => {
    insertAll("business", [business], toBusinessRow);
    insertAll("routes", seed.routes, toRouteRow);
    insertAll("weighbridges", seed.weighbridges, toWeighbridgeRow);
    insertAll("customers", seed.customers, toCustomerRow);
    insertAll("sites", seed.sites, toSiteRow);
    insertAll("drivers", seed.drivers, toDriverRow);
    insertAll("trucks", seed.trucks, toTruckRow);
    insertAll("materials", seed.materials, toMaterialRow);
  })();
}

/** Seeds only when the database has never been seeded (no business row). Returns true if it seeded. */
export function seedIfEmpty(db: Database.Database, data: SeedData = loadSeedFiles()): boolean {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM business").get() as { n: number };
  if (n > 0) return false;
  insertSeed(db, data);
  return true;
}
