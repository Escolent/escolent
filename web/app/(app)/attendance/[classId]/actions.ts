"use server";

// Screen 2's writes. Two entry points end up performing the SAME real
// register write (writeRegisterSubmit, below) whether a human typed it
// manually (submitAttendanceRegister, the form's own action) or approved
// an AI "submit" proposal (approveSubmitProposal) — one write path, per
// the build plan. approveMarkProposal is the AI single-mark write path,
// which does NOT go through the full-register submit (it only ever
// touches the one student named in the proposal).
//
// Every write here re-validates class/student membership against the
// caller's OWN school (never trusts a client-supplied id blindly) and
// carries the same optimistic-concurrency guard Gradebook's saveMarks
// established (`updated_at` read-then-conditional-update).
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { ai } from "@escolent/ai-gateway";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { resolveCurrentStaffId } from "@/lib/staff/current-staff";
import {
  ATTENDANCE_STATUSES,
  marksChanged,
  planRegisterSave,
  planSingleMarkSave,
  type AttendanceStatus,
  type ExistingMark,
  type MarkSnapshotEntry,
} from "@/lib/attendance/register";
import {
  buildAbsentOnDateAnswer,
  buildMostMissedAnswer,
  matchStudentByName,
  parseAssistantOutput,
  resolveQueryDate,
  UNSUPPORTED_QUERY_ANSWER,
  type AttendanceStatusWord,
  type RosterStudent,
} from "@/lib/attendance/assistant";
import { NOTABLE_ABSENCE_THRESHOLD } from "@/lib/attendance/history";
import { resolveCurrentTerm, type Term } from "@/lib/terms/terms";
import type { AskProvenance, AskState } from "../ask-state";
import type { SubmitRegisterState } from "./state";

function errorState(message: string): AskState {
  return { status: "error", message, result: null };
}

interface EnrolledStudent {
  id: string;
  name: string;
}

