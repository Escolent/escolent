// Escolent attendance — pure register/mark planning logic. No Supabase
// import, no `fetch`, nothing async — same discipline as
// web/lib/gradebook/marks.ts (see web/lib/staff/current-staff.ts's header
// for why only these Supabase-free modules get unit tests).
//
// Zero AI here, on purpose (design spec §7 / ADR-011): who was present is a
// human-owned fact, and the actual WRITE is always this same planning logic
// — whether a human typed it manually (Screen 2's form) or clicked Approve
// on an AI proposal (the Ask Escolent bar). The AI assistant
// (web/lib/attendance/assistant.ts) never writes anything itself; it can
// only produce the inputs these functions plan from.

export type AttendanceStatus = "present" | "late" | "absent" | "excused";
export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ["present", "late", "absent", "excused"];

export interface RegisterSummary {
  total: number;
  present: number;
  away: number;
}

/** Powers Screen 2's live "{total} students · {present} present · {away}
 * away" header summary. */
export function summarizeRegister(statuses: AttendanceStatus[]): RegisterSummary {
  const total = statuses.length;
  const present = statuses.filter((s) => s === "present").length;
  return { total, present, away: total - present };
}

/** Every student defaults to Present (design spec §1 — the single decision
 * that buys the <10s metric: the teacher only ever touches exceptions). */
export function buildDefaultMarks(studentIds: string[]): Record<string, AttendanceStatus> {
  return Object.fromEntries(studentIds.map((id) => [id, "present" as AttendanceStatus]));
}

// ---------------------------------------------------------------------------
// planRegisterSave / planSingleMarkSave — the per-student insert/update
// decision, pulled out into pure functions the same way Gradebook's
// planMarkSave was (web/lib/gradebook/marks.ts), for the same two reasons:
// unit-testable without a live Supabase client, and a single place that
// carries the optimistic-concurrency token (`expectedUpdatedAt`) so a save
// can never silently clobber a change it never saw.
// ---------------------------------------------------------------------------

/** One `attendance_marks` row this register already has, as read just
 * before planning. `updatedAt` is the concurrency-guard token, same
 * discipline as Gradebook's ExistingSubmission. */
export interface ExistingMark {
  id: string;
  status: AttendanceStatus;
  note: string | null;
  updatedAt: string;
}

export type MarkProvenance = "manual" | "ai_assisted";

export interface MarkInsertRow {
  school_id: string;
  register_id: string;
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
  set_via: MarkProvenance;
  ai_generation_id: string | null;
}

export interface MarkUpdateChanges {
  status: AttendanceStatus;
  note: string | null;
  set_via: MarkProvenance;
  ai_generation_id: string | null;
}

export interface MarkUpdatePlan {
  id: string;
  studentId: string;
  /** The `updated_at` this update's `WHERE` clause must still match. */
  expectedUpdatedAt: string;
  changes: MarkUpdateChanges;
}

export interface RegisterSavePlan {
  toInsert: MarkInsertRow[];
  toUpdate: MarkUpdatePlan[];
}

/** A note only ever means something on an 'excused' mark (design spec §3
 * Screen 2 — the reason field only appears for Excused); any other status
 * discards a stray note rather than persisting a leftover value from a
 * status the teacher has since changed away from. */
function resolveNote(status: AttendanceStatus, rawNote: string | undefined): string | null {
  if (status !== "excused") return null;
  const trimmed = (rawNote ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Builds the exact inserts/updates for a full-register submit (Screen 2's
 * "Submit register"/"Save changes", and the deterministic write behind an
 * AI "submit" approval) — every visible student's status, in one plan.
 */
export function planRegisterSave(params: {
  studentIds: string[];
  statusByStudent: Map<string, AttendanceStatus>;
  noteByStudent: Map<string, string>;
  existingByStudent: Map<string, ExistingMark>;
  schoolId: string;
  registerId: string;
}): RegisterSavePlan {
  const { studentIds, statusByStudent, noteByStudent, existingByStudent, schoolId, registerId } = params;
  const toInsert: MarkInsertRow[] = [];
  const toUpdate: MarkUpdatePlan[] = [];

  for (const studentId of studentIds) {
    const status = statusByStudent.get(studentId) ?? "present";
    const note = resolveNote(status, noteByStudent.get(studentId));
    const existing = existingByStudent.get(studentId);

    if (existing !== undefined) {
      toUpdate.push({
        id: existing.id,
        studentId,
        expectedUpdatedAt: existing.updatedAt,
        changes: { status, note, set_via: "manual", ai_generation_id: null },
      });
    } else {
      toInsert.push({
        school_id: schoolId,
        register_id: registerId,
        student_id: studentId,
        status,
        note,
        set_via: "manual",
        ai_generation_id: null,
      });
    }
  }

  return { toInsert, toUpdate };
}

export interface SingleMarkPlan {
  action: "insert" | "update";
  insertRow?: MarkInsertRow;
  updateRow?: MarkUpdatePlan;
}

/**
 * Plans ONE student's mark write — the AI mark-approval path (Screen 2's Ask
 * Escolent bar), which touches exactly the one student named in the
 * proposal, never the rest of the register. Shares the same row shape as
 * planRegisterSave so both call sites write through identical Supabase
 * calls; the only difference is provenance (`set_via: "ai_assisted"` plus
 * the real `ai_generation_id`, never null here).
 */
export function planSingleMarkSave(params: {
  studentId: string;
  status: AttendanceStatus;
  note: string | null;
  existing: ExistingMark | undefined;
  schoolId: string;
  registerId: string;
  aiGenerationId: string;
}): SingleMarkPlan {
  const { studentId, status, note, existing, schoolId, registerId, aiGenerationId } = params;
  const resolvedNote = status === "excused" ? note : null;

  if (existing !== undefined) {
    return {
      action: "update",
      updateRow: {
        id: existing.id,
        studentId,
        expectedUpdatedAt: existing.updatedAt,
        changes: { status, note: resolvedNote, set_via: "ai_assisted", ai_generation_id: aiGenerationId },
      },
    };
  }
  return {
    action: "insert",
    insertRow: {
      school_id: schoolId,
      register_id: registerId,
      student_id: studentId,
      status,
      note: resolvedNote,
      set_via: "ai_assisted",
      ai_generation_id: aiGenerationId,
    },
  };
}

// ---------------------------------------------------------------------------
// Amendment-history diffing — feeds attendance_register_amendments (§2c of
// the build plan: a full before/after table, not a last-writer-wins column,
// because the ordinary `authenticated`-facing audit_events path is closed
// by design — see the migration's own comment).
// ---------------------------------------------------------------------------

export interface MarkSnapshotEntry {
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
}

/** True if two mark snapshots differ in any way. Used to decide whether an
 * amendment row is worth writing at all — a "Save changes" that produced no
 * actual change (e.g. the teacher opened the register and immediately
 * re-submitted) should not create a no-op history entry. */
export function marksChanged(before: MarkSnapshotEntry[], after: MarkSnapshotEntry[]): boolean {
  const key = (m: MarkSnapshotEntry): string => `${m.student_id}:${m.status}:${m.note ?? ""}`;
  const beforeSet = new Set(before.map(key));
  const afterSet = new Set(after.map(key));
  if (beforeSet.size !== afterSet.size) return true;
  for (const k of beforeSet) {
    if (!afterSet.has(k)) return true;
  }
  return false;
}
