import { describe, expect, it } from "vitest";
import { completenessTally, computeAttendanceStats } from "./history";

describe("computeAttendanceStats", () => {
  it("computes counts and a rounded present percentage", () => {
    const stats = computeAttendanceStats([
      "present",
      "present",
      "present",
      "late",
      "absent",
      "absent",
      "excused",
    ]);
    expect(stats).toEqual({ total: 7, present: 3, late: 1, absent: 2, excused: 1, presentPct: 43 });
  });

  it("returns 100% for an all-present term", () => {
    expect(computeAttendanceStats(["present", "present"]).presentPct).toBe(100);
  });

  it("returns null presentPct (not 0) when there are no registers to compute from", () => {
    const stats = computeAttendanceStats([]);
    expect(stats.presentPct).toBeNull();
    expect(stats.total).toBe(0);
  });
});

describe("completenessTally", () => {
  it("counts submitted registers as done and everything else as outstanding", () => {
    const tally = completenessTally([
      { classId: "c1", className: "8A Maths", teacherName: "Ms Dlamini", registerStatus: "submitted" },
      { classId: "c2", className: "9B English", teacherName: "Mr Osei", registerStatus: "draft" },
      { classId: "c3", className: "IB1 Biology", teacherName: null, registerStatus: null },
    ]);
    expect(tally.done).toBe(1);
    expect(tally.total).toBe(3);
    expect(tally.outstanding.map((o) => o.classId)).toEqual(["c2", "c3"]);
  });

  it("is a neutral 0-of-N on a day with no registers at all — never treated as an error", () => {
    const tally = completenessTally([
      { classId: "c1", className: "8A Maths", teacherName: null, registerStatus: null },
    ]);
    expect(tally).toEqual({
      done: 0,
      total: 1,
      outstanding: [{ classId: "c1", className: "8A Maths", teacherName: null }],
    });
  });

  it("handles a school with no classes at all", () => {
    expect(completenessTally([])).toEqual({ done: 0, total: 0, outstanding: [] });
  });
});
