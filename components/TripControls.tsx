"use client";

import { useState } from "react";
import { postJson } from "@/lib/client/api";
import { chatKey } from "@/lib/client/chats";
import { fmtTime } from "@/lib/client/format";
import { useLang } from "@/lib/i18n";
import type { TripActionResult, TripView } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { Plate } from "./ui/Plate";

/**
 * Simulator per-trip controls (section 14.4 / 15): for trucks on the road, "Next toll crossing",
 * "Arrive at weighbridge" and "Auto-run trip" (driven by /api/tick, can be stopped); for trucks at
 * the weighbridge or weighed, a shortcut to the chat that moves them on.
 */
export function TripControls({ trips, onChanged, onOpenChat }: { trips: TripView[]; onChanged: () => void; onOpenChat: (key: string) => void }) {
  const { t, lang, pick } = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = trips.filter((x) => x.stage === "IN_TRANSIT" || x.stage === "AT_WEIGHBRIDGE" || x.stage === "WEIGHED");

  async function act(trip: TripView, path: string, body: unknown = {}) {
    setBusy(`${trip.id}:${path}`);
    setError(null);
    const res = await postJson<TripActionResult>(`/api/trips/${trip.id}/${path}`, body);
    if (!res.ok) setError(pick(res.error.messageHi ?? res.error.message, res.error.message, res.error.messageHinglish));
    setBusy(null);
    onChanged();
  }

  return (
    <details open className="group rounded-2xl border border-line bg-card shadow-sm">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-display text-lg font-bold text-slate">
        <Icon name="chevron" className="h-4 w-4 text-muted transition-transform group-open:rotate-90" />
        <Icon name="truck" className="h-5 w-5 text-road" />
        {t("sim.title")}
        <span className="ml-1 hidden text-sm font-normal text-muted sm:inline">— {t("sim.hint")}</span>
      </summary>
      <div className="flex flex-col gap-2 px-4 pb-3">
        {error && (
          <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        {shown.length === 0 && <p className="text-sm text-muted">{t("sim.none")}</p>}
        {shown.map((trip) => {
          const done = trip.tolls.filter((x) => x.crossedAt).length;
          const next = trip.tolls.find((x) => !x.crossedAt);
          const place = trip.lastLocation ?? "—";
          const isBusy = (p: string) => busy === `${trip.id}:${p}`;
          return (
            <div key={trip.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-card px-3 py-2">
              <Plate display={trip.truckDisplay} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{lang === "hi" ? `${trip.customerNameHi} — ${trip.siteNameHi}` : `${trip.customerName} — ${trip.siteName}`}</p>
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                  <span>{t("sim.at", { place })}</span>
                  {trip.stage === "IN_TRANSIT" && trip.tolls.length > 0 && (
                    <span className="flex items-center gap-1" aria-label={t("sim.tolls", { done, n: trip.tolls.length })}>
                      {trip.tolls.map((x) => (
                        <span key={x.name} title={x.name} className={`h-2.5 w-2.5 rounded-full ${x.crossedAt ? "bg-road" : "border border-line bg-card"}`} />
                      ))}
                      <span className="ml-1">{t("sim.tolls", { done, n: trip.tolls.length })}</span>
                    </span>
                  )}
                  {trip.autoRun && <span className="font-semibold text-road-dark">{next ? t("sim.autoRunning", { time: fmtTime(next.expectedAt) }) : t("sim.autoArriving")}</span>}
                </p>
              </div>
              {trip.stage === "IN_TRANSIT" && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!next || trip.autoRun || isBusy("toll")}
                    onClick={() => act(trip, "toll")}
                    className="min-h-10 rounded-xl border-2 border-road px-3 text-sm font-semibold text-road-dark hover:bg-road-tint disabled:opacity-40"
                  >
                    {next ? t("sim.nextToll", { name: lang === "hi" ? next.nameHi : next.name }) : t("sim.noToll")}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy("arrive")}
                    onClick={() => act(trip, "arrive")}
                    className="min-h-10 rounded-xl bg-road px-3 text-sm font-semibold text-white hover:bg-road-dark disabled:opacity-40"
                  >
                    {t("sim.arrive")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={trip.autoRun}
                    disabled={isBusy("autorun")}
                    onClick={() => act(trip, "autorun", { on: !trip.autoRun })}
                    className={`min-h-10 rounded-xl px-3 text-sm font-semibold disabled:opacity-40 ${trip.autoRun ? "bg-danger text-white" : "border-2 border-line hover:border-ink"}`}
                  >
                    {trip.autoRun ? t("sim.stop") : t("sim.autoRun")}
                  </button>
                </div>
              )}
              {trip.stage === "AT_WEIGHBRIDGE" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-truck-ink">{t("sim.atKanta", { kanta: trip.weighbridgeName ?? "—" })}</span>
                  {trip.weighbridgeId && (
                    <button type="button" onClick={() => onOpenChat(chatKey({ role: "WEIGHBRIDGE", id: trip.weighbridgeId! }))} className="min-h-10 rounded-xl bg-truck px-3 text-sm font-semibold text-truck-ink">
                      {t("sim.openKanta")}
                    </button>
                  )}
                </div>
              )}
              {trip.stage === "WEIGHED" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-road-dark">{t("sim.weighed")}</span>
                  <button type="button" onClick={() => onOpenChat(chatKey({ role: "RECEIVER_REP", id: trip.siteId }))} className="min-h-10 rounded-xl bg-road px-3 text-sm font-semibold text-white">
                    {t("sim.openReceiver")}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}
