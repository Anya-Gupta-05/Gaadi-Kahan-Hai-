import { describe, expect, it } from "vitest";
import { computeBill, financialYear, formatInvoiceNumber, formatRupees, needsEwayBill } from "../calc";

const MP = "23";

describe("computeBill", () => {
  it("section 12.1 example: 30 t × ₹61 intra-state", () => {
    expect(computeBill({ quantityTons: 30, ratePerTon: 61, gstRate: 5, businessStateCode: MP, placeOfSupplyStateCode: MP })).toEqual({
      taxableValue: 1830,
      cgst: 45.75,
      sgst: 45.75,
      igst: 0,
      roundOff: 0.5,
      total: 1922,
      interState: false,
    });
  });

  it("IGST when the site is in another state (Nagpur, 27)", () => {
    const b = computeBill({ quantityTons: 20, ratePerTon: 650, gstRate: 5, businessStateCode: MP, placeOfSupplyStateCode: "27" });
    expect(b).toEqual({ taxableValue: 13000, cgst: 0, sgst: 0, igst: 650, roundOff: 0, total: 13650, interState: true });
  });

  it("negative round-off", () => {
    // 18.5 × 61 = 1128.50; 2.5% = 28.2125 → 28.21 each; 1184.92 → 1185 (+0.08)
    const b = computeBill({ quantityTons: 18.5, ratePerTon: 61, gstRate: 5, businessStateCode: MP, placeOfSupplyStateCode: MP });
    expect(b).toMatchObject({ taxableValue: 1128.5, cgst: 28.21, sgst: 28.21, total: 1185, roundOff: 0.08 });
    // 10 × 60.9 = 609; 15.225 → 15.23 each; 639.46 → 639 (−0.46)
    expect(computeBill({ quantityTons: 10, ratePerTon: 60.9, gstRate: 5, businessStateCode: MP, placeOfSupplyStateCode: MP })).toMatchObject({
      cgst: 15.23,
      total: 639,
      roundOff: -0.46,
    });
  });
});

describe("financial year (April–March, Asia/Kolkata)", () => {
  it("31 March is the old year, 1 April the new one", () => {
    expect(financialYear("2027-03-31T18:29:59.000Z")).toBe("2026-27"); // 31 Mar 23:59 IST
    expect(financialYear("2027-03-31T18:30:00.000Z")).toBe("2027-28"); // 1 Apr 00:00 IST
  });
  it("mid-year", () => expect(financialYear("2026-11-30T06:30:00.000Z")).toBe("2026-27"));
  it("century wrap", () => expect(financialYear("2099-06-01T00:00:00.000Z")).toBe("2099-00"));
});

describe("formatting", () => {
  it("invoice number", () => expect(formatInvoiceNumber("GKH", "2026-27", 1)).toBe("GKH/2026-27/0001"));
  it("rupees with Indian grouping", () => {
    expect(formatRupees(100000)).toBe("₹1,00,000.00");
    expect(formatRupees(1922, 0)).toBe("₹1,922");
  });
  it("e-way bill threshold", () => {
    expect(needsEwayBill(50000)).toBe(false);
    expect(needsEwayBill(50001)).toBe(true);
  });
});
