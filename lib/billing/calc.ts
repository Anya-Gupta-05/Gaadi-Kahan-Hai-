/**
 * Section 12.1 — bill maths. Pure functions, unit-tested.
 *
 * - taxable = quantity × rate; GST at the material's rate (5% gitti HSN 2517; 18% steel bars 7214 and cement 2523).
 * - Place of supply = the delivery SITE's state code (docs/DECISIONS.md). Same as the business
 *   state → CGST 2.5% + SGST 2.5%; otherwise IGST 5%.
 * - Each tax rounded to 2 decimals; total rounded to the nearest rupee with a round-off line.
 * - Amounts are computed in integer paise so 30 × 61 × 2.5% is exactly 45.75.
 */

export type BillInput = {
  quantityTons: number;
  ratePerTon: number;
  /** Percent, e.g. 5. */
  gstRate: number;
  businessStateCode: string;
  /** The delivery site's state code. */
  placeOfSupplyStateCode: string;
};

export type BillAmounts = {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** Signed: total − (taxable + taxes). */
  roundOff: number;
  /** Whole rupees. */
  total: number;
  interState: boolean;
};

const toPaise = (rupees: number): number => Math.round(rupees * 100);
const fromPaise = (paise: number): number => paise / 100;

export function computeBill(input: BillInput): BillAmounts {
  const taxablePaise = toPaise(input.quantityTons * input.ratePerTon);
  const interState = input.placeOfSupplyStateCode !== input.businessStateCode;
  const halfRate = input.gstRate / 2;
  const cgstPaise = interState ? 0 : Math.round((taxablePaise * halfRate) / 100);
  const sgstPaise = interState ? 0 : Math.round((taxablePaise * halfRate) / 100);
  const igstPaise = interState ? Math.round((taxablePaise * input.gstRate) / 100) : 0;
  const exactPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise;
  const totalPaise = Math.round(exactPaise / 100) * 100; // nearest rupee; .50 rounds up
  return {
    taxableValue: fromPaise(taxablePaise),
    cgst: fromPaise(cgstPaise),
    sgst: fromPaise(sgstPaise),
    igst: fromPaise(igstPaise),
    roundOff: fromPaise(totalPaise - exactPaise),
    total: fromPaise(totalPaise),
    interState,
  };
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Indian financial year (April–March) of an instant, in Asia/Kolkata: "2026-27". */
export function financialYear(iso: string): string {
  const d = new Date(Date.parse(iso) + IST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? y : y - 1; // April is month 3
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** `{prefix}/{FY}/{0001}`, e.g. "GKH/2026-27/0001". */
export function formatInvoiceNumber(prefix: string, fy: string, n: number): string {
  return `${prefix}/${fy}/${String(n).padStart(4, "0")}`;
}

/** E-way bill needed above ₹50,000 consignment value (GST Rule 138; total incl. GST used). */
export const EWAY_BILL_THRESHOLD = 50000;
export const needsEwayBill = (total: number): boolean => total > EWAY_BILL_THRESHOLD;

/** ₹1,00,000.00 style (en-IN grouping). */
export function formatRupees(amount: number, decimals = 2): string {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}
