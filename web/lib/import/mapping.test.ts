import { describe, expect, it } from "vitest";
import { buildMappedRow, guessTargetField, toNullable } from "./mapping";

describe("guessTargetField", () => {
  it("matches a header that is already a target field name", () => {
    expect(guessTargetField("first_name")).toBe("first_name");
  });

  it("matches case-insensitively and normalizes punctuation/spaces", () => {
    expect(guessTargetField("First Name")).toBe("first_name");
    expect(guessTargetField("DOB")).toBe("dob");
    expect(guessTargetField("Enrollment-Status")).toBe("enrollment_status");
  });

  it("returns '' (skip) for a header with no matching target", () => {
    expect(guessTargetField("homeroom teacher")).toBe("");
  });
});

describe("buildMappedRow", () => {
  it("maps each header's cell to its chosen target field", () => {
    const mapped = buildMappedRow(
      { First: "Jane", Last: "Doe", Status: "enrolled" },
      { First: "first_name", Last: "last_name", Status: "enrollment_status" },
      "legacy export",
    );
    expect(mapped).toEqual({
      first_name: "Jane",
      last_name: "Doe",
      enrollment_status: "enrolled",
      source_system: "legacy export",
    });
  });

  it("ignores a header mapped to 'skip' (empty target)", () => {
    const mapped = buildMappedRow({ First: "Jane", Notes: "ignore me" }, { First: "first_name", Notes: "" }, "x");
    // source_system is always populated (falls back to the batch default
    // when no column supplies it) -- see the dedicated fallback tests below.
    expect(mapped).toEqual({ first_name: "Jane", source_system: "x" });
  });

  it("falls back to the batch's source_system only when the row's own is blank", () => {
    const withOwn = buildMappedRow({ Src: "excel_import_2019" }, { Src: "source_system" }, "legacy export (default)");
    expect(withOwn.source_system).toBe("excel_import_2019");

    const blank = buildMappedRow({ Src: "" }, { Src: "source_system" }, "legacy export (default)");
    expect(blank.source_system).toBe("legacy export (default)");

    const unmapped = buildMappedRow({ First: "Jane" }, { First: "first_name" }, "legacy export (default)");
    expect(unmapped.source_system).toBe("legacy export (default)");
  });
});

describe("toNullable", () => {
  it("turns undefined into null", () => {
    expect(toNullable(undefined)).toBeNull();
  });

  it("turns a blank/whitespace-only string into null", () => {
    expect(toNullable("")).toBeNull();
    expect(toNullable("   ")).toBeNull();
  });

  it("passes a real value through UNCHANGED (no silent trim on non-name fields)", () => {
    expect(toNullable(" male ")).toBe(" male ");
  });
});
