"use client";

import Link from "next/link";
import { useState } from "react";
import { fmtDateTime, fmtTime, fmtTons } from "@/lib/client/format";
import { useNow, useQueryParam } from "@/lib/client/hooks";
import { usePollingState } from "@/lib/client/StateProvider";
import { useLang } from "@/lib/i18n";
import type { StringKey } from "@/lib/i18n/strings";
import { TRIP_STAGE_LABELS, type Message, type TripEvent, type TripStage, type TripView } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { EmptyState } from "./ui/PageTitle";
import { Plate } from "./ui/Plate";
import { StageBadge } from "./ui/Stage";

const COLUMNS: { key: StringKey; stages: TripStage[]; tone: string }[] = [
  { key: "track.col.order", stages: ["ORDERED"], tone: "border-t-truck" },
  { key: "track.col.loading", stages: ["LOADING"], tone: "border-t-truck" },
  { key: "track.col.billing", stages: ["BILL_PENDING", "BILLED"], tone: "border-t-truck" },
  { key: "track.col.transit", stages: ["IN_TRANSIT"], tone: "border-t-road" },
  { key: "track.col.site", stages: ["AT_WEIGHBRIDGE", "WEIGHED"], tone: "border-t-road" },
  { key: "track.col.delivered", stages: ["DELIVERED"], tone: "border-t-road-dark" },
];

/** When the trip entered its current stage (from its events). */
function stageSince(trip: TripView, events: TripEvent[]): string {
  const e = events.filter((x) => x.tripId === trip.id && x.toStage === trip.stage).at(-1);
  return e?.createdAt ?? trip.updatedAt;
}

/** "abhi", "5 min", "1 ghanta 20 min" in the UI language. */
function useDuration() {
  const { t } = useLang();
  return (ms: number) => {
    if (!Number.isFinite(ms) || ms < 60_000) return t("dur.now");
    const min = Math.floor(ms / 60_000);
    if (min < 60) return t("dur.min", { m: min });
    const h = Math.floor(min / 60);
    return min % 60 ? t("dur.hmin", { h, m: min % 60 }) : t("dur.h", { h });
  };
}

