/**
 * CLAUDE.md section 8.7 — every required example, plus Wispr Flow output variants and
 * clarification / context cases. Runs against the real seed data (data/seed.json).
 */
import { describe, expect, it } from "vitest";
import { loadSeedFiles } from "../../db/seed";
import { ParsedCommandSchema, type Catalog, type ParseContext, type ParsedCommand, type PendingCommand, type Trip } from "../../types";
import { buildClarification } from "../clarify";
import { parseCommandSync } from "../rules";

const { business, seed } = loadSeedFiles();
const catalog: Catalog = {
  business,
  customers: seed.customers,
  sites: seed.sites,
  drivers: seed.drivers,
  trucks: seed.trucks,
  materials: seed.materials,
  weighbridges: seed.weighbridges,
  routes: seed.routes,
};

/** 2026-11-29 12:00 IST. */
const NOW = "2026-11-29T06:30:00.000Z";
/** "kal subah" = 2026-11-30 09:00 IST. */
const TOMORROW_9AM = "2026-11-30T03:30:00.000Z";

function trip(over: Partial<Trip> & Pick<Trip, "id" | "stage">): Trip {
  return {
    customerId: "cust_1",
    siteId: "site_1",
    materialId: "mat_4",
    quantityTons: 30,
    expectedAt: null,
    truckId: null,
    driverId: null,
    lastLocation: null,
    eta: null,
    weighbridgeWeightTons: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  };
}

function ctx(over: Partial<ParseContext> = {}): ParseContext {
  return { source: "OWNER", pending: null, now: NOW, catalog, activeTrips: [], ...over };
}

function parse(text: string, over: Partial<ParseContext> = {}): ParsedCommand {
  const result = parseCommandSync(text, ctx(over));
  ParsedCommandSchema.parse(result); // output always matches the contract
  return result;
}

function pendingCard(): PendingCommand {
  return {
    id: "pc_1",
    transcript: "Sharma ji ka order...",
    source: "OWNER",
    parsed: { intent: "CREATE_ORDER", fields: { customerId: "cust_1", siteId: "site_1", materialId: "mat_4", quantityTons: 30 }, missing: [], confidence: 0.9, heard: "" },
    missingFields: [],
    clarification: null,
    status: "AWAITING_CONFIRMATION",
    createdAt: NOW,
  };
}

function pendingQuestion(parsed: ParsedCommand): PendingCommand {
  const clarification = buildClarification(parsed, { catalog, activeTrips: [] });
  if (!clarification) throw new Error("expected a clarification");
  return {
    id: "pc_2",
    transcript: parsed.heard,
    source: "OWNER",
    parsed,
    missingFields: parsed.missing,
    clarification,
    status: "AWAITING_CLARIFICATION",
    createdAt: NOW,
  };
}

const ORDER_1 = { customerId: "cust_1", siteId: "site_1", materialId: "mat_4", quantityTons: 30, expectedAt: TOMORROW_9AM };
const BILL_8 = { truckId: "trk_1", materialId: "mat_4", quantityTons: 30, ratePerTon: 61 };

