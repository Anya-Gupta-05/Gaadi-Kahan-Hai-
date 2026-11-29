import { describe, expect, it } from "vitest";
import { normalize } from "../normalize";
import { jaroWinkler, levenshtein, matchKey, toAsciiDigits } from "../text";

describe("normalize", () => {
  it("lowercases, strips punctuation and collapses spaces", () => {
    expect(normalize("Sharma ji ka ORDER,   Kolar wali site.").heard).toBe("sharma ji ka order kolar wali site");
  });

  it("keeps '.' inside numbers only", () => {
    expect(normalize("net 30.2 ton. ok...").heard).toBe("net 30.2 ton ok");
  });

  it("converts Devanagari digits", () => {
    expect(toAsciiDigits("एमपी २० ३३३३")).toBe("एमपी 20 3333");
    expect(normalize("₹६१").heard).toBe("₹ 61");
  });

  it("splits glued numbers and letters", () => {
    expect(normalize("70MM 30tons MP20GA3333").heard).toBe("70 mm 30 tons mp 20 ga 3333");
    expect(normalize("MP-20-3333").heard).toBe("mp 20 3333");
  });

  it("rewrites spoken 'MP'", () => {
    expect(normalize("एमपी 20 3333").tokens.slice(0, 3)).toEqual(["mp", "20", "3333"]);
    expect(normalize("em pee 20 3333").tokens.slice(0, 3)).toEqual(["mp", "20", "3333"]);
    expect(normalize("M.P. 20 3333").tokens.slice(0, 3)).toEqual(["mp", "20", "3333"]);
  });

  it("removes filler from heard and tokens", () => {
    const n = normalize("umm haan toh acha Sharma ji ka order, uh, अरे वो कोलार");
    expect(n.heard).toBe("sharma ji ka order कोलार");
    expect(n.tokens).not.toContain("haan");
  });

  it("hides 'matlab' from heard but keeps it as a correction marker in tokens", () => {
    const n = normalize("rate 60 matlab 61");
    expect(n.heard).toBe("rate 60 61");
    expect(n.tokens).toEqual(["rate", "60", "matlab", "61"]);
  });

  it("removes honorifics from tokens but not from heard", () => {
    const n = normalize("Sharma ji, Ramesh bhai, Verma sahab, शर्मा जी");
    expect(n.heard).toBe("sharma ji ramesh bhai verma sahab शर्मा जी");
    expect(n.tokens).toEqual(["sharma", "ramesh", "verma", "शर्मा"]);
  });

  it("applies NFC so composed and decomposed nukta compare equal", () => {
    const composed = "गाड़ी"; // ड़ as U+095C
    const decomposed = "गाड़ी"; // ड + nukta
    expect(normalize(composed).tokens).toEqual(normalize(decomposed).tokens);
  });

  it("returns nothing for empty or whitespace", () => {
    expect(normalize("")).toEqual({ heard: "", tokens: [] });
    expect(normalize("  ,.  ")).toEqual({ heard: "", tokens: [] });
  });
});

describe("matchKey", () => {
  it("folds Devanagari spelling variants", () => {
    expect(matchKey("वज़न")).toBe(matchKey("वजन"));
    expect(matchKey("हाँ")).toBe(matchKey("हां"));
    expect(matchKey("ऑर्डर")).toBe(matchKey("आर्डर"));
  });
});

describe("fuzzy distances", () => {
  it("levenshtein", () => {
    expect(levenshtein("rames", "ramesh")).toBe(1);
    expect(levenshtein("kolar", "kolar")).toBe(0);
    expect(levenshtein("", "abc")).toBe(3);
  });
  it("jaro-winkler", () => {
    expect(jaroWinkler("ramesh", "ramesh")).toBe(1);
    expect(jaroWinkler("hoshangabad", "hoshangbad")).toBeGreaterThan(0.88);
    expect(jaroWinkler("kolar", "sehore")).toBeLessThan(0.7);
  });
});
