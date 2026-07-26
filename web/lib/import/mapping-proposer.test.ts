import { describe, expect, it } from "vitest";
import { STUDENT_TARGET_FIELDS } from "./confidence";
import { GUARDIAN_TARGET_FIELDS } from "./guardian-fields";
import {
  compareProposals,
  createGuardianMappingProposer,
  createRuleBasedMappingProposer,
  type MappingProposal,
} from "./mapping-proposer";

const proposer = createRuleBasedMappingProposer();
const guardianProposer = createGuardianMappingProposer();

async function propose(header: string) {
  return proposer.proposeMapping(header, [], STUDENT_TARGET_FIELDS);
}

async function proposeGuardian(header: string) {
  return guardianProposer.proposeMapping(header, [], GUARDIAN_TARGET_FIELDS);
}

describe("createRuleBasedMappingProposer — Tier 1 (exact, via guessTargetField)", () => {
  it("still proposes an exact match at full confidence", async () => {
    const [top] = await propose("first_name");
    expect(top).toMatchObject({ targetField: "first_name", tier: "exact", confidence: 1.0 });
  });
});

describe("createRuleBasedMappingProposer — Tier 2 (alias)", () => {
  it("maps common real-world header variants via the alias dictionary", async () => {
    await expect(propose("Surname")).resolves.toMatchObject([{ targetField: "last_name", tier: "alias" }]);
    await expect(propose("Family Name")).resolves.toMatchObject([{ targetField: "last_name", tier: "alias" }]);
    await expect(propose("D.O.B.")).resolves.toMatchObject([{ targetField: "dob", tier: "alias" }]);
    await expect(propose("Student ID")).resolves.toMatchObject([{ targetField: "external_id", tier: "alias" }]);
    await expect(propose("Adm No")).resolves.toMatchObject([{ targetField: "external_id", tier: "alias" }]);
  });
});

describe("createRuleBasedMappingProposer — Tier 3 (fuzzy)", () => {
  it("catches a realistic single-letter-dropped typo via fuzzy matching", async () => {
    const [top] = await propose("Frst Name"); // "first name" missing its 'i'
    expect(top.targetField).toBe("first_name");
    expect(top.tier).toBe("fuzzy");
    expect(top.confidence).toBeGreaterThanOrEqual(0.82);
  });

  it("catches an adjacent-letter-transposition typo (the exact header a live manual walkthrough used)", async () => {
    // "Frist Name" -- caught live via a real CSV upload against the running
    // app before editDistance gained transposition support: it produced
    // NO proposal at all (similarity 0.80 under plain Levenshtein, below
    // the 0.82 floor), rendering identically to a genuinely unmappable
    // column like "Locker Number". This proves the fix holds end-to-end,
    // not just at the string-distance.ts unit level.
    const [top] = await propose("Frist Name");
    expect(top.targetField).toBe("first_name");
    expect(top.tier).toBe("fuzzy");
    expect(top.confidence).toBeGreaterThanOrEqual(0.82);
  });

  it("does NOT hallucinate a field for a header with no real corresponding target", async () => {
    // There is genuinely no "homeroom" field on `students` — proves fuzzy
    // matching doesn't force a match just because *some* field exists.
    await expect(propose("homeroom teacher")).resolves.toEqual([]);
    await expect(propose("Locker Number")).resolves.toEqual([]);
  });
});

describe("createRuleBasedMappingProposer — ranking (the bug caught in plan review)", () => {
  it("keeps the alias proposal over a same-field fuzzy self-match, despite fuzzy's higher raw confidence", async () => {
    // "familyname" is itself one of last_name's alias tokens, so it both
    // (a) exact-matches itself as a fuzzy candidate (similarity 1.0 — the
    // highest a fuzzy match can ever score) AND (b) alias-matches at the
    // fixed 0.9 band. Naive confidence-only ranking would wrongly prefer
    // the fuzzy entry (1.0 > 0.9) even though both name the SAME field —
    // this proves the tier-aware de-dupe picks the higher-trust tier
    // regardless of which one happens to score higher numerically.
    const proposals = await propose("familyname");
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ targetField: "last_name", tier: "alias", confidence: 0.9 });
  });
});

