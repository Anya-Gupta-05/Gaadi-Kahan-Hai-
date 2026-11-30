/**
 * Adding a customer or site in India's main languages (lib/parser/scripts.ts + lib/parser/languages.ts).
 * The same customer is said in each language: name, main number, GST, receiver, "their number", sites.
 * Names come back in Roman and Devanagari (both marked as guessed); numbers are exact.
 */
import { describe, expect, it } from "vitest";
import { loadSeedFiles } from "../../db/seed";
import type { Catalog } from "../../types";
import { matchOption } from "../choice";
import { parseContactText } from "../contacts";
import { toCommonScript } from "../scripts";

const { business, seed } = loadSeedFiles();
const catalog: Catalog = { business, ...seed };
const customer = (text: string) => parseContactText("customer", text, catalog);

const NUMBERS = { mainPhone: "+91 90000 00099", gstin: "23ABCDE1234F1Z5", defaultRepPhone: "+91 90000 00098" };

describe("script conversion", () => {
  it.each([
    ["ગુપ્તા ટ્રેડર્સ", "गुप्ता ट्रेडर्स"], // Gujarati
    ["গুপ্তা", "गुप्ता"], // Bengali
    ["గుప్తా ట్రేడర్స్", "गुप्ता ट्रेडर्स"], // Telugu (final halant dropped)
    ["ಮೋಹನ್", "मोहन"], // Kannada
    ["മോഹൻ", "मोहन"], // Malayalam chillu
    ["ਨੰਬਰ", "नंबर"], // Gurmukhi tippi
    ["ମୋହନ", "मोहन"], // Odia
    ["موہن", "मोहन"], // Urdu
    ["மண்டிதீப்", "मण्डिदीप"], // Tamil: voiced after a nasal and between vowels
    ["நம்பர்", "नम्बर"],
    ["৯০০০০", "90000"], // Bengali digits (shown after Devanagari digits → 0–9)
  ])("%s → %s", (src, dev) => {
    const out = toCommonScript(src).text.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
    expect(out).toBe(dev);
  });
  it("leaves Hindi, English and Hinglish alone", () => {
    const t = "नया ग्राहक Gupta Traders, number 90000 00099";
    expect(toCommonScript(t)).toMatchObject({ text: t, converted: false });
  });
});

