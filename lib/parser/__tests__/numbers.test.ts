import { describe, expect, it } from "vitest";
import { parseDigits, parseNumber, tagNumbers } from "../numbers";
import { normalize } from "../normalize";

describe("digits", () => {
  it.each([
    ["30", 30],
    ["30.2", 30.2],
    ["1,00,000", 100000],
    ["100,000", 100000],
    ["३०", 30],
    ["३०.५", 30.5],
  ])("%s → %d", (text, value) => expect(parseNumber(text)).toBe(value));
});

describe("Hindi number words (Roman)", () => {
  it.each([
    ["ek", 1], ["do", 2], ["teen", 3], ["paanch", 5], ["das", 10], ["pandrah", 15], ["bees", 20],
    ["ikkis", 21], ["baais", 22], ["teis", 23], ["chaubis", 24], ["pachchis", 25], ["chhabbis", 26],
    ["sattais", 27], ["atthais", 28], ["untis", 29], ["tees", 30], ["battis", 32], ["chalis", 40],
    ["pachas", 50], ["saath", 60], ["iksath", 61], ["iksaath", 61], ["ikshath", 61], ["sattar", 70],
    ["assi", 80], ["nabbe", 90], ["sau", 100],
  ])("%s → %d", (text, value) => expect(parseNumber(text)).toBe(value));
});

describe("Hindi number words (Devanagari)", () => {
  it.each([
    ["एक", 1], ["दो", 2], ["तीन", 3], ["पांच", 5], ["पाँच", 5], ["दस", 10], ["बीस", 20], ["पच्चीस", 25],
    ["तीस", 30], ["बत्तीस", 32], ["चालीस", 40], ["पचास", 50], ["साठ", 60], ["इकसठ", 61], ["सत्तर", 70],
    ["अड़तीस", 38], ["अस्सी", 80], ["नब्बे", 90], ["सौ", 100],
  ])("%s → %d", (text, value) => expect(parseNumber(text)).toBe(value));

  it("nukta letters match whether composed or decomposed", () => {
    expect(parseNumber("अड़तीस")).toBe(38); // ड + nukta
    expect(parseNumber("अड़तीस")).toBe(38); // precomposed ड़
  });
});

describe("English number words", () => {
  it.each([
    ["thirty", 30], ["thirty two", 32], ["sixty-one", 61], ["seventy", 70], ["one hundred", 100], ["twelve", 12],
  ])("%s → %d", (text, value) => expect(parseNumber(text)).toBe(value));
});

describe("fractions and compounds", () => {
  it.each([
    ["saade 18", 18.5],
    ["saadhe athara", 18.5],
    ["sawa das", 10.25],
    ["paune bees", 19.75],
    ["dedh", 1.5],
    ["dhai", 2.5],
    ["साढ़े अठारह", 18.5],
    ["डेढ़", 1.5],
    ["do sau", 200],
    ["दो सौ", 200],
    ["saade teen sau", 350],
    ["ek hazaar", 1000],
    ["tees point do", 30.2],
  ])("%s → %d", (text, value) => expect(parseNumber(text)).toBe(value));
});

describe("fuzzy number words (edit distance ≤ 1, only next to a unit)", () => {
  it("misspelt iksath before rupaye", () => expect(parseNumber("iksat rupaye")).toBe(61));
  it("misspelt pachchis before ton", () => expect(parseNumber("pachchiss ton")).toBe(25));
  it("not fuzzy without a unit: 'chali gayi' is not 40", () => expect(parseNumber("chali gayi")).toBeNull());
});

describe("digit-by-digit truck numbers", () => {
  it.each([
    ["teen teen teen teen", "3333"],
    ["three three three three", "3333"],
    ["double three double three", "3333"],
    ["triple three three", "3333"],
    ["सात सात आठ आठ", "7788"],
    ["double seven double eight", "7788"],
    ["3333", "3333"],
    ["09", "09"],
  ])("%s → %s", (text, digits) => expect(parseDigits(text)).toBe(digits));

  it("two digit words before a unit are not merged ('do teen ton' is not 23)", () => {
    const nums = tagNumbers(normalize("do teen ton").tokens).filter((t) => t.kind === "num");
    expect(nums.map((t) => (t.kind === "num" ? t.value : null))).toEqual([2, 3]);
  });

  it("'do sau kilo' is 200, not digits 2", () => {
    expect(parseNumber("do sau kilo")).toBe(200);
  });
});