describe("compareProposals — adversarial: a wrong-field fuzzy score numerically HIGHER than a right-field alias score", () => {
  it("still ranks the alias (right-field) proposal first", () => {
    const aliasProposal: MappingProposal = {
      targetField: "last_name",
      tier: "alias",
      confidence: 0.9,
      rationale: "alias: surname",
    };
    const fuzzyProposal: MappingProposal = {
      targetField: "first_name",
      tier: "fuzzy",
      confidence: 0.97, // deliberately higher than the alias proposal's 0.9
      rationale: "fuzzy match (97%) of 'first_name'",
    };

    const ranked = [fuzzyProposal, aliasProposal].sort(compareProposals);

    // This is the exact case a naive `sort by confidence descending` would
    // get wrong: 0.97 > 0.9 would put the wrong-field fuzzy match first.
    expect(ranked[0]).toBe(aliasProposal);
    expect(ranked[1]).toBe(fuzzyProposal);
  });

  it("falls back to confidence as a tie-breaker within the same tier", () => {
    const higherFuzzy: MappingProposal = {
      targetField: "last_name",
      tier: "fuzzy",
      confidence: 0.95,
      rationale: "fuzzy match (95%) of 'last_name'",
    };
    const lowerFuzzy: MappingProposal = {
      targetField: "gender",
      tier: "fuzzy",
      confidence: 0.85,
      rationale: "fuzzy match (85%) of 'sex'",
    };

    const ranked = [lowerFuzzy, higherFuzzy].sort(compareProposals);
    expect(ranked[0]).toBe(higherFuzzy);
  });
});

describe("realistic legacy-SIS header variants (hand-authored fixture)", () => {
  // export_students_csv.py's own headers ARE the canonical target field
  // names (confirmed: its COLUMNS list is exactly the 9 target fields), so
  // there is no real-data corpus in this repo for header-NAME diversity the
  // way Meridian's seed data provides row-VALUE diversity — header text is
  // a file-export-format concept, not something the students table stores.
  // These are hand-authored, plausible real-world variants, same precedent
  // as the evals harness's hand-authored teacher_notes bank.
  const cases: Array<[string, string]> = [
    ["Given Name", "first_name"],
    ["Forename", "first_name"],
    ["Family Name", "last_name"],
    ["Date of Birth", "dob"],
    ["Birthdate", "dob"],
    ["Admission Number", "external_id"],
    ["SIS ID", "external_id"],
    ["Enrolment Status", "enrollment_status"],
    ["Start Date", "admission_date"],
    ["Nickname", "preferred_name"],
    ["Sex", "gender"],
  ];

  it.each(cases)("maps %s -> %s", async (header, expectedField) => {
    const [top] = await propose(header);
    expect(top?.targetField).toBe(expectedField);
  });
});

describe("createGuardianMappingProposer — guardian slice reuses the same tiered engine over its own field list", () => {
  it("proposes exact matches for guardian-only fields with no students-side analog", async () => {
    const [top] = await proposeGuardian("student_external_id");
    expect(top).toMatchObject({ targetField: "student_external_id", tier: "exact" });
  });

  it("maps common guardian-CSV header variants via the guardian alias dictionary", async () => {
    await expect(proposeGuardian("Parent Email")).resolves.toMatchObject([{ targetField: "email", tier: "alias" }]);
    await expect(proposeGuardian("Cell")).resolves.toMatchObject([{ targetField: "phone", tier: "alias" }]);
    await expect(proposeGuardian("Child ID")).resolves.toMatchObject([
      { targetField: "student_external_id", tier: "alias" },
    ]);
  });

  it("never proposes a student-only field (dob, gender, ...) that guardians don't have", async () => {
    const [top] = await proposeGuardian("Date of Birth");
    // "dob"/"date_of_birth" isn't in GUARDIAN_TARGET_FIELDS at all, so this
    // must come back empty rather than accidentally matching some other
    // guardian field via fuzzy/alias leakage across entity boundaries.
    expect(top).toBeUndefined();
  });

  it("does not hallucinate a field for a genuinely guardian-unrelated header", async () => {
    await expect(proposeGuardian("Locker Number")).resolves.toEqual([]);
  });
});
