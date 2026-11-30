/**
 * Message templates (CLAUDE.md section 11), in the owner's warm, direct tone
 * (see data/owner-style.json: "रमेश भाई, …", "नमस्ते अनिल जी, …").
 *
 * - Hindi text is Devanagari so browser TTS reads it naturally (section 9.3). Truck numbers,
 *   "mm" and contact names that only exist in Roman letters stay as they are.
 * - Driver messages are VOICE_NOTE; receiver rep / weighbridge / owner are TEXT; the bill to
 *   the customer main number is DOCUMENT.
 * Pure functions: callers pass resolved names; nothing here reads the database.
 */
import { formatRupees } from "../billing/calc";
import type { MessageKind, TextLang } from "../types";

export type Rendered = {
  text: string;
  textLang: TextLang;
  kind: MessageKind;
  documentUrl?: string | null;
  /** Owner alerts only: the same text in English and Hinglish, for the UI language switch. */
  textEn?: string;
  textHinglish?: string;
};

const hi = (text: string, kind: MessageKind = "TEXT"): Rendered => ({ text, textLang: "hi", kind });

// ── Formatting helpers ───────────────────────────────────────────────────────

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTHS_HI = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];

/** First word of a Devanagari name: "रमेश यादव" → "रमेश". */
export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** Tons without trailing zeros: 30 → "30", 30.2 → "30.2". */
export const tons = (n: number): string => String(Math.round(n * 1000) / 1000);

