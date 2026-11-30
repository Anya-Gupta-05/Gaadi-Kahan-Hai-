/**
 * Fast lookups over the master data (Catalog) plus the recipient rules of section 11:
 * the receiver rep is the site's rep, falling back to the customer's default rep.
 */
import { notFound } from "../errors";
import {
  OWNER_CONTACT_ID,
  type Catalog,
  type ContactRole,
  type Customer,
  type Driver,
  type Material,
  type Route,
  type Site,
  type Trip,
  type Truck,
  type Weighbridge,
} from "../types";

/** `nameHi` is the Devanagari name for Hindi messages (falls back to the Roman name). */
export type Recipient = { contactRole: ContactRole; contactId: string; name: string; nameHi: string; phone: string | null };

export type Lookup = ReturnType<typeof makeLookup>;

export function makeLookup(catalog: Catalog) {
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const customers = byId(catalog.customers);
  const sites = byId(catalog.sites);
  const drivers = byId(catalog.drivers);
  const trucks = byId(catalog.trucks);
  const materials = byId(catalog.materials);
  const weighbridges = byId(catalog.weighbridges);
  const routes = byId(catalog.routes);

  const need = <T>(map: Map<string, T>, what: string, id: string | null | undefined): T => {
    const v = id ? map.get(id) : undefined;
    if (!v) throw notFound(what, id ?? "(none)");
    return v;
  };

  return {
    catalog,
    customer: (id: string | null | undefined): Customer => need(customers, "Customer", id),
    site: (id: string | null | undefined): Site => need(sites, "Site", id),
    driver: (id: string | null | undefined): Driver => need(drivers, "Driver", id),
    truck: (id: string | null | undefined): Truck => need(trucks, "Truck", id),
    material: (id: string | null | undefined): Material => need(materials, "Material", id),
    weighbridge: (id: string | null | undefined): Weighbridge => need(weighbridges, "Weighbridge", id),
    route: (id: string | null | undefined): Route | null => (id ? (routes.get(id) ?? null) : null),
    findDriver: (id: string | null | undefined): Driver | null => (id ? (drivers.get(id) ?? null) : null),
    findTruck: (id: string | null | undefined): Truck | null => (id ? (trucks.get(id) ?? null) : null),
    findSite: (id: string | null | undefined): Site | null => (id ? (sites.get(id) ?? null) : null),
    findCustomer: (id: string | null | undefined): Customer | null => (id ? (customers.get(id) ?? null) : null),
    findWeighbridge: (id: string | null | undefined): Weighbridge | null => (id ? (weighbridges.get(id) ?? null) : null),

    /** Receiver rep of a site (chat id = site id); falls back to the customer's default rep. */
    receiverRep(site: Site): Recipient {
      const customer = need(customers, "Customer", site.customerId);
      const own = site.repName !== null;
      return {
        contactRole: "RECEIVER_REP",
        contactId: site.id,
        name: own ? site.repName! : customer.defaultRepName,
        nameHi: own ? (site.repNameHi ?? site.repName!) : (customer.defaultRepNameHi ?? customer.defaultRepName),
        phone: site.repPhone ?? customer.defaultRepPhone,
      };
    },
    /** Customer main number: receives ONLY the approved bill. */
    customerMain(customer: Customer): Recipient {
      return { contactRole: "CUSTOMER_MAIN", contactId: customer.id, name: customer.name, nameHi: customer.nameHi, phone: customer.mainPhone };
    },
    driverContact(driver: Driver): Recipient {
      return { contactRole: "DRIVER", contactId: driver.id, name: driver.name, nameHi: driver.nameHi, phone: driver.phone };
    },
    weighbridgeContact(wb: Weighbridge): Recipient {
      return { contactRole: "WEIGHBRIDGE", contactId: wb.id, name: wb.operatorName, nameHi: wb.operatorNameHi, phone: wb.operatorPhone };
    },
    owner(): Recipient {
      return { contactRole: "OWNER", contactId: OWNER_CONTACT_ID, name: "Owner", nameHi: "सेठ जी", phone: null };
    },
    /** "Sharma Constructions — Kolar Road" / "शर्मा जी — कोलार रोड". */
    tripLabel(t: Pick<Trip, "customerId" | "siteId">): { en: string; hi: string } {
      const c = customers.get(t.customerId);
      const s = sites.get(t.siteId);
      return { en: `${c?.name ?? t.customerId} — ${s?.name ?? t.siteId}`, hi: `${c?.nameHi ?? t.customerId} — ${s?.nameHi ?? t.siteId}` };
    },
  };
}
