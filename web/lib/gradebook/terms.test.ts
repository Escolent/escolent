import { describe, expect, it } from "vitest";
import { groupTermsByAcademicYear, resolveCurrentTerm, toDateOnly, type Term } from "./terms";

const term1: Term = { id: "t1", name: "Term 1", starts_on: "2026-01-15", ends_on: "2026-03-20", sort_order: 1 };
const term2: Term = { id: "t2", name: "Term 2", starts_on: "2026-04-08", ends_on: "2026-06-20", sort_order: 2 };
const term3: Term = { id: "t3", name: "Term 3", starts_on: "2026-07-15", ends_on: "2026-09-20", sort_order: 3 };
const term4: Term = { id: "t4", name: "Term 4", starts_on: "2026-10-07", ends_on: "2026-12-05", sort_order: 4 };

function d(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

describe("toDateOnly", () => {
  it("formats a UTC date as YYYY-MM-DD, zero-padded", () => {
    expect(toDateOnly(d("2026-01-05"))).toBe("2026-01-05");
    expect(toDateOnly(new Date(Date.UTC(2026, 8, 9)))).toBe("2026-09-09");
  });
});

describe("resolveCurrentTerm — empty list", () => {
  it("returns null when there are no terms at all", () => {
    expect(resolveCurrentTerm([], d("2026-02-01"))).toBeNull();
  });
});

describe("resolveCurrentTerm — today inside a term", () => {
  it("resolves to the term that contains today", () => {
    const result = resolveCurrentTerm([term1, term2, term3, term4], d("2026-02-01"));
    expect(result?.id).toBe("t1");
  });

  it("resolves correctly for a later term too, not always the first", () => {
    const result = resolveCurrentTerm([term1, term2, term3, term4], d("2026-08-01"));
    expect(result?.id).toBe("t3");
  });
});

describe("resolveCurrentTerm — boundary day inclusivity", () => {
  it("treats the FIRST day of a term as inside it", () => {
    expect(resolveCurrentTerm([term1], d("2026-01-15"))?.id).toBe("t1");
  });

  it("treats the LAST day of a term as inside it", () => {
    expect(resolveCurrentTerm([term1], d("2026-03-20"))?.id).toBe("t1");
  });

  it("does NOT treat the day after a term ends as still inside it — resolves to the very next (back-to-back) term instead", () => {
    // term1 ends 2026-03-20; termAdjacent starts the very next day with no
    // gap at all (a school with no inter-term break). If containment wrongly
    // treated ends_on as inclusive of the FOLLOWING day too, 2026-03-21 would
    // wrongly resolve to term1 instead of correctly containing it in
    // termAdjacent.
    const termAdjacent: Term = { id: "adjacent", name: "Adjacent", starts_on: "2026-03-21", ends_on: "2026-04-01", sort_order: 2 };
    expect(resolveCurrentTerm([term1, termAdjacent], d("2026-03-21"))?.id).toBe("adjacent");
  });
});

describe("resolveCurrentTerm — today in a holiday gap", () => {
  it("falls back to the nearer term when today sits between two terms", () => {
    // 2026-03-25 is 5 days after term1 ends (2026-03-20) and 14 days before
    // term2 starts (2026-04-08) — nearer to term1.
    const result = resolveCurrentTerm([term1, term2], d("2026-03-25"));
    expect(result?.id).toBe("t1");
  });

  it("falls back to the UPCOMING term when today is nearer to its start than to the previous term's end", () => {
    // 2026-04-01 is 12 days after term1 ends and 7 days before term2 starts — nearer to term2.
    const result = resolveCurrentTerm([term1, term2], d("2026-04-01"));
    expect(result?.id).toBe("t2");
  });

  it("falls back to the upcoming term when today is BEFORE the very first term of the year", () => {
    // e.g. importing records in early January, before Term 1 starts on the 15th.
    const result = resolveCurrentTerm([term1, term2, term3, term4], d("2026-01-01"));
    expect(result?.id).toBe("t1");
  });

  it("falls back to the most recent past term when today is AFTER the very last term of the year", () => {
    const result = resolveCurrentTerm([term1, term2, term3, term4], d("2026-12-20"));
    expect(result?.id).toBe("t4");
  });
});

describe("resolveCurrentTerm — ordering by sort_order", () => {
  it("breaks a distance tie by sort_order, not array order", () => {
    // Two terms equidistant from today (5 days each way); array order is
    // reversed relative to sort_order to prove sort_order, not input
    // position, decides the tie.
    const early: Term = { id: "early", name: "Early", starts_on: "2026-01-01", ends_on: "2026-01-10", sort_order: 1 };
    const late: Term = { id: "late", name: "Late", starts_on: "2026-01-20", ends_on: "2026-01-30", sort_order: 2 };
    const result = resolveCurrentTerm([late, early], d("2026-01-15"));
    expect(result?.id).toBe("early");
  });
});

describe("groupTermsByAcademicYear", () => {
  it("groups terms by their starts_on calendar year", () => {
    const term2027: Term = { id: "t5", name: "Term 1", starts_on: "2027-01-14", ends_on: "2027-03-19", sort_order: 1 };
    const groups = groupTermsByAcademicYear([term1, term2, term3, term4, term2027]);
    expect(groups.map((g) => g.year)).toEqual([2027, 2026]);
    expect(groups[1].terms.map((t) => t.id)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("sorts terms within a year by sort_order, regardless of input order", () => {
    const groups = groupTermsByAcademicYear([term3, term1, term4, term2]);
    expect(groups[0].terms.map((t) => t.id)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("returns an empty array for no terms", () => {
    expect(groupTermsByAcademicYear([])).toEqual([]);
  });
});