describe("section 8.7 required examples", () => {
  it("1. Roman Hinglish order", () => {
    const p = parse("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton, kal subah tak");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toEqual(ORDER_1);
    expect(p.missing).toEqual([]);
  });

  it("2. Devanagari order → same as 1", () => {
    const p = parse("शर्मा जी का ऑर्डर, कोलार साइट, सत्तर एमएम तीस टन, कल सुबह तक");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toEqual(ORDER_1);
  });

  it("3. customer with two sites → site missing, both offered", () => {
    const p = parse("Sharma ji ko 40 mm 25 ton chahiye");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_1", materialId: "mat_3", quantityTons: 25 });
    expect(p.fields.siteId).toBeUndefined();
    expect(p.missing).toContain("siteId");
    expect(p.candidates?.siteId).toEqual(["site_1", "site_2"]);
  });

  it("4. saade 18 = 18.5; only site chosen automatically", () => {
    const p = parse("Verma builders ka order 20 mm saade 18 ton");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_2", siteId: "site_3", materialId: "mat_2", quantityTons: 18.5 });
    expect(p.missing).toEqual([]);
  });

  it("5. assign truck with full driver name", () => {
    const p = parse("MP 20 3333 pe load karo, Ramesh Yadav chalayega");
    expect(p.intent).toBe("ASSIGN_TRUCK");
    expect(p.fields).toMatchObject({ truckId: "trk_1", driverId: "drv_1" });
    expect(p.candidates).toBeUndefined();
  });

  it("6. two Rameshes → driver candidates", () => {
    const p = parse("MP 20 3333 pe load karo, Ramesh chalayega");
    expect(p.intent).toBe("ASSIGN_TRUCK");
    expect(p.fields.truckId).toBe("trk_1");
    expect(p.fields.driverId).toBeUndefined();
    expect(p.candidates?.driverId).toEqual(["drv_1", "drv_2"]);
  });

  it("7. 3333 alone → truck candidates", () => {
    const p = parse("3333 load karo");
    expect(p.intent).toBe("ASSIGN_TRUCK");
    expect(p.candidates?.truckId?.sort()).toEqual(["trk_1", "trk_2"]);
  });

  it("8. bill line with digits", () => {
    const p = parse("MP 20 3333, 70 mm, 30 ton, 61 rupaye");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject(BILL_8);
  });

  it("9. bill line with Hindi number words", () => {
    const p = parse("MP 20 3333 sattar mm tees ton iksath rupaye ton");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject(BILL_8);
  });

  it("10. bill line in Devanagari", () => {
    const p = parse("एमपी 20 3333 सत्तर एमएम तीस टन इकसठ रुपये");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject(BILL_8);
  });

  it("11. correction: last quantity wins", () => {
    const p = parse("MP 20 3333 30 ton nahi nahi 32 ton, rate 61");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject({ truckId: "trk_1", quantityTons: 32, ratePerTon: 61 });
  });

  it("12. double three double three → truck candidates; bare 61 after quantity is the rate", () => {
    const p = parse("double three double three ka bill 30 ton 61");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.candidates?.truckId?.sort()).toEqual(["trk_1", "trk_2"]);
    expect(p.fields).toMatchObject({ quantityTons: 30, ratePerTon: 61 });
  });

  it("13. dispatch (Roman)", () => {
    const p = parse("MP 20 3333 nikal gayi");
    expect(p.intent).toBe("DISPATCH");
    expect(p.fields.truckId).toBe("trk_1");
  });

  it("14. dispatch (Devanagari)", () => {
    const p = parse("एमपी 20 3333 रवाना हो गई");
    expect(p.intent).toBe("DISPATCH");
    expect(p.fields.truckId).toBe("trk_1");
  });

  it("15. status by driver", () => {
    const p = parse("Ramesh Yadav ki gaadi kahan hai");
    expect(p.intent).toBe("STATUS_QUERY");
    expect(p.fields.driverId).toBe("drv_1");
  });

  it("16. status by truck", () => {
    const p = parse("MP 20 3333 kab pahunchegi");
    expect(p.intent).toBe("STATUS_QUERY");
    expect(p.fields.truckId).toBe("trk_1");
  });

  const atKanta = [trip({ id: "trip_1", siteId: "site_1", truckId: "trk_1", driverId: "drv_1", stage: "AT_WEIGHBRIDGE" })];
  const kantaChat = { source: { contactRole: "WEIGHBRIDGE" as const, contactId: "wb_1" }, activeTrips: atKanta };

  it("17. weighbridge reports net weight", () => {
    const p = parse("MP 20 3333 net 30.2 ton", kantaChat);
    expect(p.intent).toBe("REPORT_WEIGHT");
    expect(p.fields).toMatchObject({ truckId: "trk_1", weightTons: 30.2, tripId: "trip_1" });
  });

  it("18. tons + kilos in Devanagari; 3333 resolved by the weighbridge chat", () => {
    const p = parse("गाड़ी नंबर 3333 का वज़न तीस टन दो सौ किलो", kantaChat);
    expect(p.intent).toBe("REPORT_WEIGHT");
    expect(p.fields).toMatchObject({ truckId: "trk_1", weightTons: 30.2, tripId: "trip_1" });
  });

  it("19. receiver confirms delivery (one active trip at that site)", () => {
    const p = parse("maal mil gaya", {
      source: { contactRole: "RECEIVER_REP", contactId: "site_1" },
      activeTrips: [
        trip({ id: "trip_1", siteId: "site_1", truckId: "trk_1", stage: "WEIGHED" }),
        trip({ id: "trip_9", siteId: "site_3", customerId: "cust_2", truckId: "trk_3", stage: "WEIGHED" }),
      ],
    });
    expect(p.intent).toBe("CONFIRM_DELIVERY");
    expect(p.fields.tripId).toBe("trip_1");
  });

  it("20. haan bhej do with a pending card → CONFIRM", () => {
    expect(parse("haan bhej do", { pending: pendingCard() }).intent).toBe("CONFIRM");
  });

  it("21. rehne do with a pending card → CANCEL", () => {
    expect(parse("rehne do", { pending: pendingCard() }).intent).toBe("CANCEL");
  });

  it("22. 'Yadav wala' answers the driver question", () => {
    const pending = pendingQuestion(parse("MP 20 3333 pe load karo, Ramesh chalayega"));
    expect(pending.clarification?.questionHi).toBe("रमेश यादव या रमेश पटेल?");
    const p = parse("Yadav wala", { pending });
    expect(p.intent).toBe("CLARIFICATION_ANSWER");
    expect(p.fields).toEqual({ driverId: "drv_1" });
  });

  it("23. filler removed ('umm haan toh … matlab …' is not a confirmation)", () => {
    const p = parse("umm haan toh Sharma ji ka order... matlab Hoshangabad road wali site 10 mm 12 ton");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_1", siteId: "site_2", materialId: "mat_1", quantityTons: 12 });
    expect(p.heard).not.toMatch(/umm|haan toh|matlab/);
  });

  it("24. combined order + truck + driver", () => {
    const p = parse("Patel Infra Sehore site dust 15 ton, MP 13 GA 7788, Suresh");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.alsoIntents).toEqual(["ASSIGN_TRUCK"]);
    expect(p.fields).toMatchObject({ customerId: "cust_3", siteId: "site_5", materialId: "mat_5", quantityTons: 15, truckId: "trk_4", driverId: "drv_3" });
    expect(p.missing).toEqual([]);
  });

  it("25. empty or 'ok' with nothing pending → UNKNOWN", () => {
    for (const text of ["", "   ", "ok"]) {
      const p = parse(text);
      expect(p.intent).toBe("UNKNOWN");
      expect(p.fields).toEqual({});
    }
  });
});

