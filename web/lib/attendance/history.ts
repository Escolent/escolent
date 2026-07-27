// Escolent attendance — pure attendance-statistics logic (Screen 4's summary
// line, Screen 1's admin completeness tally). No Supabase, no `fetch`.
import type { AttendanceStatus } from "./register";

export interface AttendanceStats {
  total: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  /** Percentage of registers marked "present", rounded to the nearest whole
   * number. `null` when there are no registers to compute a percentage
   * from — never a misleading 0%. */
  presentPct: number | null;
}

/**
 * Powers Screen 4's "Present 94% · 56 of 60 · 3 absent · 1 late" summary.
 * `statuses` is one entry per REGISTER this student had a mark for this
 * term — the denominator is "registers actually taken", never a calendar-
 * day count (design spec §0 Finding 2b: sessions-possible/sessions-
 * attended is the model; a forgotten register never counts for or against
 * any child).
 */
export function computeAttendanceStats(statuses: AttendanceStatus[]): AttendanceStats {
  const total = statuses.length;
  const present = statuses.filter((s) => s === "present").length;
  const late = statuses.filter((s) => s === "late").length;
  const absent = statuses.filter((s) => s === "absent").length;
  const excused = statuses.filter((s) => s === "excused").length;
  const presentPct = total === 0 ? null : Math.round((present / total) * 100);
  return { total, present, late, absent, excused, presentPct };
}

/** The threshold the "which students have missed the most this term" AI
 * query (and Screen 4-adjacent pastoral views, if any are ever built) uses
 * to decide who counts as a notable absentee — matches the finalized
 * Claude Design prototype's own demoed phrasing ("3 or more absences").
 * Named here, not inlined at each call site, so the one number that
 * defines "notable" lives in exactly one place. */
export const NOTABLE_ABSENCE_THRESHOLD = 3;

export interface CompletenessClassInput {
  classId: string;
  className: string;
  teacherName: string | null;
  /** `null` means no register exists for today at all ("Not taken"). */
  registerStatus: "draft" | "submitted" | null;
}

export interface CompletenessTally {
  done: number;
  total: number;
  /** Classes whose register isn't 'submitted' yet today — listed plainly,
   * never sorted or labelled as "late"/"delinquent" (design spec §0 Finding
   * 2c: a neutral tally a human reads, never an accusation the system
   * makes — this is what lets "0 of 40" on a public holiday read correctly
   * instead of crying wolf). */
  outstanding: { classId: string; className: string; teacherName: string | null }[];
}

/** Powers Screen 1's admin-only "Registers taken today: {done} of {total}"
 * line plus its "Still to take" disclosure. Purely a count and a plain
 * list — no AI, deliberately (§7: this stays deterministic even after the
 * ADR-011 assistant addition). */
export function completenessTally(classes: CompletenessClassInput[]): CompletenessTally {
  const done = classes.filter((c) => c.registerStatus === "submitted").length;
  const outstanding = classes
    .filter((c) => c.registerStatus !== "submitted")
    .map((c) => ({ classId: c.classId, className: c.className, teacherName: c.teacherName }));
  return { done, total: classes.length, outstanding };
}
