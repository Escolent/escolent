import { describe, expect, it } from "vitest";
import { checkGuardianRow, guardianFlagsToErrorText, type GuardianDuplicateCandidate } from "./guardian-confidence";
import type { MappedGuardianRow } from "./guardian-fields";
import type { StudentResolution } from "./guardian-resolution";

const RESOLVED: StudentResolution = { status: "resolved", studentId: "11111111-1111-1111-1111-111111111111" };

describe("checkGuardianRow — clean input", () => {
  it("produces zero flags, confidence 1.000, and status 'mapped' for a clean, resolved row", () => {
    const mapped: MappedGuardianRow = {
      first_name: "Jane",
      last_name: "Okafor",
      email: "jane.okafor@example.com",
      phone: "+27821234567",
      student_external_id: "BP000123",
      relationship: "Mother",
      is_primary: "true",
    };
    const result = checkGuardianRow(mapped, { siblings: [], studentResolution: RESOLVED });
    expect(result.flags).toEqual([]);
    expect(result.confidence).toBe(1);
    expect(result.status).toBe("mapped");
    expect(result.cleaned.first_name).toBe("Jane");
    expect(result.cleaned.last_name).toBe("Okafor");
  });
});

describe("checkGuardianRow — missing required fields", () => {
  it("blocks commit when first_name is missing", () => {
    const result = checkGuardianRow(
      { last_name: "Okafor", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    const flag = result.flags.find((f) => f.category === "missing_required" && f.field === "first_name");
    expect(flag).toBeDefined();
    expect(flag?.blocksCommit).toBe(true);
    expect(result.status).toBe("quarantined");
  });

  it("blocks commit when last_name is only whitespace", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "   ", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    const flag = result.flags.find((f) => f.category === "missing_required" && f.field === "last_name");
    expect(flag).toBeDefined();
    expect(flag?.blocksCommit).toBe(true);
  });

  it("blocks commit when student_external_id is missing, and does NOT also fire unresolved_student", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor" },
      { siblings: [], studentResolution: null },
    );
    const missing = result.flags.find((f) => f.category === "missing_required" && f.field === "student_external_id");
    expect(missing).toBeDefined();
    expect(missing?.blocksCommit).toBe(true);
    expect(result.flags.some((f) => f.category === "unresolved_student")).toBe(false);
  });
});

describe("checkGuardianRow — whitespace (auto-fixed, disclosed, does not alone quarantine)", () => {
  it("trims the name into `cleaned` and discloses it, but stays 'mapped'", () => {
    // email/phone are supplied so this fixture isolates JUST whitespace —
    // otherwise missing_contact (a real, correct flag) would also fire and
    // break the "every flag here is auto-fixed" assertion below.
    const result = checkGuardianRow(
      {
        first_name: "  Jane ",
        last_name: " Okafor  ",
        email: "jane@example.com",
        student_external_id: "BP000123",
      },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.cleaned.first_name).toBe("Jane");
    expect(result.cleaned.last_name).toBe("Okafor");
    expect(result.flags.every((f) => f.severity === "auto-fixed")).toBe(true);
    expect(result.status).toBe("mapped");
    expect(guardianFlagsToErrorText(result.flags)).toContain("Trimmed extra spaces from the first name.");
  });
});

describe("checkGuardianRow — name casing anomaly", () => {
  it("flags an ALL CAPS last name", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "OKAFOR", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "name_casing" && f.field === "last_name")).toBe(true);
    expect(result.status).toBe("quarantined");
  });
});

describe("checkGuardianRow — placeholder contact values (auto-fixed, disclosed)", () => {
  it.each(["N/A", "n/a", "-", "unknown", "TBD", "#REF!"])(
    "replaces the placeholder %s in email with a blank",
    (placeholder) => {
      const result = checkGuardianRow(
        { first_name: "Jane", last_name: "Okafor", email: placeholder, student_external_id: "BP000123" },
        { siblings: [], studentResolution: RESOLVED },
      );
      const flag = result.flags.find((f) => f.category === "placeholder_value" && f.field === "email");
      expect(flag).toBeDefined();
      expect(flag?.severity).toBe("auto-fixed");
      expect(result.cleaned.email).toBe("");
    },
  );

  it("does the same for phone, independently of email", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", phone: "TBD", email: "jane@example.com", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "placeholder_value" && f.field === "phone")).toBe(true);
    expect(result.cleaned.phone).toBe("");
    expect(result.cleaned.email).toBe("jane@example.com");
  });
});

