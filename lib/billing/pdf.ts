/**
 * Section 12.3 — the bill / delivery challan PDF (pdfkit). English/Roman text only: pdfkit does not
 * shape Devanagari, so Hindi stays in the messages. Noto Sans (OFL, assets/fonts) is registered so
 * the ₹ sign prints; if the font files are missing the PDF falls back to Helvetica and "Rs.".
 * Server only (reads font files).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { BillDocument } from "./document";

const FONT_DIR = join(process.cwd(), "assets", "fonts");
const REGULAR = join(FONT_DIR, "NotoSans-Regular.ttf");
const BOLD = join(FONT_DIR, "NotoSans-Bold.ttf");

const INK = "#1f2933";
const MUTED = "#5b6770";
const LINE = "#c9d2da";
const SLATE = "#1e3a5f";

export async function renderBillPdf(d: BillDocument): Promise<Buffer> {
  const noto = existsSync(REGULAR) && existsSync(BOLD);
  const rupee = noto ? "₹" : "Rs.";
  const money = (n: number) => `${rupee}${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const signed = (n: number) => `${n < 0 ? "-" : n > 0 ? "+" : ""}${money(Math.abs(n))}`;

  const doc = new PDFDocument({ size: "A4", margin: 40, ...(noto ? { font: REGULAR } : {}), info: { Title: `Tax Invoice ${d.invoiceLabel}`, Author: d.business.name } });
  if (noto) {
    doc.registerFont("body", REGULAR);
    doc.registerFont("bold", BOLD);
  } else {
    doc.registerFont("body", "Helvetica");
    doc.registerFont("bold", "Helvetica-Bold");
  }
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const L = 40;
  const R = 555;
  const W = R - L;
  const b = d.bill;
  const text = (s: string, x: number, y: number, o: PDFKit.Mixins.TextOptions & { size?: number; bold?: boolean; color?: string } = {}) => {
    doc.font(o.bold ? "bold" : "body").fontSize(o.size ?? 10).fillColor(o.color ?? INK).text(s, x, y, o);
    return doc.y;
  };
  const rule = (y: number, color = LINE) => doc.moveTo(L, y).lineTo(R, y).lineWidth(0.8).strokeColor(color).stroke();

  // Draft watermark.
  if (d.isDraft) {
    doc.save().rotate(-30, { origin: [300, 420] }).font("bold").fontSize(110).fillColor("#e8edf2").text("DRAFT", 90, 360, { width: 420, align: "center" }).restore();
  }

  // ── Header: business (left), title and number (right) ──
  doc.rect(L, 40, W, 4).fill(SLATE);
  let y = 56;
  text(d.business.name, L, y, { size: 18, bold: true, width: 300 });
  let ly = doc.y + 2;
  ly = text(d.business.address, L, ly, { color: MUTED, width: 300 });
  ly = text(`GSTIN: ${d.business.gstin}   ·   Phone: ${d.business.phone}`, L, ly + 2, { color: MUTED, width: 300 });
  text("Tax Invoice / Delivery Challan", 330, y, { size: 13, bold: true, width: 225, align: "right" });
  text(`Invoice no.: ${d.invoiceLabel}`, 330, y + 22, { bold: true, width: 225, align: "right" });
  text(`Date: ${d.date}`, 330, y + 37, { width: 225, align: "right" });
  text(`Place of supply: state ${d.site.stateCode}`, 330, y + 52, { width: 225, align: "right", color: MUTED });
  y = Math.max(ly, y + 70) + 10;
  rule(y);

  // ── Bill to / Ship to ──
  y += 10;
  const col = L + W / 2 + 10;
  text("BILL TO", L, y, { size: 8, bold: true, color: MUTED });
  text("SHIP TO (DELIVERY SITE)", col, y, { size: 8, bold: true, color: MUTED });
  let yl = text(d.customer.name, L, y + 12, { size: 11, bold: true, width: W / 2 - 10 });
  yl = text(`GSTIN: ${d.customer.gstin ?? "Unregistered"}`, L, yl + 1, { width: W / 2 - 10 });
  yl = text(`Phone: ${d.customer.phone}`, L, yl + 1, { width: W / 2 - 10, color: MUTED });
  let yr = text(d.site.name, col, y + 12, { size: 11, bold: true, width: W / 2 - 10 });
  yr = text(d.site.address, col, yr + 1, { width: W / 2 - 10 });
  yr = text(`PIN ${d.site.pin}  ·  State code ${d.site.stateCode}`, col, yr + 1, { width: W / 2 - 10, color: MUTED });
  y = Math.max(yl, yr) + 10;

  // ── Transport ──
  doc.rect(L, y, W, 26).fill("#eef2f6");
  text(`Vehicle: ${d.vehicle}`, L + 10, y + 8, { bold: true });
  text(`Driver: ${d.driver}`, L + 200, y + 8);
  y += 38;

  // ── Item table ──
  const cols = [
    { h: "#", x: L, w: 24, a: "left" as const },
    { h: "Description", x: L + 24, w: 175, a: "left" as const },
    { h: "HSN", x: L + 199, w: 50, a: "left" as const },
    { h: "Qty (t)", x: L + 249, w: 70, a: "right" as const },
    { h: "Rate (per t)", x: L + 319, w: 90, a: "right" as const },
    { h: "Amount", x: L + 409, w: W - 409, a: "right" as const },
  ];
  doc.rect(L, y, W, 22).fill(SLATE);
  for (const c of cols) text(c.h, c.x + 6, y + 6, { size: 9, bold: true, color: "#ffffff", width: c.w - 12, align: c.a });
  y += 22;
  const row = ["1", d.material.name, d.material.hsn, b.quantityTons.toFixed(2), money(b.ratePerTon), money(b.taxableValue)];
  cols.forEach((c, i) => text(row[i], c.x + 6, y + 8, { width: c.w - 12, align: c.a }));
  y += 30;
  rule(y);

  // ── Totals (right) ──
  y += 8;
  const half = d.material.gstRate / 2;
  const lines: [string, string][] = [["Taxable value", money(b.taxableValue)]];
  if (d.interState) lines.push([`IGST @ ${d.material.gstRate}%`, money(b.igst)]);
  else lines.push([`CGST @ ${half}%`, money(b.cgst)], [`SGST @ ${half}%`, money(b.sgst)]);
  lines.push(["Round off", signed(b.roundOff)]);
  const tx = L + 290;
  for (const [k, v] of lines) {
    text(k, tx, y, { width: 120, color: MUTED });
    text(v, tx + 120, y, { width: W - 290 - 120, align: "right" });
    y += 17;
  }
  doc.rect(tx, y + 2, W - 290, 28).fill("#e6f2ec");
  text("Total", tx + 8, y + 9, { bold: true, size: 12, width: 100 });
  text(money(b.total), tx + 108, y + 9, { bold: true, size: 12, width: W - 290 - 116, align: "right" });
  y += 42;

  // ── Amount in words ──
  text("Amount in words", L, y, { size: 8, bold: true, color: MUTED });
  y = text(d.amountInWords, L, y + 12, { bold: true, width: W }) + 6;
  if (d.eway) y = text(`E-way bill required (value over ${rupee}50,000) — details prepared in the app; file on ewaybillgst.gov.in.`, L, y, { size: 9, color: MUTED, width: W }) + 4;
  rule(y + 4);

  // ── Signature ──
  const sy = Math.max(y + 60, 700);
  text(`For ${d.business.name}`, 340, sy - 40, { width: 215, align: "right", bold: true });
  doc.moveTo(380, sy).lineTo(R, sy).lineWidth(0.8).strokeColor(INK).stroke();
  text("Authorised signatory", 340, sy + 4, { width: 215, align: "right", color: MUTED });
  text("Receiver's signature", L, sy + 4, { color: MUTED });
  doc.moveTo(L, sy).lineTo(L + 175, sy).lineWidth(0.8).strokeColor(INK).stroke();
  text(`This is a computer-generated invoice. Goods: ${d.material.name} (HSN ${d.material.hsn}), GST ${d.material.gstRate}%.`, L, 790, { size: 8, color: MUTED, width: W, align: "center" });

  doc.end();
  return done;
}
