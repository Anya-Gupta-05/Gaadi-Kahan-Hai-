/**
 * Display formatting for the browser. Times always use Intl en-IN in Asia/Kolkata, and are only
 * rendered from client-fetched data, so server and client HTML never differ.
 */
import type { ContactRole, TripStage } from "../types";
import { TRIP_STAGE_LABELS } from "../types";

export { formatRupees } from "../billing/calc";

const TZ = "Asia/Kolkata";
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const fmtTime = (iso: string | null | undefined): string => (iso ? timeFmt.format(new Date(iso)) : "—");
export const fmtDateTime = (iso: string | null | undefined): string => (iso ? dateTimeFmt.format(new Date(iso)) : "—");

/** "just now", "5 min", "1 h 20 min". */
export function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

export const fmtTons = (n: number): string => `${Math.round(n * 1000) / 1000} t`;

export const stageLabel = (s: TripStage) => TRIP_STAGE_LABELS[s];

export const ROLE_LABELS: Record<ContactRole, { en: string; hi: string }> = {
  DRIVER: { en: "Driver", hi: "ड्राइवर" },
  RECEIVER_REP: { en: "Receiver rep", hi: "साइट रिसीवर" },
  WEIGHBRIDGE: { en: "Weighbridge", hi: "कांटा" },
  CUSTOMER_MAIN: { en: "Customer main no.", hi: "ग्राहक मुख्य नंबर" },
  OWNER: { en: "Owner", hi: "सेठ जी" },
};