describe("checkGuardianRow — missing contact (flag, not a block)", () => {
  it("flags when both email and phone are blank", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    const flag = result.flags.find((f) => f.category === "missing_contact");
    expect(flag).toBeDefined();
    expect(flag?.blocksCommit).toBeFalsy();
    expect(result.status).toBe("quarantined"); // flagged, but not a hard block
  });

  it("does not fire when only one of email/phone is present", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", email: "jane@example.com", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "missing_contact")).toBe(false);
  });

  it("treats a placeholder as blank for this check too", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", email: "N/A", phone: "unknown", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "missing_contact")).toBe(true);
  });
});

describe("checkGuardianRow — possible duplicate guardian (near-clone)", () => {
  it("fires when a sibling row shares the name but has a DIFFERENT external_id", () => {
    const siblings: GuardianDuplicateCandidate[] = [{ firstName: "Jane", lastName: "Okafor", externalId: "BP000123" }];
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", external_id: "", student_external_id: "BP000456" },
      { siblings, studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "possible_duplicate_guardian")).toBe(true);
  });

  it("does NOT fire for two rows sharing the SAME external_id (the legitimate multi-child household case)", () => {
    const siblings: GuardianDuplicateCandidate[] = [{ firstName: "Jane", lastName: "Okafor", externalId: "BP000123" }];
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", external_id: "BP000123", student_external_id: "BP000456" },
      { siblings, studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "possible_duplicate_guardian")).toBe(false);
  });

  it("does not fire for an unrelated name", () => {
    const siblings: GuardianDuplicateCandidate[] = [{ firstName: "Sam", lastName: "Dlamini", externalId: "BP000999" }];
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", external_id: "BP000123", student_external_id: "BP000456" },
      { siblings, studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "possible_duplicate_guardian")).toBe(false);
  });
});

describe("checkGuardianRow — student resolution (the genuinely new mechanism)", () => {
  it("blocks commit when the student was not found", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", student_external_id: "NOPE999" },
      { siblings: [], studentResolution: { status: "not_found" } },
    );
    const flag = result.flags.find((f) => f.category === "unresolved_student");
    expect(flag).toBeDefined();
    expect(flag?.blocksCommit).toBe(true);
    expect(result.status).toBe("quarantined");
  });

  it("blocks commit when the student external id is ambiguous", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", student_external_id: "DUP001" },
      { siblings: [], studentResolution: { status: "ambiguous" } },
    );
    const flag = result.flags.find((f) => f.category === "ambiguous_student");
    expect(flag).toBeDefined();
    expect(flag?.blocksCommit).toBe(true);
  });

  it("produces no resolution flag when resolved", () => {
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "Okafor", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    expect(result.flags.some((f) => f.category === "unresolved_student" || f.category === "ambiguous_student")).toBe(
      false,
    );
  });
});

describe("checkGuardianRow — confidence scoring", () => {
  it("deducts 0.15 per flag (not per auto-fix), floored at 0", () => {
    // 3 real flags: name_casing (last), missing_contact, and... to hit
    // exactly 3 without also tripping possible_duplicate/resolution, use a
    // resolved student and no siblings.
    const result = checkGuardianRow(
      { first_name: "Jane", last_name: "OKAFOR", student_external_id: "BP000123" },
      { siblings: [], studentResolution: RESOLVED },
    );
    const flagCount = result.flags.filter((f) => f.severity === "flag").length;
    expect(result.confidence).toBeCloseTo(Math.max(0, 1 - flagCount * 0.15), 3);
  });
});