describe("Wispr Flow output variants", () => {
  it("sentence punctuation and capitals", () => {
    const p = parse("Sharma ji ka order, Kolar wali site. 70 mm gitti, 30 ton. Kal subah tak.");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toEqual(ORDER_1);
  });

  it("all caps, 70MM glued", () => {
    const p = parse("SHARMA JI KA ORDER KOLAR SITE 70MM 30 TON");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_1", siteId: "site_1", materialId: "mat_4", quantityTons: 30 });
  });

  it("dashed truck number, 'tons', ₹ and 'per ton'", () => {
    const p = parse("MP-20-3333, 70mm, 30 tons, ₹61 per ton.");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject(BILL_8);
  });

  it("Devanagari digits and ₹", () => {
    const p = parse("एमपी २० ३३३३, सत्तर एमएम, तीस टन, ₹६१");
    expect(p.intent).toBe("CREATE_BILL");
    expect(p.fields).toMatchObject(BILL_8);
  });

  it("correction already applied by Flow", () => {
    const p = parse("Sharma ji ka order Kolar site 70 mm 32 ton");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_1", siteId: "site_1", materialId: "mat_4", quantityTons: 32 });
  });

  it("new Maharashtra site (Nagpur)", () => {
    const p = parse("Patel Infra Nagpur site 40 mm 20 ton");
    expect(p.intent).toBe("CREATE_ORDER");
    expect(p.fields).toMatchObject({ customerId: "cust_3", siteId: "site_7", materialId: "mat_3", quantityTons: 20 });
    expect(catalog.sites.find((s) => s.id === p.fields.siteId)?.stateCode).toBe("27");
  });
});

describe("clarifications", () => {
  const rameshQuestion = () => pendingQuestion(parse("MP 20 3333 pe load karo, Ramesh chalayega"));

  it("pehla / doosra pick by position", () => {
    expect(parse("pehla", { pending: rameshQuestion() }).fields).toEqual({ driverId: "drv_1" });
    expect(parse("दूसरा", { pending: rameshQuestion() }).fields).toEqual({ driverId: "drv_2" });
  });

  it("asks which site, and a site name answers it", () => {
    const pending = pendingQuestion(parse("Sharma ji ko 40 mm 25 ton chahiye"));
    expect(pending.clarification).toMatchObject({ field: "siteId", kind: "MISSING" });
    expect(pending.clarification?.questionHi).toContain("कौन सी साइट");
    expect(pending.clarification?.options.map((o) => o.id)).toEqual(["site_1", "site_2"]);
    expect(parse("Hoshangabad wali", { pending }).fields).toEqual({ siteId: "site_2" });
  });

  it("asks which truck with full numbers; 'MP 09 wala' answers it", () => {
    const pending = pendingQuestion(parse("3333 load karo"));
    expect(pending.clarification?.questionHi).toContain("MP 09 HG 3333");
    expect(pending.clarification?.questionHi).toContain("MP 20 GA 3333");
    expect(parse("MP 09 wala", { pending }).fields).toEqual({ truckId: "trk_2" });
  });

  it("missing quantity is asked and a number answers it", () => {
    const pending = pendingQuestion(parse("Verma builders ka order 20 mm"));
    expect(pending.clarification).toMatchObject({ field: "quantityTons", questionHi: "कितने टन?" });
    expect(parse("saade bees ton", { pending }).fields).toEqual({ quantityTons: 20.5 });
  });

  it("cancel during a question; a strong new command replaces it", () => {
    expect(parse("cancel", { pending: rameshQuestion() }).intent).toBe("CANCEL");
    expect(parse("MP 20 3333 nikal gayi", { pending: rameshQuestion() }).intent).toBe("DISPATCH");
  });

  it("'receiver ko mat bhejo' unticks the receiver message instead of confirming", () => {
    const p = parse("receiver ko mat bhejo", { pending: pendingCard() });
    expect(p.intent).toBe("CLARIFICATION_ANSWER");
    expect(p.skipContactRoles).toEqual(["RECEIVER_REP"]);
  });

  it("bare 'nahi' cancels a pending card", () => {
    expect(parse("nahi", { pending: pendingCard() }).intent).toBe("CANCEL");
  });
});