async function fetchEnrolledStudents(
  supabase: SupabaseClient,
  schoolId: string,
  classId: string,
): Promise<EnrolledStudent[]> {
  const { data } = await supabase
    .from("enrolments")
    .select("student_id, students(id, first_name, last_name)")
    .eq("school_id", schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .is("end_date", null)
    .returns<{ student_id: string; students: { id: string; first_name: string; last_name: string } | null }[]>();
  return (data ?? [])
    .map((e) => e.students)
    .filter((s): s is { id: string; first_name: string; last_name: string } => s !== null)
    .map((s) => ({ id: s.id, name: `${s.first_name} ${s.last_name}` }));
}

// ---------------------------------------------------------------------------
// writeRegisterSubmit — the ONE real write behind BOTH the manual "Submit
// register"/"Save changes" button and an AI-approved "submit" proposal.
// `aiGenerationId` is null for a manual submit, the real generation id for
// an AI-approved one — that is the ONLY behavioural difference between the
// two callers; everything else (validation, planning, the amendment-diff
// write) is identical.
// ---------------------------------------------------------------------------
interface WriteSubmitParams {
  supabase: SupabaseClient;
  schoolId: string;
  userId: string;
  classId: string;
  dateIso: string;
  statusByStudent: Map<string, AttendanceStatus>;
  noteByStudent: Map<string, string>;
  aiGenerationId: string | null;
}

interface WriteSubmitResult {
  ok: boolean;
  message: string;
}

async function writeRegisterSubmit(params: WriteSubmitParams): Promise<WriteSubmitResult> {
  const { supabase, schoolId, userId, classId, dateIso, statusByStudent, noteByStudent, aiGenerationId } = params;
  const genericFailure = "We couldn't submit the register — nothing was lost, your marks are still on screen. Try again.";

  const { data: klass } = await supabase
    .from("classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", schoolId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string }>();
  if (!klass) return { ok: false, message: "That class wasn't found (or isn't in your school)." };

  const enrolled = await fetchEnrolledStudents(supabase, schoolId, classId);
  if (enrolled.length === 0) return { ok: false, message: "No students in this class yet." };
  const studentIds = enrolled.map((e) => e.id);

  const now = new Date().toISOString();
  const staffId = await resolveCurrentStaffId(supabase, schoolId, userId);
  const submittedVia: "manual" | "ai_assisted" = aiGenerationId ? "ai_assisted" : "manual";

  const { data: existingRegister } = await supabase
    .from("attendance_registers")
    .select("id, status")
    .eq("school_id", schoolId)
    .eq("class_id", classId)
    .eq("date", dateIso)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; status: "draft" | "submitted" }>();

  let registerId: string;
  let isAmend = false;
  let beforeSnapshot: MarkSnapshotEntry[] = [];

  if (existingRegister) {
    registerId = existingRegister.id;
    isAmend = existingRegister.status === "submitted";

    if (isAmend) {
      // Never frozen (design spec §1): re-submitting an already-submitted
      // register is an AMENDMENT, not a fresh attestation — submitted_by/
      // submitted_at stay exactly as they were from the ORIGINAL submit.
      const { data: currentMarks } = await supabase
        .from("attendance_marks")
        .select("student_id, status, note")
        .eq("school_id", schoolId)
        .eq("register_id", registerId)
        .is("deleted_at", null)
        .returns<MarkSnapshotEntry[]>();
      beforeSnapshot = currentMarks ?? [];

      const { error } = await supabase
        .from("attendance_registers")
        .update({ updated_at: now })
        .eq("id", registerId)
        .eq("school_id", schoolId);
      if (error) return { ok: false, message: genericFailure };
    } else {
      const { error } = await supabase
        .from("attendance_registers")
        .update({
          status: "submitted",
          submitted_by: staffId,
          submitted_at: now,
          submitted_via: submittedVia,
          ai_generation_id: aiGenerationId,
          updated_at: now,
        })
        .eq("id", registerId)
        .eq("school_id", schoolId);
      if (error) return { ok: false, message: genericFailure };
    }
  } else {
    const { data: inserted, error } = await supabase
      .from("attendance_registers")
      .insert({
        school_id: schoolId,
        class_id: classId,
        date: dateIso,
        status: "submitted",
        submitted_by: staffId,
        submitted_at: now,
        submitted_via: submittedVia,
        ai_generation_id: aiGenerationId,
      })
      .select("id")
      .single<{ id: string }>();
    if (error || !inserted) return { ok: false, message: genericFailure };
    registerId = inserted.id;
  }

  const { data: existingMarkRows } = await supabase
    .from("attendance_marks")
    .select("id, student_id, status, note, updated_at")
    .eq("school_id", schoolId)
    .eq("register_id", registerId)
    .is("deleted_at", null)
    .returns<{ id: string; student_id: string; status: AttendanceStatus; note: string | null; updated_at: string }[]>();

  const existingByStudent = new Map<string, ExistingMark>(
    (existingMarkRows ?? []).map((r) => [
      r.student_id,
      { id: r.id, status: r.status, note: r.note, updatedAt: r.updated_at },
    ]),
  );

  const { toInsert, toUpdate } = planRegisterSave({
    studentIds,
    statusByStudent,
    noteByStudent,
    existingByStudent,
    schoolId,
    registerId,
  });

  // Two separate calls, not one bulk upsert — same reason as Gradebook's
  // saveMarks: PostgREST's bulk insert/upsert requires every row to share
  // the same columns, and inserts (no `id`) vs. updates (target an
  // existing `id`) don't.
  //
  // `writtenMarks` accumulates what was ACTUALLY confirmed persisted, not
  // what was merely requested — this is what `afterSnapshot` below gets
  // built from (staff-reviewer fix: the amendment log must describe the
  // real database state, never the submitted/intended one).
  const writtenMarks: MarkSnapshotEntry[] = [];

  if (toInsert.length > 0) {
    const { error } = await supabase.from("attendance_marks").insert(toInsert);
    if (error) return { ok: false, message: genericFailure };
    // A bulk INSERT is all-or-nothing — a WITH CHECK/constraint failure on
    // any row aborts the whole statement rather than silently dropping just
    // that row — so a successful call here means every row in `toInsert`
    // now exists exactly as sent, safe to record as "written".
    for (const row of toInsert) {
      writtenMarks.push({ student_id: row.student_id, status: row.status, note: row.note });
    }
  }

  // Updates go one row at a time so each carries its own `WHERE id = ... AND
  // updated_at = ...` concurrency guard — a bulk upsert can only express
  // "write this row", never "write this row ONLY IF nothing else changed it
  // since I read it".
  let conflict = false;
  for (const item of toUpdate) {
    const { data: updated, error } = await supabase
      .from("attendance_marks")
      .update({ ...item.changes, updated_at: now })
      .eq("id", item.id)
      .eq("school_id", schoolId)
      .eq("updated_at", item.expectedUpdatedAt)
      .select("id")
      .returns<{ id: string }[]>();
    if (error) return { ok: false, message: genericFailure };
    if (!updated || updated.length === 0) {
      // This row was NOT written — someone else changed it since we read
      // it. Do NOT add it to `writtenMarks`: recording it there would claim
      // a database state that was never reached.
      conflict = true;
      continue;
    }
    writtenMarks.push({ student_id: item.studentId, status: item.changes.status, note: item.changes.note });
  }

  // staff-reviewer fix (the most serious finding on this function): the
  // amendment insert MUST run only after this conflict check, never before
  // it. `attendance_register_amendments`' entire purpose is to be a
  // trustworthy record of what actually changed and by whom — writing an
  // amendment for a submission that also failed its concurrency guard would
  // record a before->after transition that was never actually persisted,
  // while the teacher who triggered it is told "reload — nothing was
  // saved". This is the exact bug approveMarkProposal (above) already
  // avoids, by checking its own single-row conflict and returning early
  // BEFORE ever touching attendance_register_amendments; this brings
  // writeRegisterSubmit in line with that same discipline.
  if (conflict) {
    return { ok: false, message: "Someone else changed this register at the same time — reload to see the current values." };
  }

  if (isAmend) {
    // ⚑ JUDGMENT (staff-reviewer's secondary finding on this function): a
    // student who had a mark on this register and has since been
    // UN-ENROLLED from the class still has a live `attendance_marks` row
    // (enrolment ending never deletes past marks), but `writtenMarks` only
    // ever covers `studentIds` — the CURRENTLY enrolled roster, because
    // that's the only set `planRegisterSave` plans a write for. If
    // `beforeSnapshot` (every live mark on this register, fetched before
    // any write) were compared against `afterSnapshot` as-is, an
    // unenrolled student's untouched mark would look like it was REMOVED —
    // a phantom diff describing a change that never happened. The fix:
    // restrict `beforeSnapshot` to the same currently-enrolled set before
    // diffing/storing, so the amendment only ever describes students this
    // write actually touched. Their mark row itself is untouched and
    // remains fully readable in `attendance_marks` and in any EARLIER
    // amendment that legitimately covered them — this only keeps them out
    // of a diff about a write that was never about them.
    const touchedIds = new Set(studentIds);
    const beforeForDiff = beforeSnapshot.filter((m) => touchedIds.has(m.student_id));
    const afterSnapshot: MarkSnapshotEntry[] = writtenMarks;
    if (marksChanged(beforeForDiff, afterSnapshot)) {
      // Deliberately NOT written into `audit_events` — see the migration's
      // own comment (20260727140000_attendance.sql) for why that table's
      // write path is closed to `authenticated` by design. This is an
      // ordinary, RLS-scoped insert into attendance_register_amendments.
      await supabase.from("attendance_register_amendments").insert({
        school_id: schoolId,
        register_id: registerId,
        amended_by: staffId,
        before: beforeForDiff,
        after: afterSnapshot,
      });
    }
  }

  return { ok: true, message: isAmend ? "Register updated." : "Register submitted." };
}

