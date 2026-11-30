"use client";

import { useLang } from "@/lib/i18n";
import { TRIP_STAGE_LABELS, type TripStage } from "@/lib/types";

/**
 * Colour says who has to act: yellow = the owner or munim must do the next step,
 * green tint = the truck is moving on its own, solid green = done.
 */
const TONE: Record<TripStage, string> = {
  ORDERED: "bg-truck-tint text-truck-ink",
  LOADING: "bg-truck-tint text-truck-ink",
  BILL_PENDING: "bg-truck-tint text-truck-ink",
  BILLED: "bg-truck-tint text-truck-ink",
  IN_TRANSIT: "bg-road-tint text-road-dark",
  AT_WEIGHBRIDGE: "bg-road-tint text-road-dark",
  WEIGHED: "bg-road-tint text-road-dark",
  DELIVERED: "bg-road text-white",
  CANCELLED: "bg-danger-tint text-danger",
};

export function StageBadge({ stage }: { stage: TripStage }) {
  const { tr } = useLang();
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-sm font-semibold ${TONE[stage]}`}>{tr(TRIP_STAGE_LABELS[stage])}</span>;
}

/** Owner steps done for a trip: 1 order, 2 load, 3 bill approved, 4 dispatched. */
export function stepsDone(stage: TripStage): number {
  switch (stage) {
    case "ORDERED":
      return 1;
    case "LOADING":
    case "BILL_PENDING":
      return 2;
    case "BILLED":
      return 3;
    case "CANCELLED":
      return 0;
    default:
      return 4;
  }
}

/** Four small bars showing how far the owner's part of the trip has come. */
export function StepBars({ stage }: { stage: TripStage }) {
  const done = stepsDone(stage);
  return (
    <span className="inline-flex gap-1" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`h-1.5 w-4 rounded-full ${i <= done ? "bg-road" : "bg-line"}`} />
      ))}
    </span>
  );
}
