"use client";

import { useLang } from "@/lib/i18n";
import { TRIP_STAGE_LABELS, type Clarification, type ConfirmationCard } from "@/lib/types";
import { Icon } from "./ui/Icon";

/** One question at a time; options are buttons that answer it (voice and typing work too). */
export function ClarificationView({ clarification, onAnswer, busy }: { clarification: Clarification; onAnswer: (text: string) => void; busy: boolean }) {
  const { t, pick, lang } = useLang();
  return (
    <section aria-live="polite" className="rounded-2xl border-2 border-plate-blue bg-card p-5">
      <p className="text-sm font-semibold text-plate-blue">{t("ask.title")}</p>
      <p className="mt-1 font-display text-2xl leading-snug font-bold">{pick(clarification.questionHi, clarification.questionEn, clarification.questionHinglish)}</p>
      {clarification.options.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {clarification.options.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={() => onAnswer(o.label)}
              className="min-h-12 rounded-xl border-2 border-plate-blue bg-white px-4 text-left text-lg font-semibold text-ink hover:bg-[#eef3fb] disabled:opacity-50"
            >
              {lang === "hi" ? o.labelHi : o.label}
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-muted">{t("ask.hint")}</p>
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

/** Confirmation card: what will be saved (corrected names in yellow), who gets a message, and the three choices. */
export function ConfirmationView({ card, skipped, onToggle, onConfirm, onEdit, onCancel, confirming }: CardProps) {
  const { t, pick, tr } = useLang();
  const sending = card.messages.filter((m) => !skipped.has(m.key)).length;
  const warnings = card.warningsI18n ? card.warningsI18n.map(tr) : card.warnings;
  return (
    <section aria-live="polite" className="overflow-hidden rounded-2xl border-2 border-truck bg-card">
      <div className="flex flex-wrap items-center gap-2 bg-truck-tint px-5 py-2">
        <span className="font-semibold text-truck-ink">{t("card.title")}</span>
        {card.stageAfter && (
          <span className="ml-auto rounded-full bg-card px-2.5 py-0.5 text-sm font-semibold text-truck-ink">{t("card.becomes", { stage: tr(TRIP_STAGE_LABELS[card.stageAfter]) })}</span>
        )}
      </div>

      <div className="p-5">
        <h2 className="font-display text-2xl leading-snug font-bold">{pick(card.titleHi, card.titleEn, card.titleHinglish)}</h2>

        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {card.fields.map((f) => (
            <div key={f.field} className="contents">
              <dt className={`py-0.5 text-muted ${f.heard ? "font-semibold text-truck-ink" : ""}`}>{pick(f.labelHi, f.label, f.labelHinglish)}</dt>
              <dd className="py-0.5 font-semibold">
                <span className={f.heard ? "rounded bg-truck-tint px-1" : ""}>{pick(f.valueHi ?? f.value, f.value, f.valueHinglish ?? f.value)}</span>
                {f.heard && <span className="ml-2 text-sm font-normal text-truck-ink">({t("card.heard", { heard: f.heard })})</span>}
              </dd>
            </div>
          ))}
        </dl>

        {warnings.length > 0 && (
          <ul className="mt-4 space-y-1.5">
            {warnings.map((w) => (
              <li key={w} className="flex gap-2 rounded-xl bg-truck-tint px-3 py-2 text-truck-ink">
                <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0" />
                {w}
              </li>
            ))}
          </ul>
        )}

        {card.messages.length > 0 && (
          <fieldset className="mt-5">
            <legend className="font-semibold">{t("card.messages", { on: sending, all: card.messages.length })}</legend>
            <p className="text-sm text-muted">{t("card.untick")}</p>
            <ul className="mt-2 space-y-2">
              {card.messages.map((m) => {
                const on = !skipped.has(m.key);
                return (
                  <li key={m.key}>
                    <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${on ? "border-line bg-white" : "border-dashed border-line bg-surface opacity-60"}`}>
                      <input type="checkbox" checked={on} onChange={() => onToggle(m.key)} className="mt-1 h-6 w-6 shrink-0 accent-road" />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-muted">
                          <span>
                            {t(`role.${m.contactRole}`)} · {m.contactName}
                          </span>
                          {m.kind === "VOICE_NOTE" && (
                            <span className="inline-flex items-center gap-1 text-road-dark">
                              <Icon name="speaker" className="h-4 w-4" />
                              {t("card.voiceNote")}
                            </span>
                          )}
                          {m.kind === "DOCUMENT" && (
                            <span className="inline-flex items-center gap-1">
                              <Icon name="doc" className="h-4 w-4" />
                              {t("card.billPdf")}
                            </span>
                          )}
                        </span>
                        <span lang={m.textLang} className="block">
                          {m.text}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming}
            className="flex min-h-14 items-center gap-2 rounded-2xl bg-road px-7 text-lg font-bold text-white hover:bg-road-dark disabled:opacity-50"
          >
            <Icon name="check" className="h-6 w-6" />
            {confirming ? "…" : t("card.confirm")}
          </button>
          <button type="button" onClick={onEdit} disabled={confirming} className="min-h-14 rounded-2xl border-2 border-line px-5 text-lg font-semibold hover:border-ink">
            {t("card.edit")}
          </button>
          <button type="button" onClick={onCancel} disabled={confirming} className="min-h-14 rounded-2xl px-5 text-lg font-semibold text-danger hover:bg-danger-tint">
            {t("card.cancel")}
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">{t("card.voiceHint")}</p>
      </div>
    </section>
  );
}
