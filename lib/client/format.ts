/**
 * Display formatting for the browser. Times always use Intl en-IN in Asia/Kolkata, and are only
 * rendered from client-fetched data, so server and client HTML never differ.
 */
export { formatRupees } from "../billing/calc";

const TZ = "Asia/Kolkata";
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const fmtTime = (iso: string | null | undefined): string => (iso ? timeFmt.format(new Date(iso)) : "—");
export const fmtDateTime = (iso: string | null | undefined): string => (iso ? dateTimeFmt.format(new Date(iso)) : "—");

export const fmtTons = (n: number): string => `${Math.round(n * 1000) / 1000} t`;
