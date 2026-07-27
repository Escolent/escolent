import { describe, expect, it } from "vitest";
import {
  classAverage,
  countEntry,
  deriveGradeStatus,
  resolveMarkForStorage,
  validateMark,
  weightedTermSummary,
} from "./marks";

describe("validateMark — blank vs zero", () => {
  it("treats an empty string as a valid blank, not zero", () => {
    const result = validateMark("", 50);
    expect(result).toEqual({ ok: true, value: null });
  });

  it("treats whitespace-only input as blank", () => {
    const result = validateMark("   ", 50);
    expect(result).toEqual({ ok: true, value: null });
  });

  it("treats a literal '0' as a real zero score, distinct from blank", () => {
    const result = validateMark("0", 50);
    expect(result).toEqual({ ok: true, value: 0 });
  });
});

describe("validateMark — above/at the maximum", () => {
  it("rejects a mark above the maximum", () => {
    const result = validateMark("51", 50);
    expect(result).toEqual({ ok: false, error: "That's above the maximum of 50." });
  });

  it("accepts a mark exactly AT the maximum", () => {
    const result = validateMark("50", 50);
    expect(result).toEqual({ ok: true, value: 50 });
  });

  it("accepts any non-negative number when there is no declared maximum", () => {
    const result = validateMark("999", null);
    expect(result).toEqual({ ok: true, value: 999 });
  });
});

describe("validateMark — non-numeric input", () => {
  it("rejects letters", () => {
    const result = validateMark("abc", 50);
    expect(result.ok).toBe(false);
  });

  it("rejects a mixed alphanumeric string", () => {
    const result = validateMark("12abc", 50);
    expect(result.ok).toBe(false);
  });
});

describe("validateMark — negative input", () => {
  it("rejects a negative mark", () => {
    const result = validateMark("-5", 50);
    expect(result).toEqual({ ok: false, error: "A mark can't be negative." });
  });
});

describe("validateMark — decimal marks", () => {
  it("accepts a decimal mark within range", () => {
    const result = validateMark("42.5", 50);
    expect(result).toEqual({ ok: true, value: 42.5 });
  });
});

describe("resolveMarkForStorage — numeric assessment (pointsPossible set)", () => {
  it("stores a valid number as score, with gradeLabel left null", () => {
    const result = resolveMarkForStorage("42", 50);
    expect(result).toEqual({ ok: true, value: { score: 42, gradeLabel: null } });
  });

  it("stores blank as both score and gradeLabel null", () => {
    const result = resolveMarkForStorage("", 50);
    expect(result).toEqual({ ok: true, value: { score: null, gradeLabel: null } });
  });

  it("rejects an above-max value, same message as validateMark", () => {
    const result = resolveMarkForStorage("60", 50);
    expect(result).toEqual({ ok: false, error: "That's above the maximum of 50." });
  });
});

describe("resolveMarkForStorage — symbolic assessment (pointsPossible null)", () => {
  it("stores free text as gradeLabel, never runs it through numeric validation", () => {
    // "Level 4" would fail Number() parsing if this were wrongly routed
    // through validateMark -- it must not be.
    const result = resolveMarkForStorage("Level 4", null);
    expect(result).toEqual({ ok: true, value: { score: null, gradeLabel: "Level 4" } });
  });

  it("trims the free-text label", () => {
    const result = resolveMarkForStorage("  Distinction  ", null);
    expect(result).toEqual({ ok: true, value: { score: null, gradeLabel: "Distinction" } });
  });

  it("stores blank as both score and gradeLabel null", () => {
    const result = resolveMarkForStorage("   ", null);
    expect(result).toEqual({ ok: true, value: { score: null, gradeLabel: null } });
  });

  it("never fails for a non-numeric symbolic label", () => {
    const result = resolveMarkForStorage("A+", null);
    expect(result.ok).toBe(true);
  });
});

describe("deriveGradeStatus", () => {
  it("is 'final' when a numeric score is present", () => {
    expect(deriveGradeStatus({ score: 0, gradeLabel: null })).toBe("final");
  });

  it("is 'final' when a symbolic label is present", () => {
    expect(deriveGradeStatus({ score: null, gradeLabel: "A+" })).toBe("final");
  });

  it("is 'ungraded' when both are null (blank)", () => {
    expect(deriveGradeStatus({ score: null, gradeLabel: null })).toBe("ungraded");
  });
});

describe("countEntry", () => {
  it("counts entered/blank correctly for a mixed set", () => {
    expect(countEntry([10, null, 20, null, null, 30])).toEqual({ entered: 3, total: 6, blank: 3 });
  });

  it("treats a real zero as entered, not blank", () => {
    expect(countEntry([0, null])).toEqual({ entered: 1, total: 2, blank: 1 });
  });

  it("handles an empty class", () => {
    expect(countEntry([])).toEqual({ entered: 0, total: 0, blank: 0 });
  });

  it("handles a fully-entered class", () => {
    expect(countEntry([1, 2, 3])).toEqual({ entered: 3, total: 3, blank: 0 });
  });
});

describe("classAverage", () => {
  it("returns null for an empty class (no marks at all)", () => {
    expect(classAverage([])).toBeNull();
  });

  it("returns null when every score is blank", () => {
    expect(classAverage([null, null])).toBeNull();
  });

  it("averages only the non-blank scores, ignoring blanks", () => {
    // (80 + 90) / 2 = 85, the blank must not count as a zero or dilute the mean.
    expect(classAverage([80, null, 90])).toBe(85);
  });

  it("rounds to one decimal place", () => {
    // (10 + 11 + 12) / 3 = 11 exactly, and (10 + 11 + 13)/3 = 11.333... -> 11.3
    expect(classAverage([10, 11, 13])).toBe(11.3);
  });

  it("includes a real zero score in the average", () => {
    // (0 + 100) / 2 = 50 -- a zero is a real mark, not the same as blank.
    expect(classAverage([0, 100])).toBe(50);
  });
});

describe("weightedTermSummary", () => {
  it("returns null when no category has any marks", () => {
    expect(weightedTermSummary([{ weight: 0.4, average: null }, { weight: 0.6, average: null }])).toBeNull();
  });

  it("computes a straightforward weighted average when every category has marks", () => {
    // 0.4*80 + 0.2*90 + 0.4*70 = 32 + 18 + 28 = 78
    const result = weightedTermSummary([
      { weight: 0.4, average: 80 },
      { weight: 0.2, average: 90 },
      { weight: 0.4, average: 70 },
    ]);
    expect(result).toBe(78);
  });

  it("renormalizes weights when a category has no marks yet (e.g. the exam hasn't happened)", () => {
    // Only tests (0.4) and homework (0.2) have marks; exam (0.4) is excluded
    // entirely, not treated as a zero. Renormalized: 0.4/0.6*80 + 0.2/0.6*90
    // = 53.33... + 30 = 83.33... -> 83.3
    const result = weightedTermSummary([
      { weight: 0.4, average: 80 },
      { weight: 0.2, average: 90 },
      { weight: 0.4, average: null },
    ]);
    expect(result).toBe(83.3);
  });

  it("rounds the result to one decimal place", () => {
    const result = weightedTermSummary([
      { weight: 1, average: 10 },
      { weight: 2, average: 11 },
    ]);
    // (1*10 + 2*11) / 3 = 32/3 = 10.666... -> 10.7
    expect(result).toBe(10.7);
  });

  it("ignores a category with zero or negative weight even if it has an average", () => {
    const result = weightedTermSummary([
      { weight: 1, average: 50 },
      { weight: 0, average: 100 },
    ]);
    expect(result).toBe(50);
  });
});
