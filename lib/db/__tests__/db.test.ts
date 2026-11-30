import Database from "better-sqlite3";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BusinessSchema,
  CustomerSchema,
  DriverSchema,
  MaterialSchema,
  ParsedCommandSchema,
  PendingCommandSchema,
  RouteSchema,
  SiteSchema,
  TruckSchema,
  WeighbridgeSchema,
  type PendingCommand,
} from "../../types";
import { getCatalog, getTableCounts, openDatabase, resetDatabase, type Db } from "../index";
import { fromPendingCommandRow, insertSql, toPendingCommandRow } from "../rows";
import { SCHEMA_VERSION } from "../schema";
import { checkReferences, insertSeed, loadSeedFiles, seedIfEmpty } from "../seed";

const DEVANAGARI = /[ऀ-ॿ]/;
const ROMAN = /[A-Za-z]/;

let db: Db | undefined;
afterEach(() => {
  db?.close();
  db = undefined;
});

describe("seed files", () => {
  it("validate against the schemas and reference each other correctly", () => {
    const { seed } = loadSeedFiles();
    expect(() => checkReferences(seed)).not.toThrow();
  });

  it("have Roman and Devanagari aliases for every customer, site, driver and material", () => {
    const { seed } = loadSeedFiles();
    for (const item of [...seed.customers, ...seed.sites, ...seed.drivers, ...seed.materials]) {
      expect(item.aliases.some((a) => ROMAN.test(a)), `${item.id} Roman alias`).toBe(true);
      expect(item.aliases.some((a) => DEVANAGARI.test(a)), `${item.id} Devanagari alias`).toBe(true);
      expect(DEVANAGARI.test(item.nameHi), `${item.id} nameHi in Devanagari`).toBe(true);
    }
    for (const c of seed.customers) expect(DEVANAGARI.test(c.defaultRepNameHi ?? ""), `${c.id} defaultRepNameHi`).toBe(true);
    for (const s of seed.sites) if (s.repName) expect(DEVANAGARI.test(s.repNameHi ?? ""), `${s.id} repNameHi`).toBe(true);
  });

  it("contain the deliberate ambiguities from CLAUDE.md section 7", () => {
    const { seed } = loadSeedFiles();
    const sharma = seed.customers.find((c) => c.name === "Sharma Constructions")!;
    expect(seed.sites.filter((s) => s.customerId === sharma.id)).toHaveLength(2);
    const verma = seed.customers.find((c) => c.name === "Verma Builders")!;
    expect(seed.sites.filter((s) => s.customerId === verma.id)).toHaveLength(1);
    const patel = seed.customers.find((c) => c.name === "Patel Infra")!;
    expect(seed.sites.filter((s) => s.customerId === patel.id)).toHaveLength(4);
    expect(seed.drivers.filter((d) => d.name.startsWith("Ramesh "))).toHaveLength(2);
    expect(seed.trucks.filter((t) => t.last4 === "3333").map((t) => t.rto).sort()).toEqual(["MP09", "MP20"]);
    expect(seed.sites.some((s) => s.repName === null)).toBe(true);
    expect(seed.customers.some((c) => c.gstin && !c.gstin.startsWith("23"))).toBe(true);
    // IGST case: place of supply is the site's state, so a site outside MP (23) is needed.
    expect(seed.sites.filter((s) => s.stateCode !== "23").map((s) => s.id)).toEqual(["site_7"]);
  });

  it("use only obviously fake phone numbers", () => {
    const { business, seed } = loadSeedFiles();
    const phones = [
      business.phone,
      ...seed.customers.flatMap((c) => [c.mainPhone, c.defaultRepPhone]),
      ...seed.sites.flatMap((s) => (s.repPhone ? [s.repPhone] : [])),
      ...seed.drivers.map((d) => d.phone),
      ...seed.weighbridges.map((w) => w.operatorPhone),
    ];
    for (const p of phones) expect(p).toMatch(/^\+91 90000 000\d\d$/);
  });
});

