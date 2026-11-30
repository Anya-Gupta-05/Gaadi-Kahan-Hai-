/**
 * Everything printed on a bill — one loader shared by the PDF (`/api/bills/[id]/pdf`), the print
 * view (`/bills/[id]/print`) and the e-way bill panel, so all three always agree.
 *
 * Text is English/Roman only (section 12.3: pdfkit cannot shape Devanagari): any Hindi or other
 * Indian-script text that reached a name or address (a site added in Hindi) is spelled in Roman.
 */
import { getBusiness, listCustomers, listDrivers, listMaterials, listSites, listTrucks, type Db } from "../db";
import { notFound } from "../errors";
import { toCommonScript } from "../parser/scripts";
import { toRoman } from "../parser/translit";
import { getBill, getTrip } from "../trips/repo";
import type { Bill, Business } from "../types";
import { ewayBillFields, ewayBillRequired, type EwayBillFields } from "./eway";
import { amountInWords } from "./words";

export type BillDocument = {
  bill: Bill;
  business: Business;
  /** "GKH/2026-27/0001", or "DRAFT" before approval. */
  invoiceLabel: string;
  isDraft: boolean;
  /** dd/mm/yyyy in Asia/Kolkata (approval date; the draft date before that). */
  date: string;
  customer: { name: string; gstin: string | null; phone: string };
  site: { name: string; address: string; pin: string; stateCode: string };
  vehicle: string;
  driver: string;
  material: { name: string; hsn: string; gstRate: number };
  interState: boolean;
  amountInWords: string;
  /** Present when the total is over ₹50,000 and the bill is approved. */
  eway: EwayBillFields | null;
};

/** Roman-only text for the PDF. */
export function romanOnly(text: string): string {
  const common = toCommonScript(text).text;
  const roman = /[\u0900-\u097F]/.test(common) ? toRoman(common) : common;
  // Anything still outside Latin (and the rupee sign) is dropped rather than printed as boxes.
  return roman.replace(/[^\u0020-\u024F\u2000-\u206F\u20B9]/g, "").replace(/\s{2,}/g, " ").trim();
}

const IST = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" });
export const ddmmyyyy = (iso: string) => IST.format(new Date(iso));

export function loadBillDocument(db: Db, billId: string): BillDocument {
  const bill = getBill(db, billId);
  if (!bill) throw notFound("Bill", billId, { hi: "बिल नहीं मिला", hinglish: "Bill nahi mila" });
  const trip = getTrip(db, bill.tripId);
  if (!trip) throw notFound("Trip", bill.tripId);
  const business = getBusiness(db);
  const customer = listCustomers(db).find((c) => c.id === trip.customerId);
  const site = listSites(db).find((s) => s.id === trip.siteId);
  const material = listMaterials(db).find((m) => m.id === trip.materialId);
  const truck = trip.truckId ? listTrucks(db).find((t) => t.id === trip.truckId) : undefined;
  const driver = trip.driverId ? listDrivers(db).find((d) => d.id === trip.driverId) : undefined;
  if (!customer || !site || !material) throw notFound("Bill details", billId);

  const isDraft = bill.status !== "APPROVED" || !bill.invoiceNumber;
  const date = ddmmyyyy(bill.approvedAt ?? bill.createdAt);
  const vehicle = truck?.display ?? "—";
  return {
    bill,
    business: { ...business, name: romanOnly(business.name), address: romanOnly(business.address) },
    invoiceLabel: isDraft ? "DRAFT" : bill.invoiceNumber!,
    isDraft,
    date,
    customer: { name: romanOnly(customer.name), gstin: customer.gstin, phone: customer.mainPhone },
    site: { name: romanOnly(site.name), address: romanOnly(site.address), pin: site.pin, stateCode: site.stateCode },
    vehicle,
    driver: driver ? romanOnly(driver.name) : "—",
    material: { name: romanOnly(material.name), hsn: material.hsn, gstRate: material.gstRate },
    interState: site.stateCode !== business.stateCode,
    amountInWords: amountInWords(bill.total),
    eway:
      !isDraft && ewayBillRequired(bill.total)
        ? ewayBillFields({
            supplierGstin: business.gstin,
            recipientGstin: customer.gstin,
            deliveryPin: site.pin,
            invoiceNumber: bill.invoiceNumber!,
            invoiceDate: date,
            value: bill.total,
            hsn: material.hsn,
            vehicleNumber: vehicle,
          })
        : null,
  };
}
