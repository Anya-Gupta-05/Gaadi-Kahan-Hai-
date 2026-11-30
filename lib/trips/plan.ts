/**
 * Which messages a step sends, to whom, with which template. Used twice with the same code:
 * to preview them on the confirmation card, and to send them on confirm — so what the owner
 * sees is what goes out. Each message has a stable `key`; the card's checkboxes and
 * ConfirmBody.skipMessages refer to these keys.
 */
import * as T from "../channels/templates";
import type { PlannedMessage } from "../types";
import type { Lookup, Recipient } from "./lookup";

export type Planned = { key: string; to: Recipient; msg: T.Rendered };

export const KEYS = {
  orderReceiver: "order.receiver",
  loadingDriver: "loading.driver",
  dispatchDriver: "dispatch.driver",
  dispatchReceiver: "dispatch.receiver",
  billCustomer: "bill.customer",
} as const;

type OrderParts = { customerId: string; siteId: string; materialId: string; quantityTons: number };

function orderInfo(look: Lookup, p: OrderParts) {
  const customer = look.customer(p.customerId);
  const site = look.site(p.siteId);
  const material = look.material(p.materialId);
  return {
    customer,
    site,
    material,
    info: { materialHi: material.nameHi, quantityTons: p.quantityTons, customerHi: customer.nameHi, siteHi: site.nameHi },
    en: { customer: customer.name, site: site.name, material: material.name },
  };
}

/** ORDERED: order confirmation to the site's receiver rep. */
export function planOrder(look: Lookup, p: OrderParts & { expectedAt: string | null }, now: string): Planned[] {
  const { site, info, en } = orderInfo(look, p);
  const rep = look.receiverRep(site);
  return [{ key: KEYS.orderReceiver, to: rep, msg: T.orderConfirmationToRep({ ...info, en: { ...en, rep: rep.name }, repName: rep.nameHi, expectedAt: p.expectedAt, now }) }];
}

/** LOADING: voice note to the driver. */
export function planLoading(look: Lookup, p: OrderParts & { truckId: string; driverId: string }): Planned[] {
  const { info, en } = orderInfo(look, p);
  const driver = look.driver(p.driverId);
  const truck = look.truck(p.truckId);
  return [{ key: KEYS.loadingDriver, to: look.driverContact(driver), msg: T.loadingToDriver({ ...info, en: { ...en, driver: driver.name }, driverHi: driver.nameHi, truck: truck.display }) }];
}

/** IN_TRANSIT: voice note to the driver (where, whom) + text to the receiver rep (truck, driver, ETA). */
export function planDispatch(
  look: Lookup,
  p: { customerId: string; siteId: string; truckId: string | null; driverId: string | null; eta: string | null },
  now: string,
): Planned[] {
  const customer = look.customer(p.customerId);
  const site = look.site(p.siteId);
  const driver = look.driver(p.driverId);
  const truck = look.truck(p.truckId);
  const rep = look.receiverRep(site);
  const en = { driver: driver.name, customer: customer.name, site: site.name, rep: rep.name };
  return [
    {
      key: KEYS.dispatchDriver,
      to: look.driverContact(driver),
      msg: T.dispatchToDriver({ driverHi: driver.nameHi, customerHi: customer.nameHi, siteHi: site.nameHi, address: `${site.address} ${site.pin}`, repName: rep.nameHi, repPhone: rep.phone ?? "", en }),
    },
    {
      key: KEYS.dispatchReceiver,
      to: rep,
      msg: T.dispatchToRep({ repName: rep.nameHi, truck: truck.display, driverHi: driver.nameHi, driverPhone: driver.phone, eta: p.eta, now, en }),
    },
  ];
}

/** BILLED: the bill goes to the customer main number ONLY. */
export function planBill(look: Lookup, p: { billId: string; customerId: string; invoiceNumber: string | null; total: number }): Planned[] {
  const customer = look.customer(p.customerId);
  return [
    {
      key: KEYS.billCustomer,
      to: look.customerMain(customer),
      msg: T.billToCustomer({ invoiceNumber: p.invoiceNumber, total: p.total, documentUrl: `/api/bills/${p.billId}/pdf` }),
    },
  ];
}

export function toPlannedMessage(p: Planned, selected = true): PlannedMessage {
  return {
    key: p.key,
    contactRole: p.to.contactRole,
    contactId: p.to.contactId,
    contactName: p.to.name,
    contactPhone: p.to.phone,
    text: p.msg.text,
    textLang: p.msg.textLang,
    kind: p.msg.kind,
    documentUrl: p.msg.documentUrl ?? null,
    selected,
  };
}