describe("database", () => {
  it("creates tables and seeds an empty database", () => {
    db = openDatabase(":memory:");
    const counts = getTableCounts(db);
    expect(counts).toMatchObject({ customers: 3, sites: 7, drivers: 5, trucks: 5, materials: 12, weighbridges: 6, routes: 7, trips: 0 });
  });

  it("seeding is idempotent", () => {
    db = openDatabase(":memory:");
    const before = getTableCounts(db);
    expect(seedIfEmpty(db)).toBe(false);
    insertSeed(db, loadSeedFiles()); // forced second insert must not duplicate or throw
    expect(getTableCounts(db)).toEqual(before);
  });

  it("reads every master-data row back in the shape of its zod schema", () => {
    db = openDatabase(":memory:");
    const catalog = getCatalog(db);
    BusinessSchema.parse(catalog.business);
    z.array(CustomerSchema).parse(catalog.customers);
    z.array(SiteSchema).parse(catalog.sites);
    z.array(DriverSchema).parse(catalog.drivers);
    z.array(TruckSchema).parse(catalog.trucks);
    z.array(MaterialSchema).parse(catalog.materials);
    z.array(WeighbridgeSchema).parse(catalog.weighbridges);
    z.array(RouteSchema).parse(catalog.routes);
    expect(catalog.sites.find((s) => s.id === "site_2")?.repName).toBeNull();
  });

  it("reset wipes transactional rows and restores the seed", () => {
    db = openDatabase(":memory:");
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO trips (id, customer_id, site_id, material_id, quantity_tons, stage, created_at, updated_at)
       VALUES ('trip_t1', 'cust_1', 'site_1', 'mat_4', 30, 'ORDERED', ?, ?)`,
    ).run(now, now);
    db.prepare("DELETE FROM drivers WHERE id = 'drv_1'").run(); // drv_1 is no truck's default
    resetDatabase(db);
    expect(getTableCounts(db)).toMatchObject({ trips: 0, drivers: 5 });
  });

  it("round-trips a pending command through its JSON columns", () => {
    db = openDatabase(":memory:");
    const pending: PendingCommand = PendingCommandSchema.parse({
      id: "pc_1",
      transcript: "MP 20 3333 pe load karo, Ramesh chalayega",
      source: "OWNER",
      parsed: ParsedCommandSchema.parse({
        intent: "ASSIGN_TRUCK",
        fields: { truckId: "trk_1" },
        candidates: { driverId: ["drv_1", "drv_2"] },
        missing: [],
        confidence: 0.8,
        heard: "mp 20 3333 pe load karo ramesh chalayega",
      }),
      missingFields: [],
      clarification: {
        kind: "AMBIGUOUS",
        field: "driverId",
        questionHi: "रमेश यादव या रमेश पटेल?",
        questionEn: "Ramesh Yadav or Ramesh Patel?",
        options: [
          { id: "drv_1", label: "Ramesh Yadav", labelHi: "रमेश यादव" },
          { id: "drv_2", label: "Ramesh Patel", labelHi: "रमेश पटेल" },
        ],
      },
      status: "AWAITING_CLARIFICATION",
      createdAt: new Date().toISOString(),
      card: null,
    });
    const row = toPendingCommandRow(pending);
    db.prepare(insertSql("pending_commands", row)).run(row);
    const back = fromPendingCommandRow(db.prepare("SELECT * FROM pending_commands WHERE id = 'pc_1'").get() as Record<string, unknown>);
    expect(PendingCommandSchema.parse(back)).toEqual(pending);
  });

  it("rebuilds a database made with an older schema version", () => {
    // A Phase 0 style file: version 1, old pending_commands table.
    const dir = mkdtempSync(join(tmpdir(), "gkh-"));
    const file = join(dir, "app.db");
    const v1 = new Database(file);
    v1.exec("CREATE TABLE business (id INTEGER PRIMARY KEY); CREATE TABLE pending_commands (id TEXT PRIMARY KEY);");
    v1.pragma("user_version = 1");
    v1.close();
    db = openDatabase(file);
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    expect(getTableCounts(db)).toMatchObject({ customers: 3, sites: 7 });
    const cols = (db.prepare("PRAGMA table_info(pending_commands)").all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["card", "result", "source"]));
  });
});