function istDate(iso: string) {
  const d = new Date(Date.parse(iso) + IST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}

/** "सुबह 9 बजे", "दोपहर 1:30 बजे", "शाम 6 बजे", "रात 9 बजे" (Asia/Kolkata). */
export function timeHi(iso: string): string {
  const { h, min } = istDate(iso);
  const part = h >= 4 && h < 12 ? "सुबह" : h >= 12 && h < 16 ? "दोपहर" : h >= 16 && h < 20 ? "शाम" : "रात";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${h12}${min ? `:${String(min).padStart(2, "0")}` : ""} बजे`;
}

/** "आज शाम 6 बजे", "कल सुबह 9 बजे", "परसों …", or "2 दिसंबर सुबह 9 बजे". */
export function whenHi(iso: string, nowIso: string): string {
  const a = istDate(iso);
  const b = istDate(nowIso);
  const days = Math.round((Date.UTC(a.y, a.m, a.d) - Date.UTC(b.y, b.m, b.d)) / 86_400_000);
  const day = days === 0 ? "आज" : days === 1 ? "कल" : days === 2 ? "परसों" : `${a.d} ${MONTHS_HI[a.m]}`;
  return `${day} ${timeHi(iso)}`;
}

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Hinglish for the owner's screen: "subah 9 baje", "dopahar 1:30 baje" (Asia/Kolkata). */
export function timeHinglish(iso: string): string {
  const { h, min } = istDate(iso);
  const part = h >= 4 && h < 12 ? "subah" : h >= 12 && h < 16 ? "dopahar" : h >= 16 && h < 20 ? "shaam" : "raat";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${h12}${min ? `:${String(min).padStart(2, "0")}` : ""} baje`;
}

/** "aaj shaam 6 baje", "kal subah 9 baje", "parson …", or "2 Dec subah 9 baje". */
export function whenHinglish(iso: string, nowIso: string): string {
  const a = istDate(iso);
  const b = istDate(nowIso);
  const days = Math.round((Date.UTC(a.y, a.m, a.d) - Date.UTC(b.y, b.m, b.d)) / 86_400_000);
  const day = days === 0 ? "aaj" : days === 1 ? "kal" : days === 2 ? "parson" : `${a.d} ${MONTHS_EN[a.m]}`;
  return `${day} ${timeHinglish(iso)}`;
}

/** English for cards: "30 Nov, 9:00 am". */
export function whenEn(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

// ── Templates ────────────────────────────────────────────────────────────────

type OrderInfo = { materialHi: string; quantityTons: number; customerHi: string; siteHi: string };

/** Receiver rep: order confirmed (stage ORDERED). */
export function orderConfirmationToRep(p: OrderInfo & { repName: string; expectedAt: string | null; now: string }): Rendered {
  const when = p.expectedAt ? ` माल ${whenHi(p.expectedAt, p.now)} तक पहुँच जाएगा।` : " गाड़ी निकलते ही बता देंगे।";
  return hi(`नमस्ते ${p.repName} जी, ${p.siteHi} साइट के लिए ${p.materialHi} ${tons(p.quantityTons)} टन का ऑर्डर लग गया है।${when}`);
}

/** Driver: load the truck (stage LOADING). */
export function loadingToDriver(p: OrderInfo & { driverHi: string; truck: string }): Rendered {
  return hi(
    `${firstName(p.driverHi)} भाई, ${p.truck} पर ${p.materialHi} ${tons(p.quantityTons)} टन लोड करवाओ। माल ${p.customerHi} की ${p.siteHi} साइट जाएगा।`,
    "VOICE_NOTE",
  );
}

/** Driver: dispatched — where to deliver and whom to meet (stage IN_TRANSIT). */
export function dispatchToDriver(p: { driverHi: string; customerHi: string; siteHi: string; address: string; repName: string; repPhone: string }): Rendered {
  return hi(
    `${firstName(p.driverHi)} भाई, माल ${p.customerHi} की ${p.siteHi} साइट पर देना है। पता: ${p.address}। वहाँ ${p.repName} जी मिलेंगे, नंबर ${p.repPhone}।`,
    "VOICE_NOTE",
  );
}

/** Receiver rep: truck has left, driver details and ETA (stage IN_TRANSIT). */
export function dispatchToRep(p: { repName: string; truck: string; driverHi: string; driverPhone: string; eta: string | null; now: string }): Rendered {
  const eta = p.eta ? ` पहुँचने का समय लगभग ${whenHi(p.eta, p.now)}।` : "";
  return hi(`नमस्ते ${p.repName} जी, गाड़ी ${p.truck} निकल गई है। ड्राइवर ${p.driverHi} (${p.driverPhone})।${eta}`);
}

/** Customer main number: the approved bill, with the PDF attached. */
export function billToCustomer(p: { invoiceNumber: string | null; total: number; documentUrl: string }): Rendered {
  const number = p.invoiceNumber ?? "(अप्रूव होने पर मिलेगा)";
  return { text: `नमस्ते, बिल नंबर ${number} — ${formatRupees(p.total, 0)}। बिल संलग्न है।`, textLang: "hi", kind: "DOCUMENT", documentUrl: p.documentUrl };
}

/** Receiver rep: toll crossed (Phase 6). */
export function tollUpdateToRep(p: { truck: string; tollHi: string; eta: string | null; now: string }): Rendered {
  const eta = p.eta ? ` ETA ${whenHi(p.eta, p.now)}।` : "";
  return hi(`गाड़ी ${p.truck} ${p.tollHi} टोल पार कर गई है।${eta}`);
}

/** Weighbridge arrival, three-way (stage AT_WEIGHBRIDGE). */
export function arrivalToOperator(p: { operatorNameHi: string; truck: string }): Rendered {
  return hi(`${firstName(p.operatorNameHi)} जी, ${p.truck} कांटे पर पहुँच गई है। नेट वज़न भेज दीजिए।`);
}
export function arrivalToRep(p: { repName: string; truck: string }): Rendered {
  return hi(`नमस्ते ${p.repName} जी, गाड़ी ${p.truck} कांटे पर पहुँच गई है। तौल के बाद साइट पर आएगी।`);
}
export function arrivalToDriver(p: { driverHi: string }): Rendered {
  return hi(`${firstName(p.driverHi)} भाई, कांटे पर वज़न करवाओ और पर्ची संभाल कर रखना।`, "VOICE_NOTE");
}

/** Weight reported (stage WEIGHED): receiver rep and driver. */
export function weightToRep(p: { repName: string; truck: string; weightTons: number }): Rendered {
  return hi(`नमस्ते ${p.repName} जी, गाड़ी ${p.truck} का नेट वज़न ${tons(p.weightTons)} टन आया है। माल उतरवा लीजिए।`);
}
export function weightToDriver(p: { driverHi: string; weightTons: number }): Rendered {
  return hi(`${firstName(p.driverHi)} भाई, नेट वज़न ${tons(p.weightTons)} टन आया है। अब साइट पर माल उतार दो।`, "VOICE_NOTE");
}

/** Driver: missed checkpoint (Phase 6). */
export function whereAreYouToDriver(p: { driverHi: string }): Rendered {
  return hi(`${firstName(p.driverHi)} भाई, गाड़ी अभी कहाँ पहुँची? एक बार बता दो।`, "VOICE_NOTE");
}

// ── Owner alerts (Owner Console "Alerts") ────────────────────────────────────

/** An owner alert: Devanagari text plus English and Hinglish for the UI language switch. */
const alert = (text: string, textEn: string, textHinglish: string): Rendered => ({ text, textLang: "hi", kind: "TEXT", textEn, textHinglish });

export function alertDispatchBlocked(p: { truck: string; tripHi: string; tripEn: string }): Rendered {
  return alert(
    `${p.truck} (${p.tripHi}) रवाना नहीं हुई — बिल अभी अप्रूव नहीं हुआ है।`,
    `${p.truck} (${p.tripEn}) was not dispatched — the bill is not approved yet.`,
    `${p.truck} (${p.tripEn}) ravana nahi hui — bill abhi approve nahi hua hai.`,
  );
}
export function alertDeliveryConfirmed(p: { truck: string; tripHi: string; tripEn: string; repName: string; repNameEn: string }): Rendered {
  return alert(
    `${p.tripHi}: ${p.truck} का माल पहुँच गया। ${p.repName} जी ने पुष्टि की।`,
    `${p.tripEn}: ${p.truck} delivered. Confirmed by ${p.repNameEn}.`,
    `${p.tripEn}: ${p.truck} ka maal pahunch gaya. ${p.repNameEn} ji ne confirm kiya.`,
  );
}
export function alertWeightMismatch(p: { truck: string; weightTons: number; billedTons: number }): Rendered {
  const diffKg = Math.round((p.weightTons - p.billedTons) * 1000);
  const more = diffKg > 0;
  const kg = Math.abs(diffKg);
  return alert(
    `${p.truck}: कांटे पर नेट वज़न ${tons(p.weightTons)} टन, बिल में ${tons(p.billedTons)} टन — ${kg} किलो ${more ? "ज़्यादा" : "कम"}।`,
    `${p.truck}: net weight at the weighbridge ${tons(p.weightTons)} t, billed ${tons(p.billedTons)} t — ${kg} kg ${more ? "more" : "less"}.`,
    `${p.truck}: kaante par net wazan ${tons(p.weightTons)} ton, bill mein ${tons(p.billedTons)} ton — ${kg} kilo ${more ? "zyada" : "kam"}.`,
  );
}
export function alertMissedCheckpoint(p: { truck: string; driverHi: string; driverEn?: string; lastLocation: string | null }): Rendered {
  const name = p.driverEn ?? p.driverHi;
  return alert(
    `${p.truck} (${p.driverHi}) से जवाब नहीं आया।${p.lastLocation ? ` आख़िरी जगह: ${p.lastLocation}।` : ""}`,
    `No reply from ${p.truck} (${name}).${p.lastLocation ? ` Last seen: ${p.lastLocation}.` : ""}`,
    `${p.truck} (${name}) se jawab nahi aaya.${p.lastLocation ? ` Aakhri jagah: ${p.lastLocation}.` : ""}`,
  );
}

// ── Replies inside a simulator chat (after the contact writes) ──────────────

export const reply = {
  weightRecorded: (p: { truck: string; weightTons: number }) => hi(`धन्यवाद, ${p.truck} का नेट वज़न ${tons(p.weightTons)} टन दर्ज हो गया।`),
  weightWrongStage: (p: { truck: string }) =>
    hi(`धन्यवाद। ${p.truck} अभी कांटे पर दर्ज नहीं है, इसलिए वज़न नहीं लिखा। गाड़ी पहुँचने पर दोबारा भेजिए।`),
  weightNotUnderstood: () => hi("माफ़ कीजिए, समझ नहीं आया। गाड़ी नंबर और नेट वज़न भेजिए, जैसे: MP 20 3333 net 30.2 ton"),
  askFullTruck: (p: { trucks: string[] }) => hi(`कौन सी गाड़ी? पूरा नंबर भेजिए: ${p.trucks.join(" या ")}`),
  noTruckHere: () => hi("इस कांटे पर अभी कोई गाड़ी दर्ज नहीं है। पूरा गाड़ी नंबर भेजिए।"),
  deliveryRecorded: (p: { truck: string }) => hi(`धन्यवाद, ${p.truck} का माल पहुँचने की पुष्टि दर्ज हो गई।`),
  deliveryWrongStage: (p: { truck: string }) =>
    hi(`धन्यवाद। ${p.truck} का कांटे का वज़न अभी नहीं आया है। वज़न के बाद माल मिलने की पुष्टि कीजिए।`),
  deliveryNotUnderstood: () => hi("माफ़ कीजिए, समझ नहीं आया। माल मिल जाए तो लिखिए: माल मिल गया"),
  noTripHere: () => hi("आपकी साइट के लिए अभी कोई गाड़ी रास्ते में नहीं है।"),
  locationNoted: (p: { placeHi: string }) => hi(`ठीक है, ${p.placeHi} — नोट कर लिया। ध्यान से चलाना।`),
};
