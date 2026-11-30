import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { formatRupees } from "@/lib/billing/calc";
import { loadBillDocument, type BillDocument } from "@/lib/billing/document";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const metadata = { title: "Print bill · Gaadi Kahan Hai?" };

/**
 * /bills/[id]/print — the bill as a printable page (section 12.3 fallback to the PDF). Same data as
 * the PDF (lib/billing/document.ts), English/Roman text; the app's header and tabs hide on paper.
 */
export default async function PrintBillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let d: BillDocument;
  try {
    d = loadBillDocument(getDb(), id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const b = d.bill;
  const half = d.material.gstRate / 2;
  const totals: [string, string][] = [
    ["Taxable value", formatRupees(b.taxableValue)],
    ...(d.interState
      ? ([[`IGST @ ${d.material.gstRate}%`, formatRupees(b.igst)]] as [string, string][])
      : ([
          [`CGST @ ${half}%`, formatRupees(b.cgst)],
          [`SGST @ ${half}%`, formatRupees(b.sgst)],
        ] as [string, string][])),
    ["Round off", `${b.roundOff < 0 ? "-" : b.roundOff > 0 ? "+" : ""}${formatRupees(Math.abs(b.roundOff))}`],
  ];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PrintButton label="Print / Save as PDF" pdfHref={`/api/bills/${b.id}/pdf`} pdfLabel="Open PDF" />
      <article className="relative overflow-hidden rounded-2xl border border-line bg-white p-6 text-[#1f2933] shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none sm:p-8">
        {d.isDraft && (
          <p aria-hidden className="pointer-events-none absolute inset-0 flex -rotate-[30deg] items-center justify-center text-[7rem] font-black text-[#e8edf2] select-none">
            DRAFT
          </p>
        )}
        <div className="relative flex flex-col gap-5">
          <div className="h-1 bg-slate" />
          <header className="flex flex-wrap justify-between gap-4">
            <div className="max-w-sm">
              <h1 className="text-2xl font-bold !text-[#1f2933]">{d.business.name}</h1>
              <p className="text-sm text-[#5b6770]">{d.business.address}</p>
              <p className="text-sm text-[#5b6770]">
                GSTIN: {d.business.gstin} · Phone: {d.business.phone}
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-bold">Tax Invoice / Delivery Challan</p>
              <p className="font-bold tabular-nums">Invoice no.: {d.invoiceLabel}</p>
              <p>Date: {d.date}</p>
              <p className="text-sm text-[#5b6770]">Place of supply: state {d.site.stateCode}</p>
            </div>
          </header>
          <hr className="border-line" />
          <div className="grid gap-4 sm:grid-cols-2">
            <section>
              <h2 className="text-xs font-bold tracking-wide !text-[#5b6770]">BILL TO</h2>
              <p className="font-bold">{d.customer.name}</p>
              <p>GSTIN: {d.customer.gstin ?? "Unregistered"}</p>
              <p className="text-sm text-[#5b6770]">Phone: {d.customer.phone}</p>
            </section>
            <section>
              <h2 className="text-xs font-bold tracking-wide !text-[#5b6770]">SHIP TO (DELIVERY SITE)</h2>
              <p className="font-bold">{d.site.name}</p>
              <p>{d.site.address}</p>
              <p className="text-sm text-[#5b6770]">
                PIN {d.site.pin} · State code {d.site.stateCode}
              </p>
            </section>
          </div>
          <p className="flex flex-wrap gap-x-10 rounded-lg bg-[#eef2f6] px-3 py-2">
            <span className="font-bold">Vehicle: {d.vehicle}</span>
            <span>Driver: {d.driver}</span>
          </p>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate text-left text-white print:bg-slate">
                <th className="px-2 py-1.5">#</th>
                <th className="px-2 py-1.5">Description</th>
                <th className="px-2 py-1.5">HSN</th>
                <th className="px-2 py-1.5 text-right">Qty (t)</th>
                <th className="px-2 py-1.5 text-right">Rate (per t)</th>
                <th className="px-2 py-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-b border-line">
                <td className="px-2 py-2">1</td>
                <td className="px-2 py-2">{d.material.name}</td>
                <td className="px-2 py-2">{d.material.hsn}</td>
                <td className="px-2 py-2 text-right">{b.quantityTons.toFixed(2)}</td>
                <td className="px-2 py-2 text-right">{formatRupees(b.ratePerTon)}</td>
                <td className="px-2 py-2 text-right">{formatRupees(b.taxableValue)}</td>
              </tr>
            </tbody>
          </table>
          <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
            {totals.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-[#5b6770]">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
            <div className="col-span-2 mt-1 flex justify-between rounded-lg bg-[#e6f2ec] px-2 py-1.5 text-lg font-bold">
              <dt>Total</dt>
              <dd>{formatRupees(b.total)}</dd>
            </div>
          </dl>
          <div>
            <p className="text-xs font-bold tracking-wide text-[#5b6770]">AMOUNT IN WORDS</p>
            <p className="font-bold">{d.amountInWords}</p>
          </div>
          <div className="mt-10 flex justify-between gap-6 text-sm text-[#5b6770]">
            <p className="w-44 border-t border-[#1f2933] pt-1">Receiver&apos;s signature</p>
            <div className="text-right">
              <p className="mb-8 font-bold text-[#1f2933]">For {d.business.name}</p>
              <p className="w-52 border-t border-[#1f2933] pt-1">Authorised signatory</p>
            </div>
          </div>
          <p className="text-center text-xs text-[#5b6770]">This is a computer-generated invoice. Goods: {d.material.name} (HSN {d.material.hsn}), GST {d.material.gstRate}%.</p>
        </div>
      </article>
    </div>
  );
}
