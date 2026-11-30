/**
 * Section 12.4 — e-way bill details. The app prepares the fields for ewaybillgst.gov.in; it never
 * files (that portal needs a login with 2FA). Needed when the consignment value is over ₹50,000
 * (GST Rule 138); we use the invoice total including GST and tell the owner to confirm it with
 * the accountant. Pure.
 */
import { EWAY_BILL_THRESHOLD } from "./calc";

export const ewayBillRequired = (total: number): boolean => total > EWAY_BILL_THRESHOLD;

export type EwayField = { key: string; label: string; value: string };
export type EwayBillFields = { partA: EwayField[]; partB: EwayField[] };

export type EwayInput = {
  supplierGstin: string;
  recipientGstin: string | null;
  deliveryPin: string;
  invoiceNumber: string;
  /** dd/mm/yyyy, as the portal shows it. */
  invoiceDate: string;
  /** Invoice total in rupees. */
  value: number;
  hsn: string;
  vehicleNumber: string;
};

export function ewayBillFields(i: EwayInput): EwayBillFields {
  return {
    partA: [
      { key: "supplierGstin", label: "Supplier GSTIN", value: i.supplierGstin },
      // Unregistered buyers are entered as "URP" (unregistered person) on the portal.
      { key: "recipientGstin", label: "Recipient GSTIN", value: i.recipientGstin ?? "URP" },
      { key: "deliveryPin", label: "Place of delivery (PIN)", value: i.deliveryPin },
      { key: "documentType", label: "Document type", value: "Tax Invoice" },
      { key: "documentNumber", label: "Document number", value: i.invoiceNumber },
      { key: "documentDate", label: "Document date", value: i.invoiceDate },
      { key: "value", label: "Value (₹, incl. GST)", value: i.value.toFixed(2) },
      { key: "hsn", label: "HSN code", value: i.hsn },
      { key: "reason", label: "Reason for transport", value: "Supply" },
    ],
    partB: [{ key: "vehicleNumber", label: "Vehicle number", value: i.vehicleNumber.replace(/\s+/g, "") }],
  };
}
