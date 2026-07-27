import { describe, expect, it } from "vitest";
import {
  buildDefaultMarks,
  marksChanged,
  planRegisterSave,
  planSingleMarkSave,
  summarizeRegister,
  type ExistingMark,
} from "./register";

describe("summarizeRegister", () => {
  it("counts present vs away", () => {
    expect(summarizeRegister(["present", "present", "late", "absent", "excused"])).toEqual({
      total: 5,
      present: 2,
      away: 3,
    });
  });

  it("handles all-present", () => {
    expect(summarizeRegister(["present", "present"])).toEqual({ total: 2, present: 2, away: 0 });
  });

  it("handles an empty class", () => {
    expect(summarizeRegister([])).toEqual({ total: 0, present: 0, away: 0 });
  });
});

describe("buildDefaultMarks", () => {
  it("defaults every student to present", () => {
    expect(buildDefaultMarks(["s1", "s2"])).toEqual({ s1: "present", s2: "present" });
  });

  it("returns an empty object for no students", () => {
    expect(buildDefaultMarks([])).toEqual({});
  });
});

describe("planRegisterSave", () => {
  const base = {
    studentIds: ["s1", "s2", "s3"],
    schoolId: "school-a",
    registerId: "register-1",
  };

  it("inserts a new mark for a student with no existing row", () => {
    const plan = planRegisterSave({
      ...base,
      statusByStudent: new Map([["s1", "absent"] as const]),
      noteByStudent: new Map(),
      existingByStudent: new Map(),
    });
    expect(plan.toInsert).toHaveLength(3);
    const s1 = plan.toInsert.find((r) => r.student_id === "s1");
    expect(s1).toMatchObject({ status: "absent", note: null, set_via: "manual", ai_generation_id: null });
  });

  it("defaults an unlisted student to present", () => {
    const plan = planRegisterSave({
      ...base,
      statusByStudent: new Map(),
      noteByStudent: new Map(),
      existingByStudent: new Map(),
    });
    expect(plan.toInsert.every((r) => r.status === "present")).toBe(true);
  });

  it("updates a student who already has a mark, carrying the concurrency token", () => {
    const existing: Map<string, ExistingMark> = new Map([
      ["s1", { id: "mark-1", status: "present", note: null, updatedAt: "2026-07-27T08:00:00Z" }],
    ]);
    const plan = planRegisterSave({
      ...base,
      studentIds: ["s1"],
      statusByStudent: new Map([["s1", "late"] as const]),
      noteByStudent: new Map(),
      existingByStudent: existing,
    });
    expect(plan.toUpdate).toEqual([
      {
        id: "mark-1",
        studentId: "s1",
        expectedUpdatedAt: "2026-07-27T08:00:00Z",
        changes: { status: "late", note: null, set_via: "manual", ai_generation_id: null },
      },
    ]);
  });

  it("keeps a note only for an excused mark, discarding it for any other status", () => {
    const plan = planRegisterSave({
      ...base,
      studentIds: ["s1", "s2"],
      statusByStudent: new Map([
        ["s1", "excused"],
        ["s2", "absent"],
      ]),
      noteByStudent: new Map([
        ["s1", "Doctor's note"],
        ["s2", "should be discarded"],
      ]),
      existingByStudent: new Map(),
    });
    expect(plan.toInsert.find((r) => r.student_id === "s1")?.note).toBe("Doctor's note");
    expect(plan.toInsert.find((r) => r.student_id === "s2")?.note).toBeNull();
  });

  it("treats a blank/whitespace-only note as no note", () => {
    const plan = planRegisterSave({
      ...base,
      studentIds: ["s1"],
      statusByStudent: new Map([["s1", "excused"]]),
      noteByStudent: new Map([["s1", "   "]]),
      existingByStudent: new Map(),
    });
    expect(plan.toInsert[0].note).toBeNull();
  });
});

describe("planSingleMarkSave — the AI mark-approval write path", () => {
  it("inserts a brand-new mark with ai_assisted provenance", () => {
    const plan = planSingleMarkSave({
      studentId: "s1",
      status: "late",
      note: null,
      existing: undefined,
      schoolId: "school-a",
      registerId: "register-1",
      aiGenerationId: "gen-1",
    });
    expect(plan.action).toBe("insert");
    expect(plan.insertRow).toMatchObject({ status: "late", set_via: "ai_assisted", ai_generation_id: "gen-1" });
  });

  it("updates an existing mark, carrying its concurrency token", () => {
    const plan = planSingleMarkSave({
      studentId: "s1",
      status: "absent",
      note: null,
      existing: { id: "mark-1", status: "present", note: null, updatedAt: "2026-07-27T08:00:00Z" },
      schoolId: "school-a",
      registerId: "register-1",
      aiGenerationId: "gen-2",
    });
    expect(plan.action).toBe("update");
    expect(plan.updateRow).toEqual({
      id: "mark-1",
      studentId: "s1",
      expectedUpdatedAt: "2026-07-27T08:00:00Z",
      changes: { status: "absent", note: null, set_via: "ai_assisted", ai_generation_id: "gen-2" },
    });
  });

  it("drops a note for any non-excused status even if one was somehow supplied", () => {
    const plan = planSingleMarkSave({
      studentId: "s1",
      status: "late",
      note: "stray note",
      existing: undefined,
      schoolId: "school-a",
      registerId: "register-1",
      aiGenerationId: "gen-1",
    });
    expect(plan.insertRow?.note).toBeNull();
  });
});

describe("marksChanged", () => {
  it("is false when before and after are identical (order-independent)", () => {
    const before = [
      { student_id: "s1", status: "present" as const, note: null },
      { student_id: "s2", status: "absent" as const, note: null },
    ];
    const after = [
      { student_id: "s2", status: "absent" as const, note: null },
      { student_id: "s1", status: "present" as const, note: null },
    ];
    expect(marksChanged(before, after)).toBe(false);
  });

  it("is true when a status changed", () => {
    const before = [{ student_id: "s1", status: "absent" as const, note: null }];
    const after = [{ student_id: "s1", status: "late" as const, note: null }];
    expect(marksChanged(before, after)).toBe(true);
  });

  it("is true when a note changed on an otherwise-identical status", () => {
    const before = [{ student_id: "s1", status: "excused" as const, note: "Dentist" }];
    const after = [{ student_id: "s1", status: "excused" as const, note: "Doctor" }];
    expect(marksChanged(before, after)).toBe(true);
  });

  it("is true when the set of students differs", () => {
    const before = [{ student_id: "s1", status: "present" as const, note: null }];
    const after = [
      { student_id: "s1", status: "present" as const, note: null },
      { student_id: "s2", status: "present" as const, note: null },
    ];
    expect(marksChanged(before, after)).toBe(true);
  });
});
