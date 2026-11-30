"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { fmtDateTime, fmtTons, formatRupees } from "@/lib/client/format";
import { usePollingState } from "@/lib/client/StateProvider";
import { useLang } from "@/lib/i18n";
import { needsEwayBill } from "@/lib/billing/calc";
import type { ApproverRole, Bill, BillActionResult, TripView } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { EmptyState } from "./ui/PageTitle";
import { Plate } from "./ui/Plate";

/** Approving as Munim ji | Seth ji — a segmented switch, like the language picker. */
function RoleSwitch({ role, onChange }: { role: ApproverRole; onChange: (r: ApproverRole) => void }) {
  const { t } = useLang();
  const roles: { id: ApproverRole; label: string }[] = [
    { id: "ACCOUNTANT", label: t("bills.accountant") },
    { id: "OWNER", label: t("bills.owner") },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-semibold text-muted">{t("bills.as")}</span>
      <div role="radiogroup" aria-label={t("bills.as")} className="flex rounded-full border border-line bg-card p-0.5">
        {roles.map((r) => (
          <button
            key={r.id}
            type="button"
            role="radio"
            aria-checked={role === r.id}
            onClick={() => onChange(r.id)}
            className={`min-h-10 rounded-full px-4 font-semibold ${role === r.id ? "bg-slate text-white" : "text-muted hover:text-ink"}`}
          >
            {r.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BillsBoard() {
  const { data, refresh } = usePollingState();
  const { t, pick } = useLang();
  const [role, setRole] = useState<ApproverRole>("ACCOUNTANT");
  const [error, setError] = useState<string | null>(null);

  if (!data) return <p className="text-muted">{t("common.loading")}</p>;
  const tripOf = (b: Bill) => data.trips.find((x) => x.id === b.tripId);
  const drafts = data.bills.filter((b) => b.status === "DRAFT");
  const approved = data.bills.filter((b) => b.status === "APPROVED").reverse();
  const rejected = data.bills.filter((b) => b.status === "REJECTED");

  async function act(path: string, body: unknown): Promise<boolean> {
    setError(null);
    const res = await postJson<BillActionResult>(path, body);
    if (!res.ok) setError(pick(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish));
    await refresh();
    return res.ok;
  }

  return (
    <div className="flex flex-col gap-6">
      <RoleSwitch role={role} onChange={setRole} />
      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-danger-tint px-4 py-3 text-danger">
          <Icon name="alert" className="h-5 w-5 shrink-0" />
          {error}
        </p>
      )}

      <section aria-labelledby="drafts-h" className="flex flex-col gap-3">
        <h2 id="drafts-h" className="font-display text-2xl font-bold">
          {t("bills.drafts", { n: drafts.length })}
        </h2>
        {drafts.length === 0 ? (
          <EmptyState title={t("bills.approvedEmpty")} body={t("bills.draftsEmpty")} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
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
        )}
      </section>

      <section aria-labelledby="approved-h" className="flex flex-col gap-3">
        <h2 id="approved-h" className="font-display text-2xl font-bold">
          {t("bills.approved", { n: approved.length })}
        </h2>
        {approved.length === 0 ? (
          <p className="text-muted">{t("bills.approvedEmpty")}</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {approved.map((b) => (
              <ApprovedRow key={b.id} bill={b} trip={tripOf(b)} />
            ))}
          </ul>
        )}
      </section>

      {rejected.length > 0 && (
        <details className="rounded-2xl border border-line bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("bills.rejected", { n: rejected.length })}</summary>
          <ul className="space-y-1 pb-3">
            {rejected.map((b) => (
              <li key={b.id} className="text-muted">
                {tripOf(b)?.customerName} · {formatRupees(b.total, 0)} — {b.notes}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ApprovedRow({ bill: b, trip }: { bill: Bill; trip: TripView | undefined }) {
  const { t, lang } = useLang();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-bold tabular-nums">{b.invoiceNumber}</p>
        <p className="truncate">{trip ? (lang === "hi" ? `${trip.customerNameHi} — ${trip.siteNameHi}` : `${trip.customerName} — ${trip.siteName}`) : "—"}</p>
        <p className="text-sm text-muted">
          {t("bills.approvedBy", { who: b.approvedBy === "OWNER" ? t("bills.owner") : t("bills.accountant"), when: fmtDateTime(b.approvedAt) })}
        </p>
      </div>
      {trip?.truckDisplay && <Plate display={trip.truckDisplay} size="sm" />}
      <div className="text-right">
        <p className="text-lg font-bold">{formatRupees(b.total, 0)}</p>
        <p className="text-sm text-muted">
          {fmtTons(b.quantityTons)} × {formatRupees(b.ratePerTon)}
        </p>
        {needsEwayBill(b.total) && <p className="text-sm font-semibold text-truck-ink">{t("bills.eway")}</p>}
      </div>
      <a href={`/api/bills/${b.id}/pdf`} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-line px-3 font-semibold hover:border-ink">
        <Icon name="doc" className="h-5 w-5 text-danger" />
        {t("bills.pdf")}
      </a>
    </li>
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
  const { t, lang } = useLang();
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
    <div className={`flex justify-between gap-4 ${strong ? "mt-1 border-t border-line pt-2" : ""}`}>
      <dt className={strong ? "font-semibold" : "text-muted"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-xl font-bold" : ""}`}>{value}</dd>
    </div>
  );
  const q = Number(qty);
  const r = Number(rate);
  const field = "min-h-12 w-full rounded-xl border-2 border-line px-3 text-lg focus:border-road focus:outline-none";

  return (
    <article className="flex flex-col gap-3 rounded-2xl border-2 border-truck bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-truck px-2 py-0.5 text-sm font-bold text-ink">{t("bills.draft")}</span>
        {trip?.truckDisplay && <Plate display={trip.truckDisplay} size="sm" />}
        <span className="ml-auto text-sm text-faint">{fmtDateTime(bill.createdAt)}</span>
      </div>
      <div>
        <p className="font-display text-lg font-bold">
          {trip ? (lang === "hi" ? `${trip.customerNameHi} — ${trip.siteNameHi}` : `${trip.customerName} — ${trip.siteName}`) : "—"}
        </p>
        <p className="text-sm text-muted">{trip?.materialName}</p>
      </div>
      <dl className="space-y-0.5">
        {row(t("bills.qty"), fmtTons(bill.quantityTons))}
        {row(t("bills.rate"), `${formatRupees(bill.ratePerTon)} ${t("bills.perTon")}`)}
        {row(t("bills.taxable"), formatRupees(bill.taxableValue))}
        {bill.igst > 0 ? (
          row("IGST 5%", formatRupees(bill.igst))
        ) : (
          <>
            {row("CGST 2.5%", formatRupees(bill.cgst))}
            {row("SGST 2.5%", formatRupees(bill.sgst))}
          </>
        )}
        {row(t("bills.roundOff"), `${bill.roundOff >= 0 ? "+" : "−"}${formatRupees(Math.abs(bill.roundOff))}`)}
        {row(t("bills.total"), formatRupees(bill.total, 0), true)}
      </dl>
      {needsEwayBill(bill.total) && (
        <p className="flex items-center gap-2 rounded-xl bg-truck-tint px-3 py-2 text-sm font-semibold text-truck-ink">
          <Icon name="alert" className="h-4 w-4" />
          {t("bills.eway")}
        </p>
      )}

      {mode === "edit" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t("bills.qtyTon")}
            <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t("bills.rateTon")}
            <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={field} />
          </label>
        </div>
      )}
      {mode === "reject" && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("bills.reason")}
          <input value={note} onChange={(e) => setNote(e.target.value)} className={field} placeholder={t("bills.reasonPh")} />
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {mode === "view" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(onApprove)}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-road px-5 font-bold text-white hover:bg-road-dark disabled:opacity-50"
            >
              <Icon name="check" />
              {t("bills.approve")}
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("edit")} className="min-h-12 rounded-xl border-2 border-line px-4 font-semibold hover:border-ink">
              {t("bills.edit")}
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("reject")} className="min-h-12 rounded-xl px-4 font-semibold text-danger hover:bg-danger-tint">
              {t("bills.reject")}
            </button>
          </>
        )}
        {mode === "edit" && (
          <>
            <button
              type="button"
              disabled={busy || !(q > 0) || !(r >= 0)}
              onClick={() => run(() => onEdit(q, r))}
              className="min-h-12 rounded-xl bg-road px-5 font-bold text-white hover:bg-road-dark disabled:opacity-50"
            >
              {t("bills.save")}
            </button>
            <button type="button" onClick={() => setMode("view")} className="min-h-12 rounded-xl border-2 border-line px-4 font-semibold">
              {t("common.cancel")}
            </button>
          </>
        )}
        {mode === "reject" && (
          <>
            <button
              type="button"
              disabled={busy || !note.trim()}
              onClick={() => run(() => onReject(note.trim()))}
              className="min-h-12 rounded-xl bg-danger px-5 font-bold text-white disabled:opacity-50"
            >
              {t("bills.rejectConfirm")}
            </button>
            <button type="button" onClick={() => setMode("view")} className="min-h-12 rounded-xl border-2 border-line px-4 font-semibold">
              {t("common.cancel")}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
