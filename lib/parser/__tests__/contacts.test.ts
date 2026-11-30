/** Adding a customer or a site by speaking one sentence (lib/parser/contacts.ts, lib/parser/translit.ts). */
import { describe, expect, it } from "vitest";
import { loadSeedFiles } from "../../db/seed";
import { NewCustomerBodySchema, NewSiteBodySchema, type Catalog } from "../../types";
import { matchOption } from "../choice";
import { parseContactText, stateFromPin } from "../contacts";
import { toDevanagari, toRoman } from "../translit";

const { business, seed } = loadSeedFiles();
const catalog: Catalog = { business, ...seed };
const customer = (text: string) => parseContactText("customer", text, catalog);
const site = (text: string) => parseContactText("site", text, catalog);

describe("transliteration", () => {
  it.each([
    ["Gupta Traders", "गुप्ता ट्रेडर्स"],
    ["Mohan Gupta", "मोहन गुप्ता"],
    ["Ramesh Yadav", "रमेश यादव"],
    ["Anil Tiwari", "अनिल तिवारी"],
    ["Kiran Joshi", "किरन जोशी"],
    ["Shree Ram Builders", "श्री राम बिल्डर्स"],
    ["Mandideep", "मंडीदीप"],
  ])("%s → %s", (roman, hi) => expect(toDevanagari(roman)).toBe(hi));

  it.each([
    ["मोहन गुप्ता", "Mohan Gupta"],
    ["गुप्ता ट्रेडर्स", "Gupta Traders"],
    ["रमेश यादव", "Ramesh Yadav"],
    ["कोलार रोड", "Kolar Road"],
  ])("%s → %s", (hi, roman) => expect(toRoman(hi)).toBe(roman));

  it("leaves the other script alone", () => {
    expect(toDevanagari("मोहन")).toBe("मोहन");
    expect(toRoman("Mohan")).toBe("Mohan");
  });
});

