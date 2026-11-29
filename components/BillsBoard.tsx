"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtDateTime, fmtTons, formatRupees } from "@/lib/client/format";
import { usePollingState } from "@/lib/client/StateProvider";
import type { ApproverRole, Bill, BillActionResult, TripView } from "@/lib/types";

const ROLES: { id: ApproverRole; en: string; hi: string }[] = [
  { id: "ACCOUNTANT", en: "Accountant", hi: "मुनीम" },
  { id: "OWNER", en: "Owner", hi: "सेठ जी" },
];

export function BillsBoard() {
  const { data, refresh } = usePollingState();
  const [role, setRole] = useState<ApproverRole>("ACCOUNTANT");
  const [error, setError] = useState<string | null>(null);

  if (!data) return <p className="text-stone-500">Loading…</p>;
  const tripOf = (b: Bill) => data.trips.find((t) => t.id === b.tripId);
  const drafts = data.bills.filter((b) => b.status === "DRAFT");
  const approved = data.bills.filter((b) => b.status === "APPROVED");
  const rejected = data.bills.filter((b) => b.status === "REJECTED");

  async function act(path: string, body: unknown): Promise<boolean> {
    setError(null);
    const res = await postJson<BillActionResult>(path, body);
    if (!res.ok) setError(`${res.error.messageHi ?? ""} ${res.error.message}`.trim());
    await refresh();
    return res.ok;
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Approving as" className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Approving as · कौन अप्रूव कर रहा है:</span>
        {ROLES.map((r) => (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={role === r.id}
            onClick={() => setRole(r.id)}
            className={`min-h-11 rounded-full px-4 font-semibold ${role === r.id ? "bg-emerald-700 text-white" : "border border-stone-400 bg-white"}`}
          >
            {r.en} · {r.hi}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">
          {error}
        </p>
      )}

      <section aria-labelledby="drafts-h">
        <h2 id="drafts-h" className="mb-2 text-xl font-bold">
          ड्राफ्ट बिल · Draft bills ({drafts.length})
        </h2>
        {drafts.length === 0 && <p className="text-stone-500">No drafts — speak a bill line on the Console, e.g. &quot;MP 20 3333, 70 mm, 30 ton, 61 rupaye&quot;.</p>}
        <div className="grid gap-3 lg:grid-cols-2">
          {drafts.map((b) => (
            <DraftCard
              key={`${b.id}:${b.quantityTons}:${b.ratePerTon}`}
              bill={b}
              trip={tripOf(b)}
              onApprove={() => act(`/api/bills/${b.id}/approve`, { approvedBy: role })}
              onEdit={(quantityTons, ratePerTon) => act(`/api/bills/${b.id}/edit`, { quantityTons, ratePerTon })}
              onReject={(note) => act(`/api/bills/${b.id}/reject`, { note, rejectedBy: role })}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="approved-h">
        <h2 id="approved-h" className="mb-2 text-xl font-bold">
          अप्रूव बिल · Approved bills ({approved.length})
        </h2>
        {approved.length === 0 && <p className="text-stone-500">None yet.</p>}
        <ul className="grid gap-3 lg:grid-cols-2">
          {approved.map((b) => {
            const t = tripOf(b);
            return (
              <li key={b.id} className="rounded-xl border border-stone-300 bg-white p-4">
                <p className="text-lg font-bold">{b.invoiceNumber}</p>
                <p>
                  {t?.customerName} — {t?.siteName} · {t?.truckDisplay}
                </p>
                <p className="text-sm text-stone-600">
                  {fmtTons(b.quantityTons)} × {formatRupees(b.ratePerTon)} · Total <strong>{formatRupees(b.total, 0)}</strong>
                </p>
                <p className="text-sm text-stone-600">
                  Approved by {b.approvedBy === "OWNER" ? "Owner" : "Accountant"} · {fmtDateTime(b.approvedAt)}
                </p>
                <a href={`/api/bills/${b.id}/pdf`} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center rounded-lg border-2 border-emerald-700 px-4 font-semibold text-emerald-800">
                  📄 PDF
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      {rejected.length > 0 && (
        <details className="rounded-xl bg-white p-3">
          <summary className="min-h-11 cursor-pointer font-semibold">Rejected · रिजेक्ट ({rejected.length})</summary>
          <ul className="mt-2 space-y-1">
            {rejected.map((b) => (
              <li key={b.id} className="text-stone-700">
                {tripOf(b)?.customerName} · {formatRupees(b.total, 0)} — {b.notes}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function DraftCard({
  bill,
  trip,
  onApprove,
  onEdit,
  onReject,
}: {
  bill: Bill;
  trip: TripView | undefined;
  onApprove: () => Promise<boolean>;
  onEdit: (q: number, r: number) => Promise<boolean>;
  onReject: (note: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "reject">("view");
  const [qty, setQty] = useState(String(bill.quantityTons));
  const [rate, setRate] = useState(String(bill.ratePerTon));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) setMode("view");
  };
  const row = (label: string, value: string, strong = false) => (
    <div className="flex justify-between gap-4">
      <dt className="text-stone-600">{label}</dt>
      <dd className={strong ? "text-lg font-bold" : ""}>{value}</dd>
    </div>
  );
  const q = Number(qty);
  const r = Number(rate);

  return (
    <article className="rounded-xl border-2 border-amber-300 bg-white p-4">
      <p className="flex items-center justify-between">
        <span className="rounded bg-amber-200 px-2 py-0.5 font-bold tracking-wider">DRAFT</span>
        <span className="text-sm text-stone-500">{fmtDateTime(bill.createdAt)}</span>
      </p>
      <p className="mt-2 font-semibold">
        {trip?.customerName ?? "—"} — {trip?.siteName ?? "—"}
      </p>
      <p className="text-sm text-stone-600">
        {trip?.truckDisplay ?? "—"} · {trip?.materialName}
      </p>
      <dl className="mt-2 space-y-0.5">
        {row("Quantity · मात्रा", fmtTons(bill.quantityTons))}
        {row("Rate · रेट", `${formatRupees(bill.ratePerTon)} / ton`)}
        {row("Taxable value", formatRupees(bill.taxableValue))}
        {bill.igst > 0 ? row("IGST 5%", formatRupees(bill.igst)) : (
          <>
            {row("CGST 2.5%", formatRupees(bill.cgst))}
            {row("SGST 2.5%", formatRupees(bill.sgst))}
          </>
        )}
        {row("Round off", `${bill.roundOff >= 0 ? "+" : "−"}${formatRupees(Math.abs(bill.roundOff))}`)}
        {row("Total · कुल", formatRupees(bill.total, 0), true)}
      </dl>

      {mode === "edit" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="flex flex-col text-sm">
            Quantity (ton)
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="min-h-11 rounded-lg border border-stone-400 px-2 text-lg" />
          </label>
          <label className="flex flex-col text-sm">
            Rate (₹/ton)
            <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="min-h-11 rounded-lg border border-stone-400 px-2 text-lg" />
          </label>
        </div>
      )}
      {mode === "reject" && (
        <label className="mt-3 flex flex-col text-sm">
          Reason · कारण (required)
          <input value={note} onChange={(e) => setNote(e.target.value)} className="min-h-11 rounded-lg border border-stone-400 px-2 text-lg" placeholder="e.g. rate galat hai" />
        </label>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {mode === "view" && (
          <>
            <button type="button" disabled={busy} onClick={() => run(onApprove)} className="min-h-11 rounded-lg bg-emerald-700 px-4 font-semibold text-white disabled:opacity-50">
              Approve · अप्रूव
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("edit")} className="min-h-11 rounded-lg border-2 border-stone-400 px-4">
              Edit · बदलें
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("reject")} className="min-h-11 rounded-lg border-2 border-red-300 px-4 text-red-800">
              Reject · रिजेक्ट
            </button>
          </>
        )}
        {mode === "edit" && (
          <>
            <button
              type="button"
              disabled={busy || !(q > 0) || !(r >= 0)}
              onClick={() => run(() => onEdit(q, r))}
              className="min-h-11 rounded-lg bg-emerald-700 px-4 font-semibold text-white disabled:opacity-50"
            >
              Save & recalculate
            </button>
            <button type="button" onClick={() => setMode("view")} className="min-h-11 rounded-lg border-2 border-stone-400 px-4">
              Cancel
            </button>
          </>
        )}
        {mode === "reject" && (
          <>
            <button type="button" disabled={busy || !note.trim()} onClick={() => run(() => onReject(note.trim()))} className="min-h-11 rounded-lg bg-red-700 px-4 font-semibold text-white disabled:opacity-50">
              Reject bill
            </button>
            <button type="button" onClick={() => setMode("view")} className="min-h-11 rounded-lg border-2 border-stone-400 px-4">
              Cancel
            </button>
          </>
        )}
      </div>
    </article>
  );
}
