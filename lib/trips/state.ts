/**
 * GET /api/state?since= — everything the screens poll every 2–3 seconds.
 * Pass `serverTime` back as `since`: messages and events strictly newer than it are returned.
 */
import type Database from "better-sqlite3";
import { getCapabilities } from "../config";
import { getCatalog, nowIso } from "../db";
import { CHAT_ROLES, type Bill, type ChatRole, type Contact, type StateResponse, type Trip, type TripView } from "../types";
import { toDevanagari } from "../parser/translit";
import { makeLookup, type Lookup } from "./lookup";
import { eventsSince, listBills, listOpenPending, listTrips, messagesSince, ownerAlerts } from "./repo";
import { allCheckpoints, autoRunTripIds, type Checkpoint } from "./tracking";

type Db = Database.Database;

export function toTripView(t: Trip, look: Lookup, bills: Bill[], checkpoints: Checkpoint[] = [], autoRun = false): TripView {
  const customer = look.customer(t.customerId);
  const site = look.site(t.siteId);
  const truck = look.findTruck(t.truckId);
  const driver = look.findDriver(t.driverId);
  const rep = look.receiverRep(site);
  const tripBills = bills.filter((b) => b.tripId === t.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const latest = tripBills[tripBills.length - 1] ?? null;
  return {
    ...t,
    customerName: customer.name,
    customerNameHi: customer.nameHi,
    siteName: site.name,
    siteNameHi: site.nameHi,
    materialName: look.material(t.materialId).name,
    materialNameHi: look.material(t.materialId).nameHi,
    truckDisplay: truck?.display ?? null,
    driverName: driver?.name ?? null,
    driverNameHi: driver?.nameHi ?? null,
    driverPhone: driver?.phone ?? null,
    repName: rep.name,
    repNameHi: rep.nameHi,
    lastLocationHi: placeHi(look, t.lastLocation),
    repPhone: rep.phone ?? "",
    billId: latest?.id ?? null,
    billStatus: latest?.status ?? null,
    tolls: checkpoints.filter((c) => c.tripId === t.id).map((c) => ({ name: c.name, nameHi: c.nameHi, expectedAt: c.expectedAt, crossedAt: c.crossedAt })),
    autoRun,
    weighbridgeId: site.weighbridgeId,
    weighbridgeName: look.findWeighbridge(site.weighbridgeId)?.name ?? null,
  };
}

/** Devanagari for a last location: a toll point's Hindi name, "प्लांट", or the name transliterated. */
function placeHi(look: Lookup, place: string | null): string | null {
  if (!place) return null;
  if (place === "Plant") return "प्लांट";
  for (const r of look.catalog.routes) for (const p of r.tollPoints) if (p.name === place) return p.nameHi;
  return toDevanagari(place);
}

/** One chat per driver, per site (receiver rep), per weighbridge and per customer main number. */
export function listContacts(look: Lookup): Contact[] {
  const c = look.catalog;
  return [
    ...c.drivers.map((d): Contact => ({ role: "DRIVER", id: d.id, name: d.name, phone: d.phone, subtitle: "Driver · ड्राइवर" })),
    ...c.sites.map((s): Contact => {
      const rep = look.receiverRep(s);
      const customer = look.customer(s.customerId);
      return { role: "RECEIVER_REP", id: s.id, name: rep.name, phone: rep.phone ?? "", subtitle: `${customer.name} — ${s.name}` };
    }),
    ...c.weighbridges.map((w): Contact => ({ role: "WEIGHBRIDGE", id: w.id, name: w.operatorName, phone: w.operatorPhone, subtitle: w.name })),
    ...c.customers.map((cu): Contact => ({ role: "CUSTOMER_MAIN", id: cu.id, name: cu.name, phone: cu.mainPhone, subtitle: "Main number · मुख्य नंबर" })),
  ];
}

export function getState(db: Db, since?: string, now: string = nowIso()): StateResponse {
  const look = makeLookup(getCatalog(db));
  const bills = listBills(db);
  const contacts = listContacts(look);
  const contactsByRole = Object.fromEntries(CHAT_ROLES.map((r) => [r, contacts.filter((c) => c.role === r)])) as Record<ChatRole, Contact[]>;
  const pendingBySource = listOpenPending(db);
  const checkpoints = allCheckpoints(db);
  const autoRuns = autoRunTripIds(db);
  return {
    now,
    serverTime: now,
    trips: listTrips(db).map((t) => toTripView(t, look, bills, checkpoints, autoRuns.has(t.id))),
    bills,
    alerts: ownerAlerts(db),
    messages: messagesSince(db, since),
    events: eventsSince(db, since),
    pending: pendingBySource.filter((p) => p.source === "OWNER").at(-1) ?? null,
    pendingBySource,
    contacts,
    contactsByRole,
    capabilities: getCapabilities(),
  };
}