describe("add customer by voice", () => {
  it("one Hinglish sentence fills every field; 'unka number' goes to the receiver", () => {
    const d = customer("Naya customer Gupta Traders, number 90000 00099, GST 23ABCDE1234F1Z5, receiver Mohan Gupta, unka number 90000 00098");
    expect(d.fields).toEqual({
      name: "Gupta Traders",
      nameHi: "गुप्ता ट्रेडर्स",
      mainPhone: "+91 90000 00099",
      gstin: "23ABCDE1234F1Z5",
      defaultRepName: "Mohan Gupta",
      defaultRepNameHi: "मोहन गुप्ता",
      defaultRepPhone: "+91 90000 00098",
    });
    expect(d.guessed.sort()).toEqual(["defaultRepNameHi", "nameHi"]);
    // What the form would send is a valid body.
    expect(NewCustomerBodySchema.safeParse({ ...d.fields, aliases: [] }).success).toBe(true);
  });

  it("no commas, +91, lowercase speech, aliases ('log … bolte hain')", () => {
    const d = customer("customer ka naam shree ram builders hai aur main number +91 9000000077 aur receiver suresh malviya 9000000076 aur log ram ji ya shree ram bolte hain");
    expect(d.fields).toMatchObject({
      name: "Shree Ram Builders",
      mainPhone: "+91 90000 00077",
      defaultRepName: "Suresh Malviya",
      defaultRepPhone: "+91 90000 00076",
      aliases: "ram, shree ram",
    });
  });

  it("Devanagari (Wispr Flow in Hindi mode): Hindi name kept, Roman spelling guessed", () => {
    const d = customer("नया ग्राहक अग्रवाल सीमेंट, नंबर ९०००० ०००६६, रिसीवर मोहन गुप्ता, उनका नंबर ९०००० ०००६५");
    expect(d.fields).toMatchObject({
      name: "Agarwal Cement",
      nameHi: "अग्रवाल सीमेंट",
      mainPhone: "+91 90000 00066",
      defaultRepName: "Mohan Gupta",
      defaultRepNameHi: "मोहन गुप्ता",
      defaultRepPhone: "+91 90000 00065",
    });
    expect(d.guessed.sort()).toEqual(["defaultRepName", "name"]);
  });

  it("the owner's own sentence (Hindi mode, labels after values, misheard number and GSTIN kept as heard)", () => {
    const d = customer(
      "एक नए customer को add करना, श्रीधाम Traders के नाम से। उनका number लिखो 98270602200, और उनका GST number है 23ABCD123F1Z5। उनके यहाँ receiver अंकुर गुप्ता जी हैं, और बाकी details मैंने आपको दे दी हैं।",
    );
    expect(d.fields).toEqual({
      name: "Shreedham Traders",
      nameHi: "श्रीधाम ट्रेडर्स",
      // 11 digits: not a valid phone, but kept so the form shows it for fixing.
      mainPhone: "98270602200",
      gstin: "23ABCD123F1Z5",
      defaultRepName: "Ankur Gupta",
      defaultRepNameHi: "अंकुर गुप्ता",
    });
    expect(d.unused).toEqual(["बाकी details मैंने आपको"]);
  });

  it("fields in any order, said with their labels; sites listed with the customer", () => {
    const d = customer(
      "Ek naya customer add karo. GST number 23ABCDE1234F1Z5 hai, receiver ka number 90000 00098, company ka naam- Shri Dham Traders hai, main number yeh hai 98270 60220, receiver Ankur Gupta, aur unke sites Kolar aur Mandideep hain",
    );
    expect(d.fields).toEqual({
      name: "Shri Dham Traders",
      nameHi: "श्री धाम ट्रेडर्स",
      mainPhone: "+91 98270 60220",
      gstin: "23ABCDE1234F1Z5",
      defaultRepName: "Ankur Gupta",
      defaultRepNameHi: "अंकुर गुप्ता",
      defaultRepPhone: "+91 90000 00098",
      sites: "Kolar, Mandideep",
    });
    expect(d.unused).toEqual([]);
  });

  it("labels after the values, +91 / leading 0, a spoken correction", () => {
    const d = customer("Mohan Gupta receiver hain, 090000 00098 unka number hai. Gupta Traders naam hai, +91-90000-00099 main number, nahi nahi 90000 00097");
    expect(d.fields).toMatchObject({
      name: "Gupta Traders",
      mainPhone: "+91 90000 00097",
      defaultRepName: "Mohan Gupta",
      defaultRepPhone: "+91 90000 00098",
    });
  });

  it("no commas at all", () => {
    const d = customer("naam Gupta Traders number 9000000099 GST 23ABCDE1234F1Z5 receiver Mohan Gupta number 9000000098");
    expect(d.fields).toMatchObject({ name: "Gupta Traders", mainPhone: "+91 90000 00099", gstin: "23ABCDE1234F1Z5", defaultRepName: "Mohan Gupta", defaultRepPhone: "+91 90000 00098" });
  });

  it("only what was said is returned, so a second sentence can fill the rest", () => {
    expect(customer("Gupta Traders").fields).toEqual({ name: "Gupta Traders", nameHi: "गुप्ता ट्रेडर्स" });
    expect(customer("receiver ka number 90000 00098").fields).toEqual({ defaultRepPhone: "+91 90000 00098" });
  });
});

