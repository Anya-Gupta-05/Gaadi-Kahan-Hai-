/**
 * Steel bars (sariya, HSN 7214) and cement (HSN 2523) next to gitti (HSN 2517): the pitch-deck
 * sentences, size disambiguation, cement bags, and GST 18% on their bills.
 */
import { afterEach, describe, expect, it } from "vitest";
import { loadBillDocument } from "../../billing/document";
import { renderBillPdf } from "../../billing/pdf";
import { getCatalog, type Db } from "../../db";
import { approveBill, assignTruck, createDraftBill, createOrder } from "../../trips/actions";
import { confirmPending, handleCommand } from "../../trips/commands";
import { clock, freshDb } from "../../trips/__tests__/helpers";
import { makeTx, type Tx } from "../../trips/tx";
import type { CommandResult } from "../../types";
import { parseCommandSync } from "../rules";

let db: Db;
afterEach(() => db?.close());
const NOW = "2026-11-30T06:30:00.000Z";
const parse = (text: string) => parseCommandSync(text, { source: "OWNER", pending: null, now: NOW, catalog: getCatalog(db), activeTrips: [] });
const name = (id: string | undefined) => getCatalog(db).materials.find((m) => m.id === id)?.name;
function card(r: CommandResult) {
  if (r.kind !== "CONFIRMATION") throw new Error(`expected CONFIRMATION, got ${JSON.stringify(r).slice(0, 200)}`);
  return r.card;
}

describe("steel bars and cement", () => {
  it.each([
    ["Sharma ji ka order, Kolar wali site, 12 mm sariya 10 ton, kal subah tak", "12 mm sariya", 10],
    ["Sharma ji ka order, Kolar wali site, baarah mm sariya das ton", "12 mm sariya", 10],
    ["शर्मा जी का ऑर्डर, कोलार साइट, बारह एमएम सरिया दस टन", "12 mm sariya", 10],
    ["Verma builders ka order 16 TMT 8 ton", "16 mm sariya", 8],
    ["Verma builders ka order sariya 12 mm 5 ton", "12 mm sariya", 5],
    ["Verma builders ka order 10 mm sariya 6 ton", "10 mm sariya", 6],
    ["Verma builders ka order 12 mm 6 ton", "12 mm sariya", 6], // only steel comes in 12 mm
    ["Verma builders ka order cement 200 bori", "Cement (OPC 53)", 10], // 50 kg bags
    ["वर्मा बिल्डर्स को सीमेंट 15 टन चाहिए", "Cement (OPC 53)", 15],
    ["Verma builders ka order, 12 mm sariya 10 ton, kal subah tak", "12 mm sariya", 10], // Console example chip
    ["Patel Infra Dewas site, cement 200 bori", "Cement (OPC 53)", 10], // Console example chip
  ])("%s → %s, %d t", (text, material, tons) => {
    db = freshDb();
    const p = parse(text);
    expect(p.intent).toBe("CREATE_ORDER");
    expect(name(p.fields.materialId)).toBe(material);
    expect(p.fields.quantityTons).toBe(tons);
  });

  it("gitti stays gitti: '10 mm', '20 mm', '70 mm gitti' are unchanged", () => {
    db = freshDb();
    expect(name(parse("Sharma ji ka order, Hoshangabad road wali site, 10 mm 12 ton").fields.materialId)).toBe("10 mm gitti");
    expect(name(parse("Verma builders ka order 20 mm saade 18 ton").fields.materialId)).toBe("20 mm gitti");
    expect(name(parse("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton").fields.materialId)).toBe("70 mm gitti");
  });

  it("'sariya' with no size asks which size", () => {
    db = freshDb();
    const r = handleCommand(db, { text: "Verma builders ka order sariya 10 ton", source: "OWNER" }, NOW);
    if (r.kind !== "CLARIFICATION") throw new Error(r.kind);
    expect(r.clarification.field).toBe("materialId");
    expect(r.clarification.questionEn).toContain("12 mm sariya");
    expect(r.clarification.questionEn).not.toContain("gitti");
  });

  it("deck bill: '12 mm sariya, 10 ton, 52 hazaar rupaye' → GST 18%, e-way bill, PDF footer", async () => {
    db = freshDb();
    const now = clock(NOW);
    const say = (text: string) => card(handleCommand(db, { text, source: "OWNER" }, now()));
    confirmPending(db, say("Sharma ji ka order, Kolar wali site, 12 mm sariya 10 ton, kal subah tak").pendingId, {}, now());
    confirmPending(db, say("MP 20 3333 pe load karo, Ramesh Yadav chalayega").pendingId, {}, now());
    const c = say("MP 20 3333, 12 mm sariya, 10 ton, 52 hazaar rupaye");
    expect(c.fields.map((f) => [f.label, f.value])).toEqual(
      expect.arrayContaining([
        ["Rate", "₹52,000.00 / ton"],
        ["Taxable value", "₹5,20,000.00"],
        ["CGST 9%", "₹46,800.00"],
        ["SGST 9%", "₹46,800.00"],
        ["Total", "₹6,13,600"],
      ]),
    );
    expect(c.warnings.some((w) => w.includes("E-way bill"))).toBe(true);
    const bill = confirmPending(db, c.pendingId, {}, now()).bills[0];
    const tx: Tx = makeTx(db, now());
    db.transaction(() => approveBill(tx, bill.id, "ACCOUNTANT"))();
    const doc = loadBillDocument(db, bill.id);
    expect(doc.material).toMatchObject({ name: "12 mm sariya", hsn: "7214", gstRate: 18 });
    expect(doc.eway?.partA.find((f) => f.key === "hsn")?.value).toBe("7214");
    expect((await renderBillPdf(doc)).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("cement bill: GST 18%, IGST to Nagpur", () => {
    db = freshDb();
    const step = <R>(fn: (tx: Tx) => R): R => db.transaction(() => fn(makeTx(db, NOW)))();
    const trip = step((tx) => createOrder(tx, { customerId: "cust_3", siteId: "site_7", materialId: "mat_12", quantityTons: 10, expectedAt: null }));
    step((tx) => assignTruck(tx, trip.id, "trk_1", "drv_1"));
    const b = step((tx) => createDraftBill(tx, trip.id, 10, 7000));
    expect(b).toMatchObject({ taxableValue: 70000, igst: 12600, cgst: 0, total: 82600 });
  });
});
