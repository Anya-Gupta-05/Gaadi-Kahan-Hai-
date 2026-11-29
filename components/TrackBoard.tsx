"use client";

import { useState } from "react";
import { fmtDateTime, fmtDuration, fmtTime, fmtTons, ROLE_LABELS } from "@/lib/client/format";
import { useNow, useQueryParam } from "@/lib/client/hooks";
import { usePollingState } from "@/lib/client/StateProvider";
import { TRIP_STAGE_LABELS, type Message, type TripEvent, type TripStage, type TripView } from "@/lib/types";

const COLUMNS: { title: string; hi: string; stages: TripStage[] }[] = [
  { title: "Order", hi: "ऑर्डर", stages: ["ORDERED"] },
  { title: "Loading", hi: "लोडिंग", stages: ["LOADING"] },
  { title: "Billing", hi: "बिल", stages: ["BILL_PENDING", "BILLED"] },
  { title: "In transit", hi: "रास्ते में", stages: ["IN_TRANSIT"] },
  { title: "At site (weighbridge)", hi: "साइट / कांटा", stages: ["AT_WEIGHBRIDGE", "WEIGHED"] },
  { title: "Delivered", hi: "पहुँच गया", stages: ["DELIVERED"] },
];

/** When the trip entered its current stage (from its events). */
function stageSince(trip: TripView, events: TripEvent[]): string {
  const e = events.filter((x) => x.tripId === trip.id && x.toStage === trip.stage).at(-1);
  return e?.createdAt ?? trip.updatedAt;
}

export function TrackBoard() {
  const { data } = usePollingState();
  const now = useNow();
  const fromUrl = useQueryParam("trip");
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const openId = chosen === undefined ? fromUrl : chosen;

  if (!data) return <p className="text-stone-500">Loading…</p>;
  const openTrip = data.trips.find((t) => t.id === openId) ?? null;
  const cancelled = data.trips.filter((t) => t.stage === "CANCELLED");

  return (
    <div className="flex flex-col gap-4">
      {data.trips.length === 0 && (
        <p className="rounded-xl bg-white p-4 text-stone-600">No trips yet — speak an order on the Console. · अभी कोई ट्रिप नहीं।</p>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 2xl:grid-cols-6">
        {COLUMNS.map((col) => {
          const trips = data.trips.filter((t) => col.stages.includes(t.stage));
          return (
            <section key={col.title} aria-labelledby={`col-${col.title}`} className="flex flex-col gap-2 rounded-xl bg-stone-200/70 p-3">
              <h2 id={`col-${col.title}`} className="flex items-baseline justify-between font-bold">
                <span>
                  {col.hi} · {col.title}
                </span>
                <span className="rounded-full bg-white px-2 text-sm">{trips.length}</span>
              </h2>
              {trips.map((t) => (
                <TripCard key={t.id} trip={t} since={stageSince(t, data.events)} now={now} onOpen={() => setChosen(t.id)} />
              ))}
            </section>
          );
        })}
      </div>
      {cancelled.length > 0 && (
        <details className="rounded-xl bg-white p-3">
          <summary className="min-h-11 cursor-pointer font-semibold">Cancelled · रद्द ({cancelled.length})</summary>
          <ul className="mt-2 space-y-1">
            {cancelled.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setChosen(t.id)} className="min-h-11 underline">
                  {t.customerName} — {t.siteName} · {t.materialName} {fmtTons(t.quantityTons)}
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
  return (
    <button type="button" onClick={onOpen} className="flex w-full flex-col gap-1 rounded-xl border border-stone-300 bg-white p-3 text-left shadow-sm hover:border-emerald-600">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-bold">{trip.truckDisplay ?? "No truck yet"}</span>
        <span className="rounded-full bg-stone-100 px-2 text-sm">{TRIP_STAGE_LABELS[trip.stage].hi}</span>
      </span>
      {trip.driverName && <span className="text-sm text-stone-700">🧑‍✈️ {trip.driverName}</span>}
      <span>
        {trip.customerName} → {trip.siteName}
      </span>
      <span className="text-sm text-stone-600">
        {trip.materialName} · {fmtTons(trip.quantityTons)}
      </span>
      {trip.lastLocation && <span className="text-sm">📍 {trip.lastLocation}</span>}
      {trip.eta && <span className="text-sm">ETA {fmtTime(trip.eta)}</span>}
      <span className="text-xs text-stone-500">In stage: {now ? fmtDuration(now - Date.parse(since)) : "—"}</span>
    </button>
  );
}

type Entry = { at: string; key: string; who: string; text: string; tone: "event" | "out" | "in" };

function Timeline({ trip, events, messages, onClose }: { trip: TripView; events: TripEvent[]; messages: Message[]; onClose: () => void }) {
  const entries: Entry[] = [
    ...events.map(
      (e): Entry => ({
        at: e.createdAt,
        key: e.id,
        who: e.actor,
        text: e.toStage ? `${e.type.replaceAll("_", " ")}${e.fromStage ? `: ${e.fromStage} → ${e.toStage}` : ` → ${e.toStage}`}` : e.type.replaceAll("_", " "),
        tone: "event",
      }),
    ),
    ...messages.map(
      (m): Entry => ({
        at: m.createdAt,
        key: m.id,
        who: m.direction === "OUT" ? `→ ${ROLE_LABELS[m.contactRole].en}` : `${ROLE_LABELS[m.contactRole].en} replied`,
        text: `${m.kind === "VOICE_NOTE" ? "🔊 " : m.kind === "DOCUMENT" ? "📄 " : ""}${m.text}`,
        tone: m.direction === "OUT" ? "out" : "in",
      }),
    ),
  ].sort((a, b) => a.at.localeCompare(b.at) || (a.tone === "event" ? -1 : 1));

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="timeline-h" className="fixed inset-0 z-20 flex justify-end bg-black/30" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <h2 id="timeline-h" className="text-xl font-bold">
              {trip.truckDisplay ?? "Trip"} · {TRIP_STAGE_LABELS[trip.stage].hi} / {TRIP_STAGE_LABELS[trip.stage].en}
            </h2>
            <p className="text-stone-700">
              {trip.customerName} — {trip.siteName} · {trip.materialName} {fmtTons(trip.quantityTons)}
            </p>
            <p className="text-sm text-stone-600">
              Driver: {trip.driverName ?? "—"} · Receiver: {trip.repName} ({trip.repPhone})
            </p>
          </div>
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-stone-300 px-3" aria-label="Close timeline">
            ✕
          </button>
        </div>
        <ol className="mt-4 space-y-2 border-l-2 border-stone-200 pl-4">
          {entries.map((e) => (
            <li key={e.key} className={`rounded-lg p-2 ${e.tone === "event" ? "bg-stone-100" : e.tone === "out" ? "bg-sky-50" : "bg-emerald-50"}`}>
              <p className="text-xs text-stone-500">
                {fmtDateTime(e.at)} · {e.who}
              </p>
              <p>{e.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
