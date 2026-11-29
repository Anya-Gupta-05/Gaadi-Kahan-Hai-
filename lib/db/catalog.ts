/**
 * Read helpers for master data. Each takes the connection explicitly so tests can pass an
 * in-memory database; app code passes getDb(). Lists keep seed (insertion) order, so
 * clarification options appear in data/seed.json order ("रमेश यादव या रमेश पटेल?").
 */
import type Database from "better-sqlite3";
import type {
  Business,
  Catalog,
  Customer,
  CustomerWithSites,
  Driver,
  Material,
  Route,
  Site,
  Truck,
  Weighbridge,
} from "../types";
import {
  fromBusinessRow,
  fromCustomerRow,
  fromDriverRow,
  fromMaterialRow,
  fromRouteRow,
  fromSiteRow,
  fromTruckRow,
  fromWeighbridgeRow,
} from "./rows";

type Db = Database.Database;
type Row = Record<string, unknown>;

const all = (db: Db, sql: string, ...params: unknown[]) => db.prepare(sql).all(...params) as Row[];

export function getBusiness(db: Db): Business {
  const row = db.prepare("SELECT * FROM business WHERE id = 1").get() as Row | undefined;
  if (!row) throw new Error("business row missing — database not seeded");
  return fromBusinessRow(row);
}

export const listCustomers = (db: Db): Customer[] =>
  all(db, "SELECT * FROM customers ORDER BY rowid").map(fromCustomerRow);

export const listSites = (db: Db, customerId?: string): Site[] =>
  (customerId
    ? all(db, "SELECT * FROM sites WHERE customer_id = ? ORDER BY rowid", customerId)
    : all(db, "SELECT * FROM sites ORDER BY rowid")
  ).map(fromSiteRow);

export const listDrivers = (db: Db): Driver[] => all(db, "SELECT * FROM drivers ORDER BY rowid").map(fromDriverRow);

export const listTrucks = (db: Db): Truck[] => all(db, "SELECT * FROM trucks ORDER BY rowid").map(fromTruckRow);

export const listMaterials = (db: Db): Material[] =>
  all(db, "SELECT * FROM materials ORDER BY size_mm IS NULL, size_mm").map(fromMaterialRow);

export const listWeighbridges = (db: Db): Weighbridge[] =>
  all(db, "SELECT * FROM weighbridges ORDER BY id").map(fromWeighbridgeRow);

export const listRoutes = (db: Db): Route[] => all(db, "SELECT * FROM routes ORDER BY id").map(fromRouteRow);

export function listCustomersWithSites(db: Db): CustomerWithSites[] {
  const sites = listSites(db);
  return listCustomers(db).map((c) => ({ ...c, sites: sites.filter((s) => s.customerId === c.id) }));
}

/** All master data in one object (what the parser needs). */
export function getCatalog(db: Db): Catalog {
  return {
    business: getBusiness(db),
    customers: listCustomers(db),
    sites: listSites(db),
    drivers: listDrivers(db),
    trucks: listTrucks(db),
    materials: listMaterials(db),
    weighbridges: listWeighbridges(db),
    routes: listRoutes(db),
  };
}

/** Row counts per table, for the placeholder console and health checks. */
export function getTableCounts(db: Db): Record<string, number> {
  const tables = ["customers", "sites", "drivers", "trucks", "materials", "weighbridges", "routes", "trips", "bills", "messages"];
  return Object.fromEntries(
    tables.map((t) => [t, (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n]),
  );
}
