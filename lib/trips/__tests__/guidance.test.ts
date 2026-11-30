/**
 * Off-script sentences (lib/trips/guidance.ts): help, hints instead of a bare "couldn't catch that",
 * an unknown customer named, and a second material never dropped silently. Nothing is ever done.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { Db } from "../../db";
import type { CommandResult } from "../../types";
import { handleCommand } from "../commands";
import { clock, count, freshDb, tripAt } from "./helpers";

let db: Db;
afterEach(() => db?.close());
const say = (text: string): CommandResult => handleCommand(db, { text, source: "OWNER" }, clock()());

describe("off-script sentences", () => {
  it("two materials in one order: the card warns about the one left out", () => {
    db = freshDb();
    const r = say("Sharma ji ka order, Kolar wali site, 70 mm gitti 30 ton aur 20 mm 10 ton");
    if (r.kind !== "CONFIRMATION") throw new Error(r.kind);
    expect(r.card.warnings).toEqual([expect.stringContaining("You also said 70 mm gitti 30 t")]);
    expect(r.card.warningsI18n?.[0].hi).toContain("70 mm गिट्टी 30 टन");
    // A spoken correction is not a second material.
    const c = say("Sharma ji ka order, Kolar wali site, 70 mm 30 ton nahi nahi 20 mm 10 ton");
    expect(c.kind === "CONFIRMATION" && c.card.warnings).toEqual([]);
  });

  it.each([
    ["Gupta Traders ka order 20 mm 10 ton", "Gupta Traders"],
    ["order for Agarwal Cement, 20 mm 10 ton", "Agarwal Cement"],
  ])("unknown customer named: %s", (text, name) => {
    db = freshDb();
    const r = say(text);
    if (r.kind !== "CLARIFICATION") throw new Error(r.kind);
    expect(r.clarification.questionEn).toBe(`"${name}" isn't a customer yet — add it on the Customers screen. Which customer — Sharma Constructions, Verma Builders or Patel Infra?`);
    expect(r.clarification.questionHi).toContain("अभी पार्टी लिस्ट में नहीं है");
  });

  it("time words are not taken as a customer name", () => {
    db = freshDb();
    const r = say("aaj ka order 20 mm 10 ton");
    expect(r.kind === "CLARIFICATION" && r.clarification.questionEn).toBe("Which customer — Sharma Constructions, Verma Builders or Patel Infra?");
  });

  it.each([["help"], ["madad"], ["What can you do?"], ["kaise use karein"], ["मदद"]])("help: %s → the example commands", (text) => {
    db = freshDb();
    const r = say(text);
    expect(r.kind).toBe("INFO");
    if (r.kind === "INFO") {
      expect(r.textEn).toContain('Order: "Sharma ji ka order');
      expect(r.textEn).toContain('Status: "Ramesh Yadav ki gaadi kahan hai"');
    }
  });

  it.each([
    ["Send MP 13 GA 7788 with Suresh to Patel Infra Dewas", "MP 20 3333 pe load karo"],
    ["Has MP 20 3333 left?", "ki gaadi kahan hai"],
    ["aaj kitni gaadiyan nikli", "ki gaadi kahan hai"],
    ["load karo", "MP 20 3333 pe load karo"],
    ["hello", 'Say "help" for all examples'],
  ])("not understood: %s → noise line + a hint", (text, hint) => {
    db = freshDb();
    tripAt(db, "BILLED", clock());
    const before = count(db, "pending_commands");
    const r = say(text);
    expect(r.kind).toBe("NO_ACTION");
    if (r.kind === "NO_ACTION") {
      expect(r.messageHi.startsWith("आवाज़ साफ़ नहीं आई, एक बार फिर बोलिए")).toBe(true);
      expect(r.messageEn).toContain(hint);
    }
    expect(count(db, "pending_commands")).toBe(before); // nothing done
  });
});
