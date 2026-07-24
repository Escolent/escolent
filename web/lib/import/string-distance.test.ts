import { describe, expect, it } from "vitest";
import { editDistance, fuzzyMatch, similarity } from "./string-distance";

describe("editDistance", () => {
  it("is 0 for identical strings", () => {
    expect(editDistance("first_name", "first_name")).toBe(0);
  });

  it("matches the well-known kitten/sitting Levenshtein example (distance 3, no transposition involved)", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
  });

  it("handles one empty string as the length of the other", () => {
    expect(editDistance("", "abc")).toBe(3);
    expect(editDistance("abc", "")).toBe(3);
  });

  it("scores an adjacent-character transposition as ONE edit, not two", () => {
    // "ab" -> "ba" is a single swap. Plain Levenshtein would say 2
    // (substitute both, or delete+insert) -- the whole point of this
    // Damerau/OSA variant is that a transposition costs 1.
    expect(editDistance("ab", "ba")).toBe(1);
    // The real-world case this was added for: "frist_name" is "first_name"
    // with the 'i' and 'r' swapped -- one transposition, distance 1, NOT 2.
    expect(editDistance("frist_name", "first_name")).toBe(1);
  });
});

describe("similarity", () => {
  it("is 1 for identical strings, including two empty strings", () => {
    expect(similarity("dob", "dob")).toBe(1);
    expect(similarity("", "")).toBe(1);
  });

  it("is 0 when one string is empty and the other is not", () => {
    expect(similarity("", "dob")).toBe(0);
  });

  it("stays within [0, 1]", () => {
    const s = similarity("first_name", "xxxxxxxxxx");
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });
});

describe("fuzzyMatch", () => {
  it("catches a realistic single-letter-dropped typo above the similarity floor", () => {
    // "frst_name" = "first_name" with the 'i' dropped — a single deletion,
    // similarity 0.9 on a 10-char string, comfortably above the default 0.82.
    const result = fuzzyMatch("frst_name", ["first_name", "last_name", "dob"]);
    expect(result).not.toBeNull();
    expect(result?.candidate).toBe("first_name");
    expect(result?.score).toBeGreaterThanOrEqual(0.82);
  });

  it("catches a realistic adjacent-letter-transposition typo (caught live, real CSV upload)", () => {
    // "frist_name" = "first_name" with 'i' and 'r' swapped. Under plain
    // Levenshtein this is distance 2 (similarity 0.80) -- BELOW the 0.82
    // floor, which is exactly what a live manual walkthrough caught: the
    // header "Frist Name" got no pre-select AND no rationale hint at all,
    // indistinguishable from a genuinely unmappable column. With
    // editDistance's transposition move this is distance 1 (similarity 0.9).
    const result = fuzzyMatch("frist_name", ["first_name", "last_name", "dob"]);
    expect(result).not.toBeNull();
    expect(result?.candidate).toBe("first_name");
    expect(result?.score).toBeGreaterThanOrEqual(0.82);
  });

  it("returns null when nothing clears the threshold", () => {
    expect(fuzzyMatch("homeroom_teacher", ["first_name", "last_name", "dob", "gender"])).toBeNull();
  });

  // The short-string trap this guard exists for: naive edit distance makes
  // "id" and "dob" look deceptively close (a 1-2 character edit reads as a
  // huge fraction of a 2-3 character string), which would wrongly fuzzy-map
  // an external_id-style header onto dob (or vice versa) without a length floor.
  it("never fuzzy-matches when the header is shorter than minLength", () => {
    expect(fuzzyMatch("id", ["dob"])).toBeNull();
  });

  it("never fuzzy-matches against a candidate shorter than minLength", () => {
    expect(fuzzyMatch("identity", ["id"])).toBeNull();
  });

  it("respects a custom minLength override", () => {
    expect(fuzzyMatch("ab", ["ab"])).toBeNull(); // shorter than the default floor of 4
    expect(fuzzyMatch("ab", ["ab"], { minLength: 1 })).toEqual({ candidate: "ab", score: 1 });
  });

  it("respects a custom threshold override", () => {
    // Real similarity here is 0.9 — passes the default 0.82 floor but not an
    // unrealistically strict 0.999 one, and a permissive 0.5 floor still finds it.
    expect(fuzzyMatch("frst_name", ["first_name"], { threshold: 0.999 })).toBeNull();
    expect(fuzzyMatch("frst_name", ["first_name"], { threshold: 0.5 })).not.toBeNull();
  });

  it("picks the single best candidate when more than one clears the floor", () => {
    // "lat_name" = "last_name" with the 's' dropped — a single deletion,
    // clearly closer to "last_name" than to "first_name".
    const result = fuzzyMatch("lat_name", ["last_name", "first_name"]);
    expect(result?.candidate).toBe("last_name");
  });
});
