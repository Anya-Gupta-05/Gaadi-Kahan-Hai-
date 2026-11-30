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
import { toRoman } from "../parser/translit";
import type { MessageKind, TextLang } from "../types";

export type Rendered = {
  text: string;
  textLang: TextLang;
  kind: MessageKind;
  documentUrl?: string | null;
  /** The same text in English and Hinglish, for the owner's screens in that UI language. */
  textEn?: string;
  textHinglish?: string;
};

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
//
// Every message is sent in Hindi (what the contact receives) and also carries English and Hinglish
// versions, so the owner's screens (trip timeline) show it in the selected UI language. English
// names come from `en`; when a caller has none, the Devanagari name is spelled in Roman.

/** English names for the English/Hinglish versions. */
export type EnNames = { driver?: string; customer?: string; site?: string; material?: string; rep?: string; operator?: string; toll?: string };

const roman = (nameHi: string, en?: string) => en ?? toRoman(nameHi);
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const tri = (text: string, textEn: string, textHinglish: string, kind: MessageKind = "TEXT"): Rendered => ({ text, textLang: "hi", kind, textEn, textHinglish });

type OrderInfo = { materialHi: string; quantityTons: number; customerHi: string; siteHi: string; en?: EnNames };

/** Receiver rep: order confirmed (stage ORDERED). */
export function orderConfirmationToRep(p: OrderInfo & { repName: string; expectedAt: string | null; now: string }): Rendered {
  const when = p.expectedAt ? ` माल ${whenHi(p.expectedAt, p.now)} तक पहुँच जाएगा।` : " गाड़ी निकलते ही बता देंगे।";
  const rep = roman(p.repName, p.en?.rep);
  const site = roman(p.siteHi, p.en?.site);
  const material = roman(p.materialHi, p.en?.material);
  return tri(
    `नमस्ते ${p.repName} जी, ${p.siteHi} साइट के लिए ${p.materialHi} ${tons(p.quantityTons)} टन का ऑर्डर लग गया है।${when}`,
    `Hello ${rep}, an order for ${tons(p.quantityTons)} t of ${material} is placed for the ${site} site.${p.expectedAt ? ` It will arrive by ${whenEn(p.expectedAt)}.` : " We will tell you when the truck leaves."}`,
    `Namaste ${rep} ji, ${site} site ke liye ${material} ${tons(p.quantityTons)} ton ka order lag gaya hai.${p.expectedAt ? ` Maal ${whenHinglish(p.expectedAt, p.now)} tak pahunch jaayega.` : " Gaadi nikalte hi bata denge."}`,
  );
}

/** Driver: load the truck (stage LOADING). */
export function loadingToDriver(p: OrderInfo & { driverHi: string; truck: string }): Rendered {
  const d = first(roman(p.driverHi, p.en?.driver));
  const material = roman(p.materialHi, p.en?.material);
  const customer = roman(p.customerHi, p.en?.customer);
  const site = roman(p.siteHi, p.en?.site);
  return tri(
    `${firstName(p.driverHi)} भाई, ${p.truck} पर ${p.materialHi} ${tons(p.quantityTons)} टन लोड करवाओ। माल ${p.customerHi} की ${p.siteHi} साइट जाएगा।`,
    `${d}, load ${tons(p.quantityTons)} t of ${material} on ${p.truck}. It goes to ${customer}'s ${site} site.`,
    `${d} bhai, ${p.truck} par ${material} ${tons(p.quantityTons)} ton load karwao. Maal ${customer} ki ${site} site jaayega.`,
    "VOICE_NOTE",
  );
}

/** Driver: dispatched — where to deliver and whom to meet (stage IN_TRANSIT). */
export function dispatchToDriver(p: { driverHi: string; customerHi: string; siteHi: string; address: string; repName: string; repPhone: string; en?: EnNames }): Rendered {
  const d = first(roman(p.driverHi, p.en?.driver));
  const customer = roman(p.customerHi, p.en?.customer);
  const site = roman(p.siteHi, p.en?.site);
  const rep = roman(p.repName, p.en?.rep);
  return tri(
    `${firstName(p.driverHi)} भाई, माल ${p.customerHi} की ${p.siteHi} साइट पर देना है। पता: ${p.address}। वहाँ ${p.repName} जी मिलेंगे, नंबर ${p.repPhone}।`,
    `${d}, deliver to ${customer}'s ${site} site. Address: ${p.address}. Meet ${rep} there, number ${p.repPhone}.`,
    `${d} bhai, maal ${customer} ki ${site} site par dena hai. Pata: ${p.address}. Wahan ${rep} ji milenge, number ${p.repPhone}.`,
    "VOICE_NOTE",
  );
}

