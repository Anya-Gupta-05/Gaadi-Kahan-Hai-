"use client";

import { ROLE_LABELS } from "@/lib/client/format";
import { TRIP_STAGE_LABELS, type Clarification, type ConfirmationCard } from "@/lib/types";

/** Clarification question: Hindi large, English below, options as buttons that answer it. */
export function ClarificationView({ clarification, onAnswer, busy }: { clarification: Clarification; onAnswer: (text: string) => void; busy: boolean }) {
  return (
    <section aria-live="polite" className="rounded-2xl border-2 border-sky-300 bg-sky-50 p-4">
      <p className="text-sm font-semibold uppercase tracking-wide text-sky-800">सवाल · Question</p>
      <p className="mt-1 text-2xl font-bold leading-snug">{clarification.questionHi}</p>
      <p className="text-lg text-stone-600">{clarification.questionEn}</p>
      {clarification.options.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {clarification.options.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={() => onAnswer(o.label)}
              className="min-h-12 rounded-xl border-2 border-sky-600 bg-white px-4 text-left disabled:opacity-50"
            >
              <span className="block font-semibold">{o.labelHi}</span>
              {o.labelHi !== o.label && <span className="block text-sm text-stone-600">{o.label}</span>}
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-stone-600">Answer by voice or typing too — e.g. &quot;Yadav wala&quot;, &quot;pehla&quot;, or &quot;rehne do&quot; to cancel.</p>
    </section>
  );
}

type CardProps = {
  card: ConfirmationCard;
  skipped: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onConfirm: () => void;
  onEdit: () => void;
  onCancel: () => void;
  confirming: boolean;
};

/** Confirmation card: fields (corrections in amber), messages with checkboxes, Confirm / Edit / Cancel. */
export function ConfirmationView({ card, skipped, onToggle, onConfirm, onEdit, onCancel, confirming }: CardProps) {
  const sending = card.messages.filter((m) => !skipped.has(m.key)).length;
  return (
    <section aria-live="polite" className="rounded-2xl border-2 border-emerald-400 bg-white p-4 shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-wide text-emerald-800">
        पुष्टि करें · Please confirm
        {card.stageAfter && (
          <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 normal-case tracking-normal">
            → {TRIP_STAGE_LABELS[card.stageAfter].hi} / {TRIP_STAGE_LABELS[card.stageAfter].en}
          </span>
        )}
      </p>
      <h2 className="mt-1 text-xl font-bold leading-snug">{card.titleHi}</h2>
      <p className="text-stone-600">{card.titleEn}</p>

      {card.corrections && card.corrections.length > 0 && (
        <ul className="mt-3 space-y-1">
          {card.corrections.map((c) => (
            <li key={c} className="rounded-lg border-2 border-amber-400 bg-amber-100 px-3 py-2 font-semibold text-amber-950">
              ⚠️ {c}
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        {card.fields.map((f) => (
          <div key={f.field} className={`contents ${f.heard ? "[&>*]:bg-amber-100" : ""}`}>
            <dt className="text-stone-600 sm:py-1">
              {f.labelHi} · {f.label}
            </dt>
            <dd className="font-semibold sm:py-1">
              {f.value}
              {f.heard && <span className="ml-2 text-sm font-normal text-amber-900">(heard &quot;{f.heard}&quot;)</span>}
            </dd>
          </div>
        ))}
      </dl>

      {card.warnings.length > 0 && (
        <ul className="mt-3 space-y-1">
          {card.warnings.map((w) => (
            <li key={w} className="rounded-lg bg-orange-50 px-3 py-2 text-orange-900">
              {w}
            </li>
          ))}
        </ul>
      )}

      {card.messages.length > 0 && (
        <fieldset className="mt-4">
          <legend className="font-semibold">
            ये मैसेज जाएँगे · Messages to send ({sending}/{card.messages.length})
          </legend>
          <ul className="mt-2 space-y-2">
            {card.messages.map((m) => {
              const on = !skipped.has(m.key);
              return (
                <li key={m.key}>
                  <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${on ? "border-stone-300" : "border-dashed border-stone-300 opacity-60"}`}>
                    <input type="checkbox" checked={on} onChange={() => onToggle(m.key)} className="mt-1 h-6 w-6 shrink-0 accent-emerald-700" />
                    <span>
                      <span className="block text-sm font-semibold text-stone-700">
                        {ROLE_LABELS[m.contactRole].hi} · {ROLE_LABELS[m.contactRole].en} — {m.contactName}
                        {m.kind === "VOICE_NOTE" && " · 🔊 voice note"}
                        {m.kind === "DOCUMENT" && " · 📄 bill PDF"}
                      </span>
                      <span className="block">{m.text}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onConfirm} disabled={confirming} className="min-h-12 rounded-xl bg-emerald-700 px-6 text-lg font-bold text-white disabled:opacity-50">
          {confirming ? "…" : "पुष्टि करें / Confirm"}
        </button>
        <button type="button" onClick={onEdit} disabled={confirming} className="min-h-12 rounded-xl border-2 border-stone-400 px-5 text-lg">
          बदलें / Edit
        </button>
        <button type="button" onClick={onCancel} disabled={confirming} className="min-h-12 rounded-xl border-2 border-red-300 px-5 text-lg text-red-800">
          रद्द / Cancel
        </button>
      </div>
      <p className="mt-2 text-sm text-stone-600">Or say &quot;haan bhej do&quot; to confirm, &quot;rehne do&quot; to cancel, &quot;receiver ko mat bhejo&quot; to skip a message.</p>
    </section>
  );
}