describe("context and edge cases", () => {
  it("assign without customer attaches to the only ORDERED trip", () => {
    const p = parse("MP 13 GA 7788 load karo", { activeTrips: [trip({ id: "trip_5", stage: "ORDERED" })] });
    expect(p.fields).toMatchObject({ truckId: "trk_4", driverId: "drv_3", tripId: "trip_5" }); // default driver
  });

  it("assign with several ORDERED trips → asks which order", () => {
    const trips = [trip({ id: "trip_5", stage: "ORDERED" }), trip({ id: "trip_6", siteId: "site_3", customerId: "cust_2", stage: "ORDERED" })];
    const p = parse("MP 13 GA 7788 load karo, Suresh chalayega", { activeTrips: trips });
    expect(p.candidates?.tripId).toEqual(["trip_5", "trip_6"]);
    const q = buildClarification(p, { catalog, activeTrips: trips });
    expect(q).toMatchObject({ kind: "WHICH_TRIP", field: "tripId" });
    expect(q?.questionHi).toContain("किस ऑर्डर के लिए");
  });

  it("ambiguous 3333 in a bill is narrowed by the truck that is loading", () => {
    const p = parse("3333 ka bill 30 ton 61 rupaye", { activeTrips: [trip({ id: "trip_7", truckId: "trk_2", driverId: "drv_2", stage: "LOADING" })] });
    expect(p.fields).toMatchObject({ truckId: "trk_2", tripId: "trip_7", quantityTons: 30, ratePerTon: 61 });
  });

  it("rate correction: 'rate 60 sorry 61' → 61", () => {
    expect(parse("MP 20 3333 30 ton rate 60 sorry 61").fields.ratePerTon).toBe(61);
  });

  it("driver correction: 'Ramesh nahi Suresh' → Suresh", () => {
    expect(parse("MP 20 3333 pe load karo Ramesh nahi Suresh chalayega").fields.driverId).toBe("drv_3");
  });

  it("quintal converts to tons", () => {
    expect(parse("Verma builders ka order 20 mm 150 quintal").fields.quantityTons).toBe(15);
  });

  it("fuzzy name: 'Rames' still finds the Rameshes and is marked as a correction", () => {
    const p = parse("MP 20 3333 pe load karo Rames Yadav chalayega");
    expect(p.fields.driverId).toBe("drv_1");
    expect(p.matches?.find((m) => m.field === "driverId")).toMatchObject({ exact: false, resolvedName: "Ramesh Yadav" });
  });

  it("dispatch without a truck number is noise (section 9.4)", () => {
    expect(parse("nikal gayi").intent).toBe("UNKNOWN");
  });

  it("garbled text → UNKNOWN", () => {
    expect(parse("asdf qwer zxcv lorem").intent).toBe("UNKNOWN");
  });

  it("'kal' with no time of day → tomorrow 18:00 IST", () => {
    expect(parse("Verma builders ka order 20 mm 10 ton kal tak").fields.expectedAt).toBe("2026-11-30T12:30:00.000Z");
  });

  it("approve bill", () => {
    const p = parse("MP 20 3333 ka bill pass karo");
    expect(p.intent).toBe("APPROVE_BILL");
    expect(p.fields.truckId).toBe("trk_1");
  });

  it("a full truck number that matches no truck is reported, not asked about", () => {
    for (const text of ["MP 20 9999 nikal gayi", "MP 20 GA 9999 pe load karo, Suresh chalayega", "MP 13 4521 ka bill 30 ton 61 rupaye"]) {
      const p = parse(text);
      expect(p.unknownEntities?.[0]?.field, text).toBe("truckId");
      expect(p.missing, text).not.toContain("truckId");
      expect(p.candidates?.truckId, text).toBeUndefined();
    }
    expect(parse("MP 20 9999 nikal gayi").unknownEntities).toEqual([{ field: "truckId", heard: "MP 20 9999" }]);
  });

  it("a partial number still asks which truck", () => {
    const p = parse("3333 nikal gayi");
    expect(p.unknownEntities).toBeUndefined();
    expect(p.candidates?.truckId?.sort()).toEqual(["trk_1", "trk_2"]);
  });
});