/** Receiver rep: truck has left, driver details and ETA (stage IN_TRANSIT). */
export function dispatchToRep(p: { repName: string; truck: string; driverHi: string; driverPhone: string; eta: string | null; now: string; en?: EnNames }): Rendered {
  const eta = p.eta ? ` पहुँचने का समय लगभग ${whenHi(p.eta, p.now)}।` : "";
  const rep = roman(p.repName, p.en?.rep);
  const driver = roman(p.driverHi, p.en?.driver);
  return tri(
    `नमस्ते ${p.repName} जी, गाड़ी ${p.truck} निकल गई है। ड्राइवर ${p.driverHi} (${p.driverPhone})।${eta}`,
    `Hello ${rep}, truck ${p.truck} has left. Driver ${driver} (${p.driverPhone}).${p.eta ? ` Expected around ${whenEn(p.eta)}.` : ""}`,
    `Namaste ${rep} ji, gaadi ${p.truck} nikal gayi hai. Driver ${driver} (${p.driverPhone}).${p.eta ? ` Pahunchne ka samay lagbhag ${whenHinglish(p.eta, p.now)}.` : ""}`,
  );
}

/** Customer main number: the approved bill, with the PDF attached. */
export function billToCustomer(p: { invoiceNumber: string | null; total: number; documentUrl: string }): Rendered {
  const total = formatRupees(p.total, 0);
  return {
    ...tri(
      `नमस्ते, बिल नंबर ${p.invoiceNumber ?? "(अप्रूव होने पर मिलेगा)"} — ${total}। बिल संलग्न है।`,
      `Hello, bill no. ${p.invoiceNumber ?? "(given on approval)"} — ${total}. The bill is attached.`,
      `Namaste, bill number ${p.invoiceNumber ?? "(approve hone par milega)"} — ${total}. Bill saath mein hai.`,
      "DOCUMENT",
    ),
    documentUrl: p.documentUrl,
  };
}

/** Receiver rep: toll crossed. */
export function tollUpdateToRep(p: { truck: string; tollHi: string; eta: string | null; now: string; en?: EnNames }): Rendered {
  const eta = p.eta ? ` ETA ${whenHi(p.eta, p.now)}।` : "";
  const toll = roman(p.tollHi, p.en?.toll);
  return tri(
    `गाड़ी ${p.truck} ${p.tollHi} टोल पार कर गई है।${eta}`,
    `Truck ${p.truck} has crossed the ${toll} toll.${p.eta ? ` ETA ${whenEn(p.eta)}.` : ""}`,
    `Gaadi ${p.truck} ${toll} toll paar kar gayi hai.${p.eta ? ` ETA ${whenHinglish(p.eta, p.now)}.` : ""}`,
  );
}

/** Weighbridge arrival, three-way (stage AT_WEIGHBRIDGE). */
export function arrivalToOperator(p: { operatorNameHi: string; truck: string; en?: EnNames }): Rendered {
  const op = first(roman(p.operatorNameHi, p.en?.operator));
  return tri(
    `${firstName(p.operatorNameHi)} जी, ${p.truck} कांटे पर पहुँच गई है। नेट वज़न भेज दीजिए।`,
    `${op}, ${p.truck} has reached the weighbridge. Please send the net weight.`,
    `${op} ji, ${p.truck} kaante par pahunch gayi hai. Net wazan bhej dijiye.`,
  );
}
export function arrivalToRep(p: { repName: string; truck: string; en?: EnNames }): Rendered {
  const rep = roman(p.repName, p.en?.rep);
  return tri(
    `नमस्ते ${p.repName} जी, गाड़ी ${p.truck} कांटे पर पहुँच गई है। तौल के बाद साइट पर आएगी।`,
    `Hello ${rep}, truck ${p.truck} has reached the weighbridge. It will come to the site after weighing.`,
    `Namaste ${rep} ji, gaadi ${p.truck} kaante par pahunch gayi hai. Taul ke baad site par aayegi.`,
  );
}
export function arrivalToDriver(p: { driverHi: string; en?: EnNames }): Rendered {
  const d = first(roman(p.driverHi, p.en?.driver));
  return tri(
    `${firstName(p.driverHi)} भाई, कांटे पर वज़न करवाओ और पर्ची संभाल कर रखना।`,
    `${d}, get the truck weighed and keep the weighbridge slip safe.`,
    `${d} bhai, kaante par wazan karwao aur parchi sambhaal kar rakhna.`,
    "VOICE_NOTE",
  );
}

/** Weight reported (stage WEIGHED): receiver rep and driver. */
export function weightToRep(p: { repName: string; truck: string; weightTons: number; en?: EnNames }): Rendered {
  const rep = roman(p.repName, p.en?.rep);
  return tri(
    `नमस्ते ${p.repName} जी, गाड़ी ${p.truck} का नेट वज़न ${tons(p.weightTons)} टन आया है। माल उतरवा लीजिए।`,
    `Hello ${rep}, the net weight of truck ${p.truck} is ${tons(p.weightTons)} t. Please get it unloaded.`,
    `Namaste ${rep} ji, gaadi ${p.truck} ka net wazan ${tons(p.weightTons)} ton aaya hai. Maal utarwa lijiye.`,
  );
}
export function weightToDriver(p: { driverHi: string; weightTons: number; en?: EnNames }): Rendered {
  const d = first(roman(p.driverHi, p.en?.driver));
  return tri(
    `${firstName(p.driverHi)} भाई, नेट वज़न ${tons(p.weightTons)} टन आया है। अब साइट पर माल उतार दो।`,
    `${d}, the net weight is ${tons(p.weightTons)} t. Now unload at the site.`,
    `${d} bhai, net wazan ${tons(p.weightTons)} ton aaya hai. Ab site par maal utaar do.`,
    "VOICE_NOTE",
  );
}

