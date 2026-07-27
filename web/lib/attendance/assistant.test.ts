import { describe, expect, it } from "vitest";
import {
  buildAbsentOnDateAnswer,
  buildMostMissedAnswer,
  matchStudentByName,
  parseAssistantOutput,
  resolveQueryDate,
  UNSUPPORTED_QUERY_ANSWER,
} from "./assistant";

describe("parseAssistantOutput — the hardening boundary", () => {
  it("parses a valid query intent", () => {
    expect(parseAssistantOutput('{"kind":"query","query_type":"absent_on_date","date":"yesterday"}')).toEqual({
      kind: "query",
      queryType: "absent_on_date",
      date: "yesterday",
    });
  });

  it("parses a valid mark intent, trimming the echoed name", () => {
    expect(parseAssistantOutput('{"kind":"mark","student_name_raw":"  Théo Lambert  ","status":"late"}')).toEqual({
      kind: "mark",
      studentNameRaw: "Théo Lambert",
      status: "late",
    });
  });

  it("parses a valid submit intent", () => {
    expect(parseAssistantOutput('{"kind":"submit"}')).toEqual({ kind: "submit" });
  });

  it("strips a markdown code fence before parsing", () => {
    const fenced = '```json\n{"kind":"submit"}\n```';
    expect(parseAssistantOutput(fenced)).toEqual({ kind: "submit" });
  });

  it("falls back to unclear on malformed JSON", () => {
    expect(parseAssistantOutput("not json at all")).toEqual({ kind: "unclear" });
  });

  it("falls back to unclear on a JSON array (not an object)", () => {
    expect(parseAssistantOutput("[1,2,3]")).toEqual({ kind: "unclear" });
  });

  it("falls back to unclear on an unrecognized kind", () => {
    expect(parseAssistantOutput('{"kind":"delete_everything"}')).toEqual({ kind: "unclear" });
  });

  it("falls back to unclear on a mark intent with an invalid status word", () => {
    expect(parseAssistantOutput('{"kind":"mark","student_name_raw":"Priya","status":"expelled"}')).toEqual({
      kind: "unclear",
    });
  });

  it("falls back to unclear on a mark intent with an empty name", () => {
    expect(parseAssistantOutput('{"kind":"mark","student_name_raw":"   ","status":"late"}')).toEqual({
      kind: "unclear",
    });
  });

  it("defaults an unrecognized query_type to 'unsupported' rather than failing closed entirely", () => {
    expect(parseAssistantOutput('{"kind":"query","query_type":"something_new"}')).toEqual({
      kind: "query",
      queryType: "unsupported",
      date: null,
    });
  });

  it("treats extra prose around the JSON as malformed (fails closed, does not try to extract a substring)", () => {
    expect(parseAssistantOutput('Sure! Here is the answer: {"kind":"submit"}')).toEqual({ kind: "unclear" });
  });
});

const ROSTER = [
  { id: "1", name: "Théo Lambert" },
  { id: "2", name: "Daniel Okonkwo" },
  { id: "3", name: "Daniel Owusu" },
  { id: "4", name: "Priya Raghunathan" },
];

describe("matchStudentByName — deterministic, real-roster matching", () => {
  it("matches an exact full name", () => {
    expect(matchStudentByName(ROSTER, "Priya Raghunathan").matches).toEqual([ROSTER[3]]);
  });

  it("matches accent-insensitively (Theo -> Théo)", () => {
    expect(matchStudentByName(ROSTER, "Mark Theo late today").matches.map((m) => m.id)).toEqual(["1"]);
  });

  it("returns every candidate that shares a first name — ambiguous, not guessed", () => {
    const result = matchStudentByName(ROSTER, "Mark Daniel absent");
    expect(result.matches.map((m) => m.id).sort()).toEqual(["2", "3"]);
  });

  it("returns zero matches for a name with no basis on the roster — refuses, does not guess", () => {
    expect(matchStudentByName(ROSTER, "Mark Zephyrine absent").matches).toEqual([]);
  });

  it("returns zero matches for an empty raw name", () => {
    expect(matchStudentByName(ROSTER, "").matches).toEqual([]);
  });

  it("returns zero matches against an empty roster", () => {
    expect(matchStudentByName([], "Priya").matches).toEqual([]);
  });

  it("an exact full-name match wins outright even if a token would also be ambiguous", () => {
    // "Daniel Okonkwo" is an exact match even though "Daniel" alone would
    // match two students.
    expect(matchStudentByName(ROSTER, "Daniel Okonkwo").matches).toEqual([ROSTER[1]]);
  });
});

