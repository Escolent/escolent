// Escolent — Attendance register offline queue (R3-04).
//
// REQUIREMENTS.md is explicit that this is a hard usability gate, not a
// nice-to-have: "the attendance feature will be silently abandoned by
// teachers if it is slow" — and the same is true if it fails outright the
// moment a phone loses signal mid-register, which is exactly when a school
// building's dead zones make this most likely to happen.
//
// Same discipline as every other file in lib/attendance/: the DECISION
// logic (what to store, how to key it, how to validate what comes back out)
// is pure and DOM-free, testable in plain Node/vitest with no jsdom. The
// one thing that genuinely cannot be pure — actually touching
// window.localStorage and window.navigator.onLine — lives in
// register-form.tsx, which owns a real `OfflineQueueStorage` (a tiny
// localStorage passthrough) and passes it in, the same "inject the one
// impure dependency" shape guardian-confidence.ts uses for its own
// unavoidable DB read.
//
// Scope: this queues exactly one thing — the manual "Submit register"/"Save
// changes" payload (the same shape submitAttendanceRegister's FormData
// already carries). The AI "Ask Escolent" assistant is NOT queued offline:
// it needs a live model call to produce an answer in the first place, so
// there is nothing meaningful to queue — that gap is inherent to what the
// assistant is (R3-06/R3-09), not a hole in this file's scope.

/** Matches submitAttendanceRegister's own accepted status strings
 * (lib/attendance/register.ts's ATTENDANCE_STATUSES) — duplicated as a
 * plain string union here rather than imported, so this module has zero
 * dependency on anything DOM-adjacent or Supabase-adjacent; it only ever
 * needs to round-trip whatever string was on screen, not validate it against
 * the canonical list a second time (submitAttendanceRegister already does
 * that validation on replay, exactly as it does for a normal live submit). */
export interface QueuedMark {
  studentId: string;
  status: string;
  note: string;
}

export interface QueuedRegisterSubmission {
  classId: string;
  dateIso: string;
  marks: QueuedMark[];
  /** When the teacher actually tapped submit — shown in the "saved offline"
   * indicator so a teacher who queues twice before reconnecting can tell
   * which attempt is the one waiting to sync (the queue only ever holds the
   * latest attempt per class+date; see saveQueuedSubmission). */
  queuedAtIso: string;
}

/** Every key this module writes is namespaced under this prefix, so a
 * future feature that also wants localStorage never collides with it by
 * accident, and so a debugging session can find every queued register with
 * one `Object.keys(localStorage).filter(...)` pass. */
const KEY_PREFIX = "escolent:attendance:offline-queue:";

export function buildQueueKey(classId: string, dateIso: string): string {
  return `${KEY_PREFIX}${classId}:${dateIso}`;
}

/** The minimal shape this module needs from browser storage — narrowed to
 * exactly what's used (not the full Storage interface) so tests can pass a
 * trivial in-memory fake, matching cost-cap.ts's CostCapQueryClient
 * precedent for the same reason. */
export interface OfflineQueueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Queues (or replaces) the pending submission for this class+date. Only one
 * queued submission is ever kept per class+date — a second offline attempt
 * before the first has synced overwrites it, matching the on-screen
 * behaviour a teacher would expect ("what I just tried to submit" is what's
 * waiting to sync, not some earlier attempt).
 *
 * Failures here (e.g. a full/disabled localStorage) are swallowed rather
 * than thrown — see the header comment on why: if we can't even queue it
 * locally, the caller's fallback is the SAME generic failure messaging the
 * rest of the register already uses for a real write failure, not a crash.
 * Returns whether the save actually succeeded, so the caller can choose the
 * right message.
 */
export function saveQueuedSubmission(storage: OfflineQueueStorage, submission: QueuedRegisterSubmission): boolean {
  try {
    storage.setItem(buildQueueKey(submission.classId, submission.dateIso), JSON.stringify(submission));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads back a queued submission, or null if there isn't one. Deliberately
 * tolerant of a corrupted/foreign value at this key (a browser extension, a
 * manual localStorage edit, a future format change) — a parse or shape
 * failure returns null exactly as if nothing were queued, rather than
 * throwing and taking the whole register screen down with it. This is the
 * same "fail to a safe, honest empty state" posture as R6-02/R6-03's
 * not-applicable states elsewhere in this codebase's own design language.
 */
export function loadQueuedSubmission(
  storage: OfflineQueueStorage,
  classId: string,
  dateIso: string,
): QueuedRegisterSubmission | null {
  let raw: string | null;
  try {
    raw = storage.getItem(buildQueueKey(classId, dateIso));
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isQueuedRegisterSubmission(parsed)) return null;
  return parsed;
}

export function clearQueuedSubmission(storage: OfflineQueueStorage, classId: string, dateIso: string): void {
  try {
    storage.removeItem(buildQueueKey(classId, dateIso));
  } catch {
    // Nothing meaningful to do if even removeItem throws — the next
    // successful sync's own clear attempt (or the next saveQueuedSubmission
    // overwriting this same key) is the natural recovery path.
  }
}

function isQueuedRegisterSubmission(value: unknown): value is QueuedRegisterSubmission {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.classId === "string" &&
    typeof v.dateIso === "string" &&
    typeof v.queuedAtIso === "string" &&
    Array.isArray(v.marks) &&
    v.marks.every(
      (m) =>
        typeof m === "object" &&
        m !== null &&
        typeof (m as Record<string, unknown>).studentId === "string" &&
        typeof (m as Record<string, unknown>).status === "string" &&
        typeof (m as Record<string, unknown>).note === "string",
    )
  );
}

/**
 * Rebuilds the exact FormData shape submitAttendanceRegister expects
 * (class_id, date, student_ids, status_<id>, note_<id> — see
 * app/(app)/attendance/[classId]/actions.ts) from a queued submission, so
 * the auto-sync path can call the SAME Server Action a live "Submit
 * register" click would, rather than a second, parallel write path that
 * could drift from it.
 */
export function queuedSubmissionToFormData(submission: QueuedRegisterSubmission): FormData {
  const formData = new FormData();
  formData.set("class_id", submission.classId);
  formData.set("date", submission.dateIso);
  formData.set("student_ids", submission.marks.map((m) => m.studentId).join(","));
  for (const mark of submission.marks) {
    formData.set(`status_${mark.studentId}`, mark.status);
    formData.set(`note_${mark.studentId}`, mark.note);
  }
  return formData;
}
