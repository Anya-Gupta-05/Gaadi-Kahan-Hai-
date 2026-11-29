import { afterEach, describe, expect, it } from "vitest";
import { getCatalog, listCustomersWithSites, type Db } from "../../db";
import { parseCommandSync } from "../../parser/rules";
import { NewCustomerBodySchema, NewSiteBodySchema } from "../../types";
import { addCustomer, addSite } from "../customers";
import { dictionaryWords } from "../dictionary";
import { freshDb } from "./helpers";

let db: Db;
afterEach(() => db?.close());

describe("customers and sites", () => {
  it("adds a customer and a site with Roman + Devanagari aliases, recognised by the parser at once", () => {
    db = freshDb();
    const c = addCustomer(
      db,
      NewCustomerBodySchema.parse({
        name: "Gupta Traders",
        nameHi: "गुप्ता जी",
        aliases: ["Gupta ji", "गुप्ता ट्रेडर्स"],
        mainPhone: "+91 90000 00040",
        defaultRepName: "Mohan Gupta",
        defaultRepNameHi: "मोहन गुप्ता",
        defaultRepPhone: "+91 90000 00041",
      }),
    );
    expect(c).toMatchObject({ id: "cust_4", aliases: ["Gupta Traders", "गुप्ता जी", "Gupta ji", "गुप्ता ट्रेडर्स"], gstin: null });
    const s = addSite(
      db,
      NewSiteBodySchema.parse({ customerId: c.id, name: "Mandideep", nameHi: "मंडीदीप", aliases: ["Mandideep wali"], address: "Industrial Area, Mandideep", pin: "462046", weighbridgeId: "wb_2", routeId: "route_2" }),
    );
    expect(s).toMatchObject({ id: "site_8", customerId: "cust_4", stateCode: "23", repName: null, repNameHi: null });
    expect(listCustomersWithSites(db).find((x) => x.id === "cust_4")?.sites.map((x) => x.id)).toEqual(["site_8"]);
    const wb2 = getCatalog(db).weighbridges.find((w) => w.id === "wb_2");
    expect(wb2?.nearSiteIds).toContain("site_8");

    const parsed = parseCommandSync("गुप्ता जी का ऑर्डर मंडीदीप साइट 20 mm 10 टन", {
      source: "OWNER",
      pending: null,
      now: "2026-11-30T06:30:00.000Z",
      catalog: getCatalog(db),
      activeTrips: [],
    });
    expect(parsed.fields).toMatchObject({ customerId: "cust_4", siteId: "site_8", materialId: "mat_2", quantityTons: 10 });
  });

  it("rejects duplicates, unknown references and a rep name without a phone", () => {
    db = freshDb();
    const base = { mainPhone: "+91 90000 00040", defaultRepName: "X", defaultRepPhone: "+91 90000 00041" };
    expect(() => addCustomer(db, NewCustomerBodySchema.parse({ name: "sharma constructions", ...base }))).toThrow(/already exists/);
    const site = { name: "New", address: "Somewhere", pin: "462001" };
    expect(() => addSite(db, NewSiteBodySchema.parse({ customerId: "cust_99", ...site }))).toThrow(/not found/);
    expect(() => addSite(db, NewSiteBodySchema.parse({ customerId: "cust_1", ...site, weighbridgeId: "wb_99" }))).toThrow(/not found/);
    expect(() => addSite(db, NewSiteBodySchema.parse({ customerId: "cust_1", ...site, repName: "Ravi" }))).toThrow(/both/);
    expect(() => addSite(db, NewSiteBodySchema.parse({ customerId: "cust_1", ...site, name: "Kolar Road" }))).toThrow(/already exists/);
    expect(() => NewSiteBodySchema.parse({ customerId: "cust_1", ...site, pin: "12" })).toThrow();
  });
});

describe("dictionary words", () => {
  it("lists names (Roman + Devanagari), toll names and truck numbers once each", () => {
    db = freshDb();
    const words = dictionaryWords(getCatalog(db));
    for (const w of ["Sharma Constructions", "शर्मा जी", "Kolar Road", "कोलार रोड", "Nagpur", "Ramesh Yadav", "रमेश पटेल", "70 mm gitti", "Stone dust", "Sonkatch", "सोनकच्छ", "Pandhurna", "MP 20 GA 3333", "MP 09 HG 3333"]) {
      expect(words, w).toContain(w);
    }
    expect(new Set(words.map((w) => w.toLowerCase())).size).toBe(words.length); // no duplicates
    expect(words.filter((w) => w === "Dewas")).toHaveLength(1); // a site and a toll share the name
    expect(words.every((w) => w.trim() === w && w.length > 0)).toBe(true);
  });
});