describe("deterministic query-answer phrasing", () => {
  it("buildAbsentOnDateAnswer — nobody away, register was taken", () => {
    expect(buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 0, registerTaken: true })).toBe(
      "Everyone was present on Fri 24 Jul.",
    );
  });

  it("buildAbsentOnDateAnswer — singular vs plural, and states what's counted", () => {
    expect(buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 1, registerTaken: true })).toBe(
      "1 student was marked away (absent, late, or excused) on Fri 24 Jul.",
    );
    expect(buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 3, registerTaken: true })).toBe(
      "3 students were marked away (absent, late, or excused) on Fri 24 Jul.",
    );
  });

  it("buildAbsentOnDateAnswer — no register taken (class-scoped): never claims everyone was present", () => {
    expect(
      buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 0, registerTaken: false, classLabel: "Year 7 Maths" }),
    ).toBe("No register was taken for Year 7 Maths on Fri 24 Jul.");
  });

  it("buildAbsentOnDateAnswer — no register taken (whole-school, no classLabel): distinct phrasing, still never claims presence", () => {
    expect(buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 0, registerTaken: false })).toBe(
      "No register was taken anywhere on Fri 24 Jul.",
    );
  });

  it("buildAbsentOnDateAnswer — registerTaken:false wins even if awayCount is somehow nonzero (should never happen, but the phrasing must not silently ignore the flag)", () => {
    expect(
      buildAbsentOnDateAnswer({ dateLabel: "Fri 24 Jul", awayCount: 2, registerTaken: false, classLabel: "Year 7 Maths" }),
    ).toBe("No register was taken for Year 7 Maths on Fri 24 Jul.");
  });

  it("buildMostMissedAnswer — nobody notable", () => {
    expect(buildMostMissedAnswer({ notableCount: 0 })).toBe("No students have any recorded absences this term.");
  });

  it("buildMostMissedAnswer — singular vs plural", () => {
    expect(buildMostMissedAnswer({ notableCount: 1 })).toBe("1 student has 3 or more absences this term.");
    expect(buildMostMissedAnswer({ notableCount: 2 })).toBe("2 students have 3 or more absences this term.");
  });

  it("UNSUPPORTED_QUERY_ANSWER is a fixed, non-empty fallback string", () => {
    expect(UNSUPPORTED_QUERY_ANSWER.length).toBeGreaterThan(0);
  });
});

describe("resolveQueryDate", () => {
  it("resolves null/missing to the reference date", () => {
    expect(resolveQueryDate(null, "2026-07-27")).toBe("2026-07-27");
  });

  it("resolves 'today' (any case) to the reference date", () => {
    expect(resolveQueryDate("Today", "2026-07-27")).toBe("2026-07-27");
  });

  it("resolves 'yesterday' to one day before the reference date", () => {
    expect(resolveQueryDate("yesterday", "2026-07-27")).toBe("2026-07-26");
  });

  it("passes through an already-ISO date verbatim", () => {
    expect(resolveQueryDate("2026-07-01", "2026-07-27")).toBe("2026-07-01");
  });

  it("crosses a month boundary correctly", () => {
    expect(resolveQueryDate("yesterday", "2026-08-01")).toBe("2026-07-31");
  });

  it("falls back to the reference date for anything unrecognized", () => {
    expect(resolveQueryDate("last Tuesday", "2026-07-27")).toBe("2026-07-27");
  });
});
