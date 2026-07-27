import { describe, expect, it } from "vitest";
import { isEditableProvenance, provenanceLabel } from "./provenance";

describe("provenanceLabel", () => {
  it("labels null as 'Entered here'", () => {
    expect(provenanceLabel(null)).toBe("Entered here");
  });

  it("labels 'manual' as 'Entered here'", () => {
    expect(provenanceLabel("manual")).toBe("Entered here");
  });

  it("labels 'google_classroom' as 'Google Classroom'", () => {
    expect(provenanceLabel("google_classroom")).toBe("Google Classroom");
  });

  it("labels any other value as 'From an assignment'", () => {
    expect(provenanceLabel("some_future_lms")).toBe("From an assignment");
  });
});

describe("isEditableProvenance", () => {
  it("is editable when null (entered here)", () => {
    expect(isEditableProvenance(null)).toBe(true);
  });

  it("is editable when 'manual'", () => {
    expect(isEditableProvenance("manual")).toBe(true);
  });

  it("is NOT editable when 'google_classroom' — one-way sync, edit it there", () => {
    expect(isEditableProvenance("google_classroom")).toBe(false);
  });

  it("is editable for any other source (forward-compatible default)", () => {
    expect(isEditableProvenance("some_future_lms")).toBe(true);
  });
});
