/**
 * Customer and site management (GET/POST /api/customers, /api/sites).
 * New entries get Roman + Devanagari aliases (their names are always included), so the parser can
 * recognise them immediately.
 */
import type Database from "better-sqlite3";
import { listCustomers, listSites } from "../db/catalog";
import { fromWeighbridgeRow, insertSql, toCustomerRow, toSiteRow } from "../db/rows";
import { AppError, notFound } from "../errors";
import type { Customer, NewCustomerBody, NewSiteBody, Site } from "../types";

type Db = Database.Database;

/** Next numeric id for a prefix: cust_3 → cust_4. */
function nextId(db: Db, table: string, prefix: string): string {
  const ids = (db.prepare(`SELECT id FROM ${table}`).all() as { id: string }[]).map((r) => Number(r.id.slice(prefix.length + 1)));
  return `${prefix}_${Math.max(0, ...ids.filter(Number.isFinite)) + 1}`;
}

/** Names first, then extra aliases; trimmed, no duplicates (case-insensitive). */
function aliasList(...groups: (string | null | undefined)[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of groups.flat()) {
    const v = (a ?? "").trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

export function addCustomer(db: Db, body: NewCustomerBody): Customer {
  return db.transaction((): Customer => {
    if (listCustomers(db).some((c) => c.name.toLowerCase() === body.name.trim().toLowerCase())) {
      throw new AppError("VALIDATION_ERROR", `Customer "${body.name}" already exists`, { hi: "यह ग्राहक पहले से है", hinglish: "Yeh party pehle se hai" });
    }
    const name = body.name.trim();
    const nameHi = body.nameHi?.trim() || name;
    const customer: Customer = {
      id: nextId(db, "customers", "cust"),
      name,
      nameHi,
      aliases: aliasList([name, nameHi], body.aliases),
      gstin: body.gstin,
      mainPhone: body.mainPhone,
      defaultRepName: body.defaultRepName.trim(),
      defaultRepNameHi: body.defaultRepNameHi?.trim() || null,
      defaultRepPhone: body.defaultRepPhone,
    };
    const row = toCustomerRow(customer);
    db.prepare(insertSql("customers", row)).run(row);
    return customer;
  })();
}

export function addSite(db: Db, body: NewSiteBody): Site {
  return db.transaction((): Site => {
    if (!listCustomers(db).some((c) => c.id === body.customerId)) throw notFound("Customer", body.customerId, { hi: "ग्राहक नहीं मिला", hinglish: "Party nahi mili" });
    if ((body.repName === null) !== (body.repPhone === null)) {
      throw new AppError("VALIDATION_ERROR", "Give both the rep's name and phone, or neither", { hi: "रिसीवर का नाम और नंबर दोनों दीजिए", hinglish: "Receiver ka naam aur number dono dijiye" });
    }
    if (body.weighbridgeId && !db.prepare("SELECT 1 FROM weighbridges WHERE id = ?").get(body.weighbridgeId)) throw notFound("Weighbridge", body.weighbridgeId);
    if (body.routeId && !db.prepare("SELECT 1 FROM routes WHERE id = ?").get(body.routeId)) throw notFound("Route", body.routeId);
    const name = body.name.trim();
    if (listSites(db, body.customerId).some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      throw new AppError("VALIDATION_ERROR", `Site "${name}" already exists for this customer`, { hi: "यह साइट पहले से है", hinglish: "Yeh site pehle se hai" });
    }
    const nameHi = body.nameHi?.trim() || name;
    const site: Site = {
      id: nextId(db, "sites", "site"),
      customerId: body.customerId,
      name,
      nameHi,
      aliases: aliasList([name, nameHi], body.aliases),
      address: body.address.trim(),
      pin: body.pin,
      stateCode: body.stateCode,
      repName: body.repName?.trim() || null,
      repNameHi: body.repName ? body.repNameHi?.trim() || null : null,
      repPhone: body.repPhone,
      weighbridgeId: body.weighbridgeId,
      routeId: body.routeId,
    };
    const row = toSiteRow(site);
    db.prepare(insertSql("sites", row)).run(row);
    if (site.weighbridgeId) {
      const wb = fromWeighbridgeRow(db.prepare("SELECT * FROM weighbridges WHERE id = ?").get(site.weighbridgeId) as Record<string, unknown>);
      db.prepare("UPDATE weighbridges SET near_site_ids = ? WHERE id = ?").run(JSON.stringify([...wb.nearSiteIds, site.id]), wb.id);
    }
    return site;
  })();
}