// The manual "Submit register"/"Save changes" button. `useActionState`, not
// throw-on-error, for the same reason as Gradebook's saveMarks: a thrown
// Error would unmount the page and lose every tap the teacher had already
// made.
export async function submitAttendanceRegister(
  _prevState: SubmitRegisterState,
  formData: FormData,
): Promise<SubmitRegisterState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    return { status: "error", message: "Only staff can take a register." };
  }

  const classId = String(formData.get("class_id") ?? "");
  const dateIso = String(formData.get("date") ?? "");
  if (!classId || !dateIso) {
    return { status: "error", message: "Missing class or date." };
  }

  // `student_ids` is a hidden field listing who was on the page when it
  // rendered — used only to know WHICH status_*/note_* fields to read, not
  // trusted as who counts (writeRegisterSubmit re-fetches the real,
  // currently-enrolled roster itself and only plans a row for a student on
  // THAT list).
  const studentIds = String(formData.get("student_ids") ?? "")
    .split(",")
    .filter(Boolean);
  const statusByStudent = new Map<string, AttendanceStatus>();
  const noteByStudent = new Map<string, string>();
  for (const id of studentIds) {
    const raw = String(formData.get(`status_${id}`) ?? "present");
    const status = (ATTENDANCE_STATUSES as readonly string[]).includes(raw) ? (raw as AttendanceStatus) : "present";
    statusByStudent.set(id, status);
    noteByStudent.set(id, String(formData.get(`note_${id}`) ?? ""));
  }

  const supabase = await createClient();
  const result = await writeRegisterSubmit({
    supabase,
    schoolId: membership.schoolId,
    userId: membership.userId,
    classId,
    dateIso,
    statusByStudent,
    noteByStudent,
    aiGenerationId: null,
  });

  revalidatePath(`/attendance/${classId}`);
  revalidatePath("/attendance");

  return { status: result.ok ? "success" : "error", message: result.message };
}

