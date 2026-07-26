import { describe, expect, it } from "vitest";
import { aliasMatch, guardianAliasMatch } from "./aliases";

describe("aliasMatch", () => {
  it("matches a known alias token to its target field", () => {
    expect(aliasMatch("surname")).toBe("last_name");
    expect(aliasMatch("date_of_birth")).toBe("dob");
    expect(aliasMatch("admission_number")).toBe("external_id");
  });

  it("returns null for a token that isn't in the table at all", () => {
    expect(aliasMatch("homeroom_teacher")).toBeNull();
    expect(aliasMatch("locker_number")).toBeNull();
  });

  it("requires an exact (already-normalized) match, not a substring", () => {
    // "surnames" contains "surname" but is not the alias token itself.
    expect(aliasMatch("surnames")).toBeNull();
  });

  it("respects candidateFields — never returns a field outside the caller's allowed list", () => {
    expect(aliasMatch("surname", ["first_name", "dob"])).toBeNull();
    expect(aliasMatch("surname", ["last_name", "dob"])).toBe("last_name");
  });

  it("source_system has no aliases by design (rarely a per-column CSV field)", () => {
    expect(aliasMatch("source_system")).toBeNull(); // exact match is mapping.ts's job, not aliases'
    expect(aliasMatch("source")).toBeNull();
  });
});

describe("guardianAliasMatch", () => {
  it("matches guardian-specific alias tokens, including the one field with no student-side analog", () => {
    expect(guardianAliasMatch("parent_email")).toBe("email");
    expect(guardianAliasMatch("cell")).toBe("phone");
    expect(guardianAliasMatch("child_id")).toBe("student_external_id");
    expect(guardianAliasMatch("relation")).toBe("relationship");
  });

  it("returns null for a token not in the guardian table", () => {
    expect(guardianAliasMatch("locker_number")).toBeNull();
  });

  it("respects candidateFields — never returns a field outside the caller's allowed list", () => {
    expect(guardianAliasMatch("cell", ["email"])).toBeNull();
    expect(guardianAliasMatch("cell", ["phone"])).toBe("phone");
  });
});