export function TrackBoard() {
  const { data } = usePollingState();
  const { t } = useLang();
  const now = useNow();
  const fromUrl = useQueryParam("trip");
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const openId = chosen === undefined ? fromUrl : chosen;

  if (!data) return <p className="text-muted">{t("common.loading")}</p>;
  const openTrip = data.trips.find((x) => x.id === openId) ?? null;
  const cancelled = data.trips.filter((x) => x.stage === "CANCELLED");
  const live = data.trips.filter((x) => x.stage !== "CANCELLED");

  return (
    <div className="flex flex-col gap-4">
      {live.length === 0 ? (
        <EmptyState
          title={t("track.emptyTitle")}
          body={t("track.emptyBody")}
          action={
            <Link href="/" className="flex min-h-12 items-center rounded-xl bg-road px-5 font-semibold text-white hover:bg-road-dark">
              {t("track.goConsole")}
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {COLUMNS.map((col) => {
            const trips = live.filter((x) => col.stages.includes(x.stage));
            return (
              <section key={col.key} aria-label={t(col.key)} className={`flex flex-col gap-2 rounded-2xl border-t-4 bg-card/60 p-2.5 ${col.tone}`}>
                <h2 className="flex items-center justify-between px-1 font-display text-lg font-bold">
                  {t(col.key)}
                  <span className={`rounded-full px-2 text-sm ${trips.length ? "bg-ink text-white" : "bg-surface text-faint"}`}>{trips.length}</span>
                </h2>
                {trips.map((x) => (
                  <TripCard key={x.id} trip={x} since={stageSince(x, data.events)} now={now} onOpen={() => setChosen(x.id)} />
                ))}
              </section>
            );
          })}
        </div>
      )}
      {cancelled.length > 0 && (
        <details className="rounded-2xl border border-line bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("track.cancelled", { n: cancelled.length })}</summary>
          <ul className="space-y-1 pb-3">
            {cancelled.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => setChosen(x.id)} className="min-h-11 text-left underline">
                  {x.customerName} — {x.siteName} · {x.materialName} {fmtTons(x.quantityTons)}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {openTrip && (
        <Timeline
          trip={openTrip}
          events={data.events.filter((e) => e.tripId === openTrip.id)}
          messages={data.messages.filter((m) => m.tripId === openTrip.id)}
          onClose={() => setChosen(null)}
        />
      )}
    </div>
  );
}

function TripCard({ trip, since, now, onOpen }: { trip: TripView; since: string; now: number; onOpen: () => void }) {
  const { t, lang } = useLang();
  const dur = useDuration();
  return (
    <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1.5 rounded-xl border border-line bg-card p-3 text-left shadow-sm hover:border-road">
      <Plate display={trip.truckDisplay} />
      <span className="font-semibold">{lang === "hi" ? `${trip.customerNameHi} → ${trip.siteNameHi}` : `${trip.customerName} → ${trip.siteName}`}</span>
      <span className="text-sm text-muted">
        {trip.materialName} · {fmtTons(trip.quantityTons)}
        {trip.driverName && ` · ${trip.driverName}`}
      </span>
      {trip.lastLocation && (
        <span className="flex items-center gap-1 text-sm">
          <Icon name="pin" className="h-4 w-4 text-road" />
          {trip.lastLocation}
        </span>
      )}
      {trip.eta && <span className="text-sm font-semibold text-road-dark">{t("track.eta", { t: fmtTime(trip.eta) })}</span>}
      <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1">
        <StageBadge stage={trip.stage} />
        <span className="text-xs text-faint">{now ? t("track.inStage", { d: dur(now - Date.parse(since)) }) : ""}</span>
      </span>
    </button>
  );
}

type Entry = { at: string; key: string; who: string; text: string; tone: "event" | "out" | "in"; lang?: string };

function Timeline({ trip, events, messages, onClose }: { trip: TripView; events: TripEvent[]; messages: Message[]; onClose: () => void }) {
  const { t, tr, lang } = useLang();
  const stageText = (s: TripStage | null) => (s ? tr(TRIP_STAGE_LABELS[s]) : "");
  const entries: Entry[] = [
    ...events.map(
      (e): Entry => ({
        at: e.createdAt,
        key: e.id,
        who: e.actor,
        text: e.toStage ? `${t("track.stageChanged")}: ${e.fromStage ? `${stageText(e.fromStage)} → ` : ""}${stageText(e.toStage)}` : e.type.replaceAll("_", " ").toLowerCase(),
        tone: "event",
      }),
    ),
    ...messages.map(
      (m): Entry => ({
        at: m.createdAt,
        key: m.id,
        who: m.direction === "OUT" ? t("track.sentTo", { role: t(`role.${m.contactRole}`) }) : t("track.replyFrom", { role: t(`role.${m.contactRole}`) }),
        text: m.contactRole === "OWNER" ? (lang === "hi" ? m.text : lang === "en" ? (m.textEn ?? m.text) : (m.textHinglish ?? m.textEn ?? m.text)) : m.text,
        tone: m.direction === "OUT" ? "out" : "in",
        lang: m.textLang,
      }),
    ),
  ].sort((a, b) => a.at.localeCompare(b.at) || (a.tone === "event" ? -1 : 1));

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="timeline-h" className="fixed inset-0 z-30 flex justify-end bg-ink/40" onClick={onClose}>
      <div className="flex h-full w-full max-w-xl flex-col bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-line p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Plate display={trip.truckDisplay} size="lg" />
              <StageBadge stage={trip.stage} />
            </div>
            <h2 id="timeline-h" className="font-display text-xl font-bold">
              {lang === "hi" ? `${trip.customerNameHi} — ${trip.siteNameHi}` : `${trip.customerName} — ${trip.siteName}`}
            </h2>
            <p className="text-muted">
              {trip.materialName} · {fmtTons(trip.quantityTons)}
            </p>
            <p className="text-sm text-muted">
              {t("track.driver")}: {trip.driverName ?? "—"} · {t("track.receiver")}: {trip.repName} ({trip.repPhone})
            </p>
          </div>
          <button type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface" aria-label={t("common.close")}>
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <h3 className="mb-3 font-semibold text-muted">{t("track.history")}</h3>
          <ol className="relative space-y-3 border-l-2 border-line pl-5">
            {entries.map((e) => (
              <li key={e.key} className="relative">
                <span
                  className={`absolute top-1.5 -left-[1.6rem] h-3 w-3 rounded-full ring-4 ring-card ${e.tone === "event" ? "bg-ink" : e.tone === "out" ? "bg-road" : "bg-truck"}`}
                />
                <p className="text-xs text-faint">
                  {fmtDateTime(e.at)} · {e.who}
                </p>
                <p lang={e.lang} className={e.tone === "event" ? "font-semibold" : ""}>
                  {e.text}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
