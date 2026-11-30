"use client";

import Link from "next/link";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";
import type { TripStage, TripView } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { Plate } from "./ui/Plate";

const STEPS: StringKey[] = ["steps.order", "steps.load", "steps.bill", "steps.dispatch"];
const OWNER_STAGES: TripStage[] = ["ORDERED", "LOADING", "BILL_PENDING", "BILLED"];

/** "MP 20 GA 3333" → "MP 20 3333": how owners actually say a truck number. */
export const spokenTruck = (display: string | null) => {
  if (!display) return "MP 20 3333";
  const p = display.split(/\s+/);
  return p.length === 4 ? `${p[0]} ${p[1]} ${p[3]}` : display;
};

const mm = (material: string) => material.match(/^\d+\s*mm/i)?.[0] ?? material;
/** "12 mm sariya" stays whole (so it is never read as gitti); gitti is said as "70 mm". */
const billMaterial = (material: string) => (/sariya/i.test(material) ? material : /cement/i.test(material) ? "cement" : mm(material));
/** A believable per-ton rate for the example: steel ~₹52,000, cement ~₹7,000, gitti ₹61. */
const sampleRate = (material: string) => (/sariya/i.test(material) ? "52 hazaar rupaye" : /cement/i.test(material) ? "7 hazaar rupaye" : "61 rupaye");

type Next = { step: number; key: StringKey; example: string; trip: TripView | null; approve?: boolean };

/** The trip the owner is working on (latest one still before dispatch) and what to say next. */
export function nextStep(trips: TripView[]): Next {
  const trip =
    trips
      .filter((t) => OWNER_STAGES.includes(t.stage))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;
  if (!trip) return { step: 0, key: "next.order", example: EXAMPLES.order, trip: null };
  const truck = spokenTruck(trip.truckDisplay);
  switch (trip.stage) {
    case "ORDERED":
      return { step: 1, key: "next.load", example: EXAMPLES.load, trip };
    case "LOADING":
      return { step: 2, key: "next.bill", example: `${truck}, ${billMaterial(trip.materialName)}, ${trip.quantityTons} ton, ${sampleRate(trip.materialName)}`, trip };
    case "BILL_PENDING":
      return { step: 2, key: "next.approve", example: `${truck} ka bill pass karo`, trip, approve: true };
    default:
      return { step: 3, key: "next.dispatch", example: `${truck} nikal gayi`, trip };
  }
}

/** Demo commands from CLAUDE.md section 18. They fill the box; they never submit. */
export const EXAMPLES = {
  order: "Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak",
  load: "MP 20 3333 pe load karo, Ramesh chalayega",
  bill: "MP 20 3333, 70 mm, 30 ton, 61 rupaye",
  dispatch: "MP 20 3333 nikal gayi",
  status: "MP 20 3333 kahan hai",
  combined: "Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh",
  steel: "Verma builders ka order, 12 mm sariya 10 ton, kal subah tak",
  cement: "Patel Infra Dewas site, cement 200 bori",
};

const MORE: { key: StringKey; text: string }[] = [
  { key: "examples.order", text: EXAMPLES.order },
  { key: "examples.load", text: EXAMPLES.load },
  { key: "examples.bill", text: EXAMPLES.bill },
  { key: "examples.dispatch", text: EXAMPLES.dispatch },
  { key: "examples.status", text: EXAMPLES.status },
  { key: "examples.combined", text: EXAMPLES.combined },
  { key: "examples.steel", text: EXAMPLES.steel },
  { key: "examples.cement", text: EXAMPLES.cement },
];

/** The four owner steps as a strip; the current one is highlighted. */
export function StepStrip({ current }: { current: number }) {
  const { t } = useLang();
  return (
    <ol aria-label={t("steps.label")} className="grid grid-cols-4 gap-1.5">
      {STEPS.map((k, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <li
            key={k}
            aria-current={now ? "step" : undefined}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-xs font-semibold sm:flex-row sm:justify-start sm:gap-2 sm:px-3 sm:text-base ${
              now ? "bg-road text-white" : done ? "bg-road-tint text-road-dark" : "bg-card text-faint"
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${now ? "bg-white text-road" : done ? "bg-road text-white" : "border border-line"}`}
            >
              {done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className="max-w-full truncate">{t(k)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Agla kadam": the one thing to say now, with a button that puts it in the command box. */
export function NextStepHint({ next, onUse }: { next: Next; onUse: (text: string) => void }) {
  const { t, lang } = useLang();
  const trip = next.trip;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-road">{t("next.title")}</span>
        <span className="font-semibold">{t(next.key)}</span>
        {trip && (
          <span className="flex items-center gap-2 text-sm text-muted">
            {trip.truckDisplay && <Plate display={trip.truckDisplay} size="sm" />}
            {t("next.for", { trip: lang === "hi" ? `${trip.customerNameHi} — ${trip.siteNameHi}` : `${trip.customerName} — ${trip.siteName}` })}
          </span>
        )}
      </div>
      {next.approve && <p className="text-sm text-muted">{t("next.approveHow")}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onUse(next.example)}
          className="flex min-h-11 items-center gap-2 rounded-xl border-2 border-dashed border-road bg-road-tint px-4 text-left font-semibold text-road-dark hover:border-solid"
        >
          <span>“{next.example}”</span>
          <span className="shrink-0 rounded-md bg-card px-2 py-0.5 text-xs">{t("next.try")}</span>
        </button>
        {next.approve && (
          <Link href="/bills" className="min-h-11 rounded-xl border-2 border-line px-4 leading-[2.4rem] font-semibold hover:border-ink">
            {t("next.openBills")}
          </Link>
        )}
      </div>
      <details className="group">
        <summary className="flex min-h-9 cursor-pointer items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
          <Icon name="chevron" className="h-4 w-4 transition-transform group-open:rotate-90" />
          {t("next.moreExamples")}
        </summary>
        <ul className="mt-2 flex flex-col gap-1.5">
          {MORE.map((e) => (
            <li key={e.text}>
              <button type="button" onClick={() => onUse(e.text)} className="flex min-h-10 w-full items-baseline gap-3 rounded-lg px-2 text-left hover:bg-surface">
                <span className="w-28 shrink-0 text-sm text-muted">{t(e.key)}</span>
                <span>{e.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