describe("add customer in India's main languages", () => {
  it.each([
    ["Bengali", "নতুন গ্রাহক গুপ্তা ট্রেডার্স, মেইন নম্বর 90000 00099, জিএসটি 23ABCDE1234F1Z5, রিসিভার মোহন গুপ্তা, ওনার নম্বর 90000 00098, সাইট মান্ডিদীপ এবং রাতিবাদ"],
    ["Marathi", "नवीन ग्राहक गुप्ता ट्रेडर्स, मुख्य नंबर 90000 00099, GST 23ABCDE1234F1Z5, रिसीव्हर मोहन गुप्ता, त्यांचा नंबर 90000 00098, साइट्स मंडीदीप आणि रातीबड"],
    ["Gujarati", "નવો ગ્રાહક ગુપ્તા ટ્રેડર્સ, મુખ્ય નંબર 90000 00099, GST 23ABCDE1234F1Z5, રીસીવર મોહન ગુપ્તા, તેમનો નંબર 90000 00098, સાઇટ્સ મંડીદીપ અને રાતીબડ"],
    ["Punjabi", "ਨਵਾਂ ਗਾਹਕ ਗੁਪਤਾ ਟ੍ਰੇਡਰਸ, ਮੇਨ ਨੰਬਰ 90000 00099, GST 23ABCDE1234F1Z5, ਰਿਸੀਵਰ ਮੋਹਨ ਗੁਪਤਾ, ਉਹਨਾਂ ਦਾ ਨੰਬਰ 90000 00098, ਸਾਈਟਾਂ ਮੰਡੀਦੀਪ ਅਤੇ ਰਾਤੀਬੜ"],
    ["Tamil", "புதிய வாடிக்கையாளர் குப்தா டிரேடர்ஸ், மெயின் நம்பர் 90000 00099, ஜிஎஸ்டி 23ABCDE1234F1Z5, ரிசீவர் மோஹன் குப்தா, அவரது நம்பர் 90000 00098, சைட்டுகள் மண்டிதீப் மற்றும் ரதிபாத்"],
    ["Telugu", "కొత్త కస్టమర్ గుప్తా ట్రేడర్స్, మెయిన్ నంబర్ 90000 00099, GST 23ABCDE1234F1Z5, రిసీవర్ మోహన్ గుప్తా, వారి నంబర్ 90000 00098, సైట్లు మండీదీప్ మరియు రాతీబడ్"],
    ["Kannada", "ಹೊಸ ಗ್ರಾಹಕ ಗುಪ್ತಾ ಟ್ರೇಡರ್ಸ್, ಮುಖ್ಯ ನಂಬರ್ 90000 00099, GST 23ABCDE1234F1Z5, ರಿಸೀವರ್ ಮೋಹನ್ ಗುಪ್ತಾ, ಅವರ ನಂಬರ್ 90000 00098, ಸೈಟ್‌ಗಳು ಮಂಡೀದೀಪ್ ಮತ್ತು ರಾತೀಬಡ್"],
    ["Malayalam", "പുതിയ കസ്റ്റമർ ഗുപ്താ ട്രേഡേഴ്സ്, മെയിൻ നമ്പർ 90000 00099, GST 23ABCDE1234F1Z5, റിസീവർ മോഹൻ ഗുപ്താ, അവരുടെ നമ്പർ 90000 00098, സൈറ്റുകൾ മണ്ഡിദീപ് കൂടാതെ രതിബാദ്"],
    ["Odia", "ନୂଆ ଗ୍ରାହକ ଗୁପ୍ତା ଟ୍ରେଡର୍ସ, ମେନ ନମ୍ବର 90000 00099, GST 23ABCDE1234F1Z5, ରିସିଭର ମୋହନ ଗୁପ୍ତା, ତାଙ୍କ ନମ୍ବର 90000 00098, ସାଇଟ ମଣ୍ଡିଦୀପ ଏବଂ ରାତିବାଡ"],
    ["Urdu", "نیا گاہک گپتا ٹریڈرز، مین نمبر 90000 00099، جی ایس ٹی 23ABCDE1234F1Z5، ریسیور موہن گپتا، ان کا نمبر 90000 00098، سائٹس منڈیدیپ اور رتیباڑ"],
  ])("%s", (_lang, text) => {
    const d = customer(text);
    expect(d.fields).toMatchObject(NUMBERS);
    // Both spellings filled and marked as guessed.
    for (const [k, hi] of [["name", "nameHi"], ["defaultRepName", "defaultRepNameHi"]]) {
      expect(d.fields[k]).toMatch(/^[A-Z][A-Za-z ]+$/);
      expect(d.fields[hi]).toMatch(/^[ऀ-ॿ ]+$/);
      // Devanagari (Marathi) is kept as heard; other scripts are converted, so a guess.
      expect(d.guessed).toEqual(expect.arrayContaining(_lang === "Marathi" ? [k] : [k, hi]));
    }
    expect(d.fields.sites?.split(", ")).toHaveLength(2);
    expect(d.unused).toEqual([]);
  });

  it("clean spellings where the script allows it", () => {
    expect(customer("કસ્ટમર નામ ગુપ્તા ટ્રેડર્સ, રીસીવર મોહન ગુપ્તા").fields).toMatchObject({
      name: "Gupta Traders",
      nameHi: "गुप्ता ट्रेडर्स",
      defaultRepName: "Mohan Gupta",
      defaultRepNameHi: "मोहन गुप्ता",
    });
    expect(customer("కస్టమర్ పేరు గుప్తా ట్రేడర్స్").fields).toMatchObject({ name: "Gupta Traders", nameHi: "गुप्ता ट्रेडर्स" });
  });

  it("a site in Gujarati: customer by alias, address in Roman for the PDF, PIN, kanta and route", () => {
    const d = parseContactText(
      "site",
      "શર્મા જીની નવી સાઇટ મંડીદીપ, સરનામું પ્લોટ 12, પિન 462046, રીસીવર અનિલ વર્મા 90000 00097, કાંટો મિસરોદ વાળો, રૂટ હોશંગાબાદ રોડ",
      catalog,
    );
    expect(d.fields).toMatchObject({
      customerId: "cust_1",
      name: "Mandideep",
      address: "Plot 12",
      pin: "462046",
      stateCode: "23",
      repName: "Anil Verma",
      repPhone: "+91 90000 00097",
      weighbridgeId: "wb_2",
      routeId: "route_2",
    });
  });

  it("a script it does not know fills nothing wrong: the words are reported as not understood", () => {
    const d = customer("ᱱᱟᱣᱟ ᱜᱨᱟᱦᱚᱠ, number 90000 00099");
    expect(d.fields).toEqual({ mainPhone: "+91 90000 00099" });
    expect(d.unused.join(" ")).toContain("ᱱᱟᱣᱟ");
  });

  it("choice fields understand other scripts too", () => {
    const wbs = catalog.weighbridges.map((w) => ({ value: w.id, label: w.name }));
    expect(matchOption("કોલાર", wbs)).toBe("wb_1");
    expect(matchOption("మిస్రోద్", wbs)).toBe("wb_2");
  });
});