/** Driver: missed checkpoint. */
export function whereAreYouToDriver(p: { driverHi: string; en?: EnNames }): Rendered {
  const d = first(roman(p.driverHi, p.en?.driver));
  return tri(
    `${firstName(p.driverHi)} भाई, गाड़ी अभी कहाँ पहुँची? एक बार बता दो।`,
    `${d}, where has the truck reached? Please let me know.`,
    `${d} bhai, gaadi abhi kahan pahunchi? Ek baar bata do.`,
    "VOICE_NOTE",
  );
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
  weightRecorded: (p: { truck: string; weightTons: number }) =>
    tri(`धन्यवाद, ${p.truck} का नेट वज़न ${tons(p.weightTons)} टन दर्ज हो गया।`, `Thanks, net weight ${tons(p.weightTons)} t for ${p.truck} is recorded.`, `Dhanyavaad, ${p.truck} ka net wazan ${tons(p.weightTons)} ton darj ho gaya.`),
  weightWrongStage: (p: { truck: string }) =>
    tri(
      `धन्यवाद। ${p.truck} अभी कांटे पर दर्ज नहीं है, इसलिए वज़न नहीं लिखा। गाड़ी पहुँचने पर दोबारा भेजिए।`,
      `Thanks. ${p.truck} is not at the weighbridge yet, so the weight was not recorded. Send it again when the truck arrives.`,
      `Dhanyavaad. ${p.truck} abhi kaante par darj nahi hai, isliye wazan nahi likha. Gaadi pahunchne par dobara bhejiye.`,
    ),
  weightNotUnderstood: () =>
    tri(
      "माफ़ कीजिए, समझ नहीं आया। गाड़ी नंबर और नेट वज़न भेजिए, जैसे: MP 20 3333 net 30.2 ton",
      "Sorry, I did not understand. Send the truck number and net weight, e.g.: MP 20 3333 net 30.2 ton",
      "Maaf kijiye, samajh nahi aaya. Gaadi number aur net wazan bhejiye, jaise: MP 20 3333 net 30.2 ton",
    ),
  askFullTruck: (p: { trucks: string[] }) =>
    tri(`कौन सी गाड़ी? पूरा नंबर भेजिए: ${p.trucks.join(" या ")}`, `Which truck? Send the full number: ${p.trucks.join(" or ")}`, `Kaun si gaadi? Poora number bhejiye: ${p.trucks.join(" ya ")}`),
  noTruckHere: () =>
    tri("इस कांटे पर अभी कोई गाड़ी दर्ज नहीं है। पूरा गाड़ी नंबर भेजिए।", "No truck is recorded at this weighbridge. Send the full truck number.", "Is kaante par abhi koi gaadi darj nahi hai. Poora gaadi number bhejiye."),
  deliveryRecorded: (p: { truck: string }) =>
    tri(`धन्यवाद, ${p.truck} का माल पहुँचने की पुष्टि दर्ज हो गई।`, `Thanks, delivery of ${p.truck} is confirmed.`, `Dhanyavaad, ${p.truck} ka maal pahunchne ki pushti darj ho gayi.`),
  deliveryWrongStage: (p: { truck: string }) =>
    tri(
      `धन्यवाद। ${p.truck} का कांटे का वज़न अभी नहीं आया है। वज़न के बाद माल मिलने की पुष्टि कीजिए।`,
      `Thanks. The weighbridge weight for ${p.truck} has not come yet. Confirm delivery after weighing.`,
      `Dhanyavaad. ${p.truck} ka kaante ka wazan abhi nahi aaya hai. Wazan ke baad maal milne ki pushti kijiye.`,
    ),
  deliveryNotUnderstood: () =>
    tri("माफ़ कीजिए, समझ नहीं आया। माल मिल जाए तो लिखिए: माल मिल गया", "Sorry, I did not understand. When the goods arrive, write: maal mil gaya", "Maaf kijiye, samajh nahi aaya. Maal mil jaaye to likhiye: maal mil gaya"),
  noTripHere: () => tri("आपकी साइट के लिए अभी कोई गाड़ी रास्ते में नहीं है।", "No truck is on the way to your site right now.", "Aapki site ke liye abhi koi gaadi raaste mein nahi hai."),
  locationNoted: (p: { placeHi: string; place?: string }) =>
    tri(`ठीक है, ${p.placeHi} — नोट कर लिया। ध्यान से चलाना।`, `OK, ${roman(p.placeHi, p.place)} — noted. Drive safely.`, `Theek hai, ${roman(p.placeHi, p.place)} — note kar liya. Dhyaan se chalana.`),
};
