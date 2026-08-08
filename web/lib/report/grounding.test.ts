import { describe, expect, it } from "vitest";
import { buildAcademicContext, formatAttendanceSummary, formatGradedWorkSummary, type GradedWorkItem } from "./grounding";
import type { AttendanceStats } from "@/lib/attendance/history";

describe("formatGradedWorkSummary", () => {
  it("returns an honest empty-state sentence for no graded work", () => {
    expect(formatGradedWorkSummary([])).toBe("No graded work recorded yet this term.");
  });

  it("formats a numeric score with points possible", () => {
    const items: GradedWorkItem[] = [
      { assignmentTitle: "Fractions Quiz", score: 8, pointsPossible: 10, gradeLabel: null },
    ];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Fractions Quiz — 8/10.");
  });

  it("formats a numeric score with no points possible as a bare number", () => {
    const items: GradedWorkItem[] = [{ assignmentTitle: "Spelling Test", score: 19, pointsPossible: null, gradeLabel: null }];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Spelling Test — 19.");
  });

  it("formats a symbolic grade label with no numeric score", () => {
    const items: GradedWorkItem[] = [
      { assignmentTitle: "Reading Reflection", score: null, pointsPossible: null, gradeLabel: "B+" },
    ];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Reading Reflection — B+.");
  });

  it("formats both a score and a grade label together when both are set", () => {
    const items: GradedWorkItem[] = [
      { assignmentTitle: "Term Exam", score: 72, pointsPossible: 100, gradeLabel: "Merit" },
    ];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Term Exam — 72/100, Merit.");
  });

  it("falls back to the bare title when neither score nor label is set", () => {
    const items: GradedWorkItem[] = [{ assignmentTitle: "Group Project", score: null, pointsPossible: null, gradeLabel: null }];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Group Project.");
  });

  it("joins multiple items with semicolons", () => {
    const items: GradedWorkItem[] = [
      { assignmentTitle: "Fractions Quiz", score: 8, pointsPossible: 10, gradeLabel: null },
      { assignmentTitle: "Reading Reflection", score: null, pointsPossible: null, gradeLabel: "B+" },
    ];
    expect(formatGradedWorkSummary(items)).toBe("Recent graded work: Fractions Quiz — 8/10; Reading Reflection — B+.");
  });
});

describe("formatAttendanceSummary", () => {
  it("returns an honest empty-state sentence for zero sessions", () => {
    const stats: AttendanceStats = { total: 0, present: 0, late: 0, absent: 0, excused: 0, presentPct: null };
    expect(formatAttendanceSummary(stats)).toBe("No attendance data recorded yet this term.");
  });

  it("formats a clean full-attendance term with no detail clause", () => {
    const stats: AttendanceStats = { total: 60, present: 60, late: 0, absent: 0, excused: 0, presentPct: 100 };
    expect(formatAttendanceSummary(stats)).toBe("Attendance this term: present 100% (60 of 60 sessions).");
  });

  it("includes absent/late/excused counts only when non-zero", () => {
    const stats: AttendanceStats = { total: 60, present: 56, late: 1, absent: 3, excused: 0, presentPct: 93 };
    expect(formatAttendanceSummary(stats)).toBe("Attendance this term: present 93% (56 of 60 sessions; 3 absent, 1 late).");
  });

  it("includes excused when present", () => {
    const stats: AttendanceStats = { total: 20, present: 18, late: 0, absent: 0, excused: 2, presentPct: 90 };
    expect(formatAttendanceSummary(stats)).toBe("Attendance this term: present 90% (18 of 20 sessions; 2 excused).");
  });
});

describe("buildAcademicContext", () => {
  it("combines both summaries, each degrading independently", () => {
    const result = buildAcademicContext({
      gradedWork: [],
      attendance: { total: 10, present: 9, late: 1, absent: 0, excused: 0, presentPct: 90 },
    });
    expect(result).toBe(
      "No graded work recorded yet this term. Attendance this term: present 90% (9 of 10 sessions; 1 late).",
    );
  });

  it("produces both empty-state sentences when there is nothing at all yet", () => {
    const result = buildAcademicContext({
      gradedWork: [],
      attendance: { total: 0, present: 0, late: 0, absent: 0, excused: 0, presentPct: null },
    });
    expect(result).toBe("No graded work recorded yet this term. No attendance data recorded yet this term.");
  });
});