// The AI-approved "submit" proposal. `marksJson` is the CURRENT on-screen
// state (not a stale snapshot from when the proposal was made — the client
// builds it fresh at the moment Approve is clicked), so this submits
// exactly what a manual click of "Submit register" would have. The only
// thing that makes this call different from submitAttendanceRegister is
// `ai_generation_id`, stamped through to the same writeRegisterSubmit.
export async function approveSubmitProposal(
  classId: string,
  dateIso: string,
  generationId: string,
  marksJson: string,
): Promise<AskState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) return errorState("Only staff can submit a register.");

  let parsedMarks: { studentId: string; status: string; note: string }[];
  try {
    parsedMarks = JSON.parse(marksJson);
  } catch {
    return errorState("Couldn't read the current register state — try the Submit register button instead.");
  }

  const statusByStudent = new Map<string, AttendanceStatus>();
  const noteByStudent = new Map<string, string>();
  for (const m of parsedMarks) {
    const status = (ATTENDANCE_STATUSES as readonly string[]).includes(m.status)
      ? (m.status as AttendanceStatus)
      : "present";
    statusByStudent.set(m.studentId, status);
    noteByStudent.set(m.studentId, m.note ?? "");
  }

  const supabase = await createClient();
  const result = await writeRegisterSubmit({
    supabase,
    schoolId: membership.schoolId,
    userId: membership.userId,
    classId,
    dateIso,
    statusByStudent,
    noteByStudent,
    aiGenerationId: generationId,
  });

  revalidatePath(`/attendance/${classId}`);
  revalidatePath("/attendance");

  if (!result.ok) return { status: "error", message: result.message, result: null };
  return { status: "ok", message: null, result: { kind: "applied", message: result.message } };
}

