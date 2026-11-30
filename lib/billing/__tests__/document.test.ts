/** Section 12: amount in words, e-way bill fields, the bill document, the PDF and its route. */
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase, type Db } from "../../db";
import { approveBill, assignTruck, createDraftBill, createOrder } from "../../trips/actions";
import { makeTx, type Tx } from "../../trips/tx";
import { loadBillDocument, romanOnly } from "../document";
import { ewayBillFields, ewayBillRequired } from "../eway";
import { renderBillPdf } from "../pdf";
import { amountInWords, numberInWords } from "../words";

let db: Db;
afterEach(() => db?.close());
const NOW = "2026-11-30T06:00:00.000Z";
const step = <R>(fn: (tx: Tx) => R): R => db.transaction(() => fn(makeTx(db, NOW)))();

/** Order → load → draft bill (→ approve) with the real operations. */
function bill(siteId: string, customerId: string, tons: number, rate: number, approve = true) {
  const trip = step((tx) => createOrder(tx, { customerId, siteId, materialId: "mat_4", quantityTons: tons, expectedAt: null }));
  step((tx) => assignTruck(tx, trip.id, "trk_1", "drv_1"));
  const draft = step((tx) => createDraftBill(tx, trip.id, tons, rate));
  return approve ? step((tx) => approveBill(tx, draft.id, "ACCOUNTANT")).bill : draft;
}
const billId = (b: { id: string }) => b.id;

describe("amount in words (Indian system)", () => {
  it.each([
    [1922, "One Thousand Nine Hundred Twenty Two Rupees Only"],
    [125000, "One Lakh Twenty Five Thousand Rupees Only"],
    [53550, "Fifty Three Thousand Five Hundred Fifty Rupees Only"],
    [1, "One Rupee Only"],
    [100, "One Hundred Rupees Only"],
    [10_00_000, "Ten Lakh Rupees Only"],
    [2_34_56_789, "Two Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine Rupees Only"],
    [1921.5, "One Thousand Nine Hundred Twenty One Rupees and Fifty Paise Only"],
  ])("%d → %s", (n, words) => expect(amountInWords(n)).toBe(words));
  it("zero and teens", () => {
    expect(numberInWords(0)).toBe("Zero");
    expect(numberInWords(19)).toBe("Nineteen");
    expect(numberInWords(110)).toBe("One Hundred Ten");
  });
});

describe("e-way bill", () => {
  it("required only above ₹50,000", () => {
    expect([ewayBillRequired(50000), ewayBillRequired(50001), ewayBillRequired(1922)]).toEqual([false, true, false]);
  });
  it("Part A and Part B fields", () => {
    const f = ewayBillFields({ supplierGstin: "23AAAAA0000A1Z5", recipientGstin: null, deliveryPin: "462042", invoiceNumber: "GKH/2026-27/0001", invoiceDate: "30/11/2026", value: 53550, hsn: "2517", vehicleNumber: "MP 20 GA 3333" });
    expect(Object.fromEntries(f.partA.map((x) => [x.key, x.value]))).toEqual({
      supplierGstin: "23AAAAA0000A1Z5",
      recipientGstin: "URP",
      deliveryPin: "462042",
      documentType: "Tax Invoice",
      documentNumber: "GKH/2026-27/0001",
      documentDate: "30/11/2026",
      value: "53550.00",
      hsn: "2517",
      reason: "Supply",
    });
    expect(f.partB).toEqual([{ key: "vehicleNumber", label: "Vehicle number", value: "MP20GA3333" }]);
  });
});

describe("bill document and PDF", () => {
  it("30 t × ₹61 at Kolar Road: CGST+SGST, total ₹1,922, words, no e-way", async () => {
    db = openDatabase(":memory:");
    const d = loadBillDocument(db, billId(bill("site_1", "cust_1", 30, 61)));
    expect(d).toMatchObject({ isDraft: false, invoiceLabel: "GKH/2026-27/0001", date: "30/11/2026", interState: false, vehicle: "MP 20 GA 3333", eway: null });
    expect(d.bill).toMatchObject({ taxableValue: 1830, cgst: 45.75, sgst: 45.75, igst: 0, roundOff: 0.5, total: 1922 });
    expect(d.amountInWords).toBe("One Thousand Nine Hundred Twenty Two Rupees Only");
    const pdf = await renderBillPdf(d);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5000);
    // Noto Sans is embedded (so ₹ prints), not Helvetica.
    expect(pdf.toString("latin1")).toContain("NotoSans");
  });

  it("Nagpur site (state 27): IGST 5%", () => {
    db = openDatabase(":memory:");
    const d = loadBillDocument(db, billId(bill("site_7", "cust_3", 30, 61)));
    expect(d.interState).toBe(true);
    expect(d.bill).toMatchObject({ cgst: 0, sgst: 0, igst: 91.5, total: 1922 });
  });

  it("30 t × ₹1,700: total ₹53,550 → e-way bill fields", () => {
    db = openDatabase(":memory:");
    const d = loadBillDocument(db, billId(bill("site_1", "cust_1", 30, 1700)));
    expect(d.bill.total).toBe(53550);
    expect(d.eway?.partA.find((f) => f.key === "value")?.value).toBe("53550.00");
    expect(d.eway?.partB[0].value).toBe("MP20GA3333");
  });

  it("a draft prints as DRAFT with no e-way fields", () => {
    db = openDatabase(":memory:");
    const d = loadBillDocument(db, billId(bill("site_1", "cust_1", 30, 1700, false)));
    expect(d).toMatchObject({ isDraft: true, invoiceLabel: "DRAFT", eway: null });
  });

  it("unknown bill → NOT_FOUND", () => {
    db = openDatabase(":memory:");
    expect(() => loadBillDocument(db, "bill_nope")).toThrow(/not found/);
  });

  it("PDF text is Roman only", () => {
    expect(romanOnly("मंडीदीप रोड")).toBe("Mandideep Road");
    expect(romanOnly("Plot 12, ગુપ્તા")).toBe("Plot 12, Gupta");
  });
});