describe("add site by voice", () => {
  it("customer by alias, site name, address over several clauses, PIN → state, receiver, kanta", () => {
    const d = site("Sharma ji ki nayi site Mandideep, address Plot 12, Industrial Area, pin 462046, receiver Anil Verma 90000 00097, kanta Kolar wala");
    expect(d.fields).toMatchObject({
      customerId: "cust_1",
      name: "Mandideep",
      nameHi: "मंडीदीप",
      address: "Plot 12, Industrial Area",
      pin: "462046",
      stateCode: "23",
      repName: "Anil Verma",
      repPhone: "+91 90000 00097",
      weighbridgeId: "wb_1",
    });
    expect(d.guessed).toContain("stateCode");
    const body = { ...d.fields, aliases: [], repNameHi: d.fields.repNameHi, routeId: null };
    expect(NewSiteBodySchema.safeParse(body).success).toBe(true);
  });

  it("any order; 'site' inside the address stays in the address", () => {
    const d = site("kanta Kolar wala, receiver Anil Verma 90000 00097, pin 462 046, address Plot 12 near site office, Industrial Area, site ka naam Mandideep, party Sharma ji");
    expect(d.fields).toMatchObject({
      customerId: "cust_1",
      name: "Mandideep",
      address: "Plot 12 near site office, Industrial Area",
      pin: "462046",
      repName: "Anil Verma",
      repPhone: "+91 90000 00097",
      weighbridgeId: "wb_1",
    });
  });

  it("a Maharashtra PIN gives state 27 (IGST); route by place name", () => {
    const d = site("Patel Infra site Hingna, address MIDC Hingna Nagpur, pin 440016, route Nagpur wala");
    expect(d.fields).toMatchObject({ customerId: "cust_3", name: "Hingna", pin: "440016", stateCode: "27", routeId: "route_7" });
  });

  it("the on-screen examples fill every field", () => {
    const c = customer(
      "Naya customer Gupta Traders, main number 90000 00099, GST 23ABCDE1234F1Z5, receiver Mohan Gupta, unka number 90000 00098, unki sites Mandideep aur Ratibad",
    );
    expect(c.fields).toMatchObject({ name: "Gupta Traders", mainPhone: "+91 90000 00099", gstin: "23ABCDE1234F1Z5", defaultRepName: "Mohan Gupta", defaultRepPhone: "+91 90000 00098", sites: "Mandideep, Ratibad" });
    expect(c.unused).toEqual([]);
    const s = site("Sharma ji ki nayi site Mandideep, address Plot 12, Industrial Area, pin 462046, receiver Anil Verma 90000 00097, kanta Misrod wala, route Hoshangabad Road wala");
    expect(s.fields).toMatchObject({
      customerId: "cust_1",
      name: "Mandideep",
      address: "Plot 12, Industrial Area",
      pin: "462046",
      stateCode: "23",
      repName: "Anil Verma",
      repPhone: "+91 90000 00097",
      weighbridgeId: "wb_2",
      routeId: "route_2",
    });
    expect(s.unused).toEqual([]);
  });

  it("Hindi (Devanagari): kanta and route found, address spelled in Roman for the PDF", () => {
    const d = site("शर्मा जी की नई साइट मंडीदीप, पता प्लॉट 12, इंडस्ट्रियल एरिया, पिन 462046, कांटा मिसरोद वाला, रूट होशंगाबाद रोड वाला");
    expect(d.fields).toMatchObject({ customerId: "cust_1", name: "Mandideep", address: "Plot 12, Industrial Area", weighbridgeId: "wb_2", routeId: "route_2" });
    expect(d.guessed).toContain("address");
  });

  it("PIN → state code table", () => {
    expect([stateFromPin("462046"), stateFromPin("440016"), stateFromPin("110001"), stateFromPin("999999")]).toEqual(["23", "27", "07", null]);
  });
});

describe("choice fields (dictated into a text box instead of a dropdown)", () => {
  const wbs = catalog.weighbridges.map((w) => ({ value: w.id, label: w.name }));
  const routes = catalog.routes.map((r) => ({ value: r.id, label: r.name.replace(/\s+—\s+sample$/, "") }));
  const custs = catalog.customers.map((c) => ({ value: c.id, label: c.name, aliases: c.aliases }));
  it.each([
    ["Misrod", wbs, "wb_2"],
    ["Misrod wala kanta", wbs, "wb_2"],
    ["Kolar Dharam Kanta", wbs, "wb_1"],
    ["कोलार", wbs, "wb_1"],
    ["Hoshangabad Road", routes, "route_2"],
    ["hoshangabad", routes, "route_2"],
    ["Nagpur", routes, "route_7"],
    ["Sharma ji", custs, "cust_1"],
    ["शर्मा जी", custs, "cust_1"],
    ["patel", custs, "cust_3"],
  ])("%s → %s", (text, options, id) => expect(matchOption(text, options)).toBe(id));
  it("nothing or a tie gives no choice", () => {
    expect(matchOption("Bhopal", routes)).toBeNull(); // four Bhopal routes
    expect(matchOption("koi nahi", wbs)).toBeNull();
    expect(matchOption("", wbs)).toBeNull();
  });
});