// The AI single-mark approval — writes EXACTLY the one student named in
// the proposal, immediately, with `set_via: "ai_assisted"` + the real
// generation id (RLS standing rule #3: provenance is first-class schema,
// not a UI label). Creates the register as 'draft' if today's register
// doesn't exist yet — the same 'draft' state a half-started manual register
// would be in.
export async function approveMarkProposal(
  classId: string,
  dateIso: string,
  studentId: string,
  status: AttendanceStatusWord,
  generationId: string,
): Promise<AskState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) return errorState("Only staff can approve a mark.");

  const supabase = await createClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string }>();
  if (!klass) return errorState("That class wasn't found (or isn't in your school).");

  // Re-validate enrolment fresh — never trust the client's round-tripped
  // proposal (report/actions.ts / Gradebook's saveMarks re-validation
  // discipline, applied here too).
  const { data: enrolment } = await supabase
    .from("enrolments")
    .select("id")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .eq("student_id", studentId)
    .is("deleted_at", null)
    .is("end_date", null)
    .maybeSingle<{ id: string }>();
  if (!enrolment) return errorState("That student isn't currently enrolled in this class.");

  const staffId = await resolveCurrentStaffId(supabase, membership.schoolId, membership.userId);
  const now = new Date().toISOString();

  const { data: existingRegister } = await supabase
    .from("attendance_registers")
    .select("id, status")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .eq("date", dateIso)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; status: "draft" | "submitted" }>();

  let registerId: string;
  let wasSubmitted = false;
  let beforeSnapshot: MarkSnapshotEntry[] = [];

  if (existingRegister) {
    registerId = existingRegister.id;
    wasSubmitted = existingRegister.status === "submitted";
    if (wasSubmitted) {
      const { data: currentMarks } = await supabase
        .from("attendance_marks")
        .select("student_id, status, note")
        .eq("school_id", membership.schoolId)
        .eq("register_id", registerId)
        .is("deleted_at", null)
        .returns<MarkSnapshotEntry[]>();
      beforeSnapshot = currentMarks ?? [];
    }
  } else {
    const { data: inserted, error } = await supabase
      .from("attendance_registers")
      .insert({ school_id: membership.schoolId, class_id: classId, date: dateIso, status: "draft" })
      .select("id")
      .single<{ id: string }>();
    if (error || !inserted) return errorState("Couldn't start today's register — try again.");
    registerId = inserted.id;
  }

  const { data: existingMarkRow } = await supabase
    .from("attendance_marks")
    .select("id, status, note, updated_at")
    .eq("school_id", membership.schoolId)
    .eq("register_id", registerId)
    .eq("student_id", studentId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; status: AttendanceStatus; note: string | null; updated_at: string }>();

  const existing: ExistingMark | undefined = existingMarkRow
    ? { id: existingMarkRow.id, status: existingMarkRow.status, note: existingMarkRow.note, updatedAt: existingMarkRow.updated_at }
    : undefined;

  const plan = planSingleMarkSave({
    studentId,
    status,
    note: null,
    existing,
    schoolId: membership.schoolId,
    registerId,
    aiGenerationId: generationId,
  });

  if (plan.action === "insert" && plan.insertRow) {
    const { error } = await supabase.from("attendance_marks").insert(plan.insertRow);
    if (error) return errorState("Couldn't save that mark — try again.");
  } else if (plan.action === "update" && plan.updateRow) {
    const { data: updated, error } = await supabase
      .from("attendance_marks")
      .update({ ...plan.updateRow.changes, updated_at: now })
      .eq("id", plan.updateRow.id)
      .eq("school_id", membership.schoolId)
      .eq("updated_at", plan.updateRow.expectedUpdatedAt)
      .select("id")
      .returns<{ id: string }[]>();
    if (error) return errorState("Couldn't save that mark — try again.");
    if (!updated || updated.length === 0) {
      return errorState("Someone else changed this student's mark just now — reload to see the current value.");
    }
  }

  if (wasSubmitted) {
    const alreadyPresent = beforeSnapshot.some((m) => m.student_id === studentId);
    const afterSnapshot: MarkSnapshotEntry[] = alreadyPresent
      ? beforeSnapshot.map((m) => (m.student_id === studentId ? { student_id: studentId, status, note: null } : m))
      : [...beforeSnapshot, { student_id: studentId, status, note: null }];
    if (marksChanged(beforeSnapshot, afterSnapshot)) {
      await supabase.from("attendance_register_amendments").insert({
        school_id: membership.schoolId,
        register_id: registerId,
        amended_by: staffId,
        before: beforeSnapshot,
        after: afterSnapshot,
      });
    }
  }

  revalidatePath(`/attendance/${classId}`);
  revalidatePath("/attendance");

  const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
  return { status: "ok", message: null, result: { kind: "applied", message: `Marked as ${statusLabel}.` } };
}

// ---------------------------------------------------------------------------
// The full-capability "Ask Escolent" call (Screen 2) — query, mark, or
// submit, all naturally scoped to THIS class and date.
// ---------------------------------------------------------------------------
export async function askAttendanceAssistant(classId: string, dateIso: string, query: string): Promise<AskState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) return errorState("Only staff can use the attendance assistant.");
  const trimmed = query.trim();
  if (!trimmed) return errorState("Ask a question first.");

  const supabase = await createClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; name: string }>();
  if (!klass) return errorState("That class wasn't found (or isn't in your school).");

  const enrolled = await fetchEnrolledStudents(supabase, membership.schoolId, classId);
  const roster: RosterStudent[] = enrolled.map((e) => ({ id: e.id, name: e.name }));

  let provenance: AskProvenance;
  let rawOutput: string;
  let generationId: string;
  try {
    const result = await ai.run(
      "attendance.assistant",
      { class_name: klass.name, today: dateIso, query: trimmed, roster_json: JSON.stringify(roster) },
      { supabase, schoolId: membership.schoolId },
    );
    provenance = {
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: result.usage.latencyMs,
      costUsd: result.usage.costUsd,
    };
    rawOutput = typeof result.output === "string" ? result.output : "";
    generationId = result.generationId;
  } catch {
    return errorState("The assistant couldn't answer that just now — try again.");
  }

  const intent = parseAssistantOutput(rawOutput);

  if (intent.kind === "unclear") {
    return { status: "ok", message: null, result: { kind: "info", askedText: trimmed, answerText: UNSUPPORTED_QUERY_ANSWER, provenance } };
  }

  if (intent.kind === "submit") {
    return { status: "ok", message: null, result: { kind: "submit_pending", askedText: trimmed, generationId, provenance } };
  }

  if (intent.kind === "mark") {
    const { matches } = matchStudentByName(roster, intent.studentNameRaw);
    if (matches.length === 0) {
      return {
        status: "ok",
        message: null,
        result: {
          kind: "info",
          askedText: trimmed,
          answerText: `I couldn't find a student matching "${intent.studentNameRaw}" in this class.`,
          provenance,
        },
      };
    }

    // Each candidate's CURRENT status, so a later "Select" (on an ambiguous
    // result) or a direct single match can build its card with no second
    // server round trip.
    let currentStatusByStudent = new Map<string, AttendanceStatusWord>();
    const { data: registerForDate } = await supabase
      .from("attendance_registers")
      .select("id")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .eq("date", dateIso)
      .is("deleted_at", null)
      .maybeSingle<{ id: string }>();
    if (registerForDate) {
      const { data: markRows } = await supabase
        .from("attendance_marks")
        .select("student_id, status")
        .eq("school_id", membership.schoolId)
        .eq("register_id", registerForDate.id)
        .in(
          "student_id",
          matches.map((m) => m.id),
        )
        .is("deleted_at", null)
        .returns<{ student_id: string; status: AttendanceStatusWord }[]>();
      currentStatusByStudent = new Map((markRows ?? []).map((r) => [r.student_id, r.status]));
    }

    if (matches.length === 1) {
      const m = matches[0];
      return {
        status: "ok",
        message: null,
        result: {
          kind: "mark_pending",
          askedText: trimmed,
          studentId: m.id,
          studentName: m.name,
          status: intent.status,
          fromStatus: currentStatusByStudent.get(m.id) ?? null,
          generationId,
          provenance,
        },
      };
    }

    return {
      status: "ok",
      message: null,
      result: {
        kind: "ambiguous",
        askedText: trimmed,
        status: intent.status,
        candidates: matches.map((m) => ({ id: m.id, name: m.name, currentStatus: currentStatusByStudent.get(m.id) ?? null })),
        generationId,
        provenance,
      },
    };
  }

  // intent.kind === "query"
  if (intent.queryType === "unsupported") {
    return { status: "ok", message: null, result: { kind: "info", askedText: trimmed, answerText: UNSUPPORTED_QUERY_ANSWER, provenance } };
  }

  if (intent.queryType === "absent_on_date") {
    const resolvedDate = resolveQueryDate(intent.date, dateIso);
    const { data: reg } = await supabase
      .from("attendance_registers")
      .select("id")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .eq("date", resolvedDate)
      .is("deleted_at", null)
      .maybeSingle<{ id: string }>();
    let awayCount = 0;
    if (reg) {
      const { count } = await supabase
        .from("attendance_marks")
        .select("id", { count: "exact", head: true })
        .eq("school_id", membership.schoolId)
        .eq("register_id", reg.id)
        .neq("status", "present")
        .is("deleted_at", null);
      awayCount = count ?? 0;
    }
    return {
      status: "ok",
      message: null,
      result: {
        kind: "query",
        askedText: trimmed,
        // registerTaken: !!reg — staff-reviewer fix: whether a register
        // exists at all (not just its away count, which defaults to 0
        // either way) is what decides the phrasing.
        answerText: buildAbsentOnDateAnswer({ dateLabel: resolvedDate, awayCount, registerTaken: !!reg, classLabel: klass.name }),
        provenance,
      },
    };
  }

  // most_missed_this_term — this class's current term. Aggregated in
  // Postgres via the attendance_notable_absentees RPC (staff-reviewer fix:
  // this used to fetch every register in the term, then every mark on every
  // one of those registers, into this Server Action just to count in JS —
  // bounded by one class here so the old approach wouldn't break at the
  // scale the school-wide version could, but there's no reason to keep two
  // copies of the same query shape once one of them needed fixing anyway).
  const { data: terms } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, sort_order")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<Term[]>();
  const currentTerm = resolveCurrentTerm(terms ?? [], new Date(`${dateIso}T00:00:00Z`));

  let notableCount = 0;
  if (currentTerm) {
    // NOTE ON TYPING: see the matching comment in attendance/actions.ts's
    // countNotableAbsentees — `.rpc(...).returns<T[]>()` misfires against
    // this project's untyped SupabaseClient, so the cast below stands in
    // for that generic.
    const { data } = await supabase.rpc("attendance_notable_absentees", {
      p_school_id: membership.schoolId,
      p_class_ids: [classId],
      p_start_date: currentTerm.starts_on,
      p_end_date: currentTerm.ends_on,
      p_min_count: NOTABLE_ABSENCE_THRESHOLD,
    });
    const absentees = (data ?? []) as { student_id: string; absence_count: number }[];
    notableCount = absentees.length;
  }

  return {
    status: "ok",
    message: null,
    result: { kind: "query", askedText: trimmed, answerText: buildMostMissedAnswer({ notableCount }), provenance },
  };
}
