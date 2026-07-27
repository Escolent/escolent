"use client";

// Screen 2 — the speed-critical register (design spec §3 Screen 2). Every
// student defaults to Present; the teacher taps only the exceptions. Client
// state drives the live summary/chip UI; the real write only ever happens
// through the Server Actions (submitAttendanceRegister / approveMarkProposal
// / approveSubmitProposal) — never an optimistic write that lies about
// being saved.
//
// No per-tap autosave (build-plan §2d — same trade-off Gradebook already
// made for mark entry): taps live in this component's own state until
// "Submit register"/"Save changes" is pressed. The one exception is an
// AI-approved single mark (Approve on a "mark" proposal), which DOES write
// immediately — that is the explicit point of the approval gate, not a
// contradiction of §2d's "no passive autosave" rule.
import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { StatusSelect } from "@/components/ui/status-select";
import { AskEscolentBar } from "@/components/attendance/ask-escolent-bar";
import { BUTTON_PRIMARY, INPUT_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import { buildDefaultMarks, summarizeRegister, type AttendanceStatus } from "@/lib/attendance/register";
import { approveMarkProposal, approveSubmitProposal, askAttendanceAssistant, submitAttendanceRegister } from "../actions";
import { initialSubmitRegisterState } from "../state";

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface ExistingMarkInput {
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function RegisterForm({
  classId,
  dateIso,
  students,
  existingMarks,
  registerStatus,
  submittedByName,
  submittedAt,
}: {
  classId: string;
  dateIso: string;
  students: StudentRow[];
  existingMarks: ExistingMarkInput[];
  registerStatus: "draft" | "submitted" | null;
  submittedByName: string | null;
  submittedAt: string | null;
}) {
  const [state, formAction, isPending] = useActionState(submitAttendanceRegister, initialSubmitRegisterState);

  const [statuses, setStatuses] = useState<Record<string, AttendanceStatus>>(() => {
    const base = buildDefaultMarks(students.map((s) => s.id));
    for (const m of existingMarks) base[m.student_id] = m.status;
    return base;
  });
  const [notes, setNotes] = useState<Record<string, string>>(() => {
    const base: Record<string, string> = {};
    for (const m of existingMarks) base[m.student_id] = m.note ?? "";
    return base;
  });

  const isAmend = registerStatus === "submitted";
  const summary = summarizeRegister(students.map((s) => statuses[s.id] ?? "present"));

  return (
    <div className="flex flex-col gap-4">
      <AskEscolentBar
        suggestions={[
          "Who was absent yesterday?",
          "Which students have missed the most this term?",
          "Mark a student late today",
          "Submit the register",
        ]}
        askAction={(query) => askAttendanceAssistant(classId, dateIso, query)}
        onApproveMark={async (studentId, status, generationId) => {
          const result = await approveMarkProposal(classId, dateIso, studentId, status, generationId);
          if (result.result?.kind === "applied") {
            setStatuses((prev) => ({ ...prev, [studentId]: status }));
          }
          return result;
        }}
        onApproveSubmit={async (generationId) => {
          // The CURRENT on-screen state, built fresh right now — not a
          // stale snapshot from when the proposal was first made, so this
          // submits exactly what the visible summary/chips show.
          const marksJson = JSON.stringify(
            students.map((s) => ({ studentId: s.id, status: statuses[s.id] ?? "present", note: notes[s.id] ?? "" })),
          );
          return approveSubmitProposal(classId, dateIso, generationId, marksJson);
        }}
      />

      {isAmend && (
        <p className="text-xs text-muted">
          Submitted{submittedAt ? ` at ${formatTime(submittedAt)}` : ""}
          {submittedByName ? ` by ${submittedByName}` : ""}.
        </p>
      )}

      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="class_id" value={classId} />
        <input type="hidden" name="date" value={dateIso} />
        <input type="hidden" name="student_ids" value={students.map((s) => s.id).join(",")} />

        <div className="sticky top-0 z-10 rounded-lg bg-surface-raised px-4 py-2.5" aria-live="polite">
          <span className="font-mono text-sm text-foreground">
            {summary.total} students · {summary.present} present · {summary.away} away
          </span>
        </div>

        {state.status !== "idle" && state.message && (
          <Alert variant={state.status === "success" ? "success" : "error"}>{state.message}</Alert>
        )}

        <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
          {students.map((s) => {
            const fullName = `${s.first_name} ${s.last_name}`;
            const status = statuses[s.id] ?? "present";
            return (
              <div key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-foreground sm:min-w-40">{fullName}</span>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <StatusSelect
                    studentName={fullName}
                    groupName={`status_${s.id}`}
                    value={status}
                    onChange={(next) => setStatuses((prev) => ({ ...prev, [s.id]: next }))}
                  />
                  {status === "excused" && (
                    <input
                      type="text"
                      name={`note_${s.id}`}
                      value={notes[s.id] ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      placeholder="Reason — optional"
                      aria-label={`${fullName}, reason for excused absence`}
                      className={cn(INPUT_BASE, "min-h-11 sm:min-h-0 sm:w-40")}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-4 border-t border-border bg-bg px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
          <button
            type="submit"
            disabled={isPending}
            aria-busy={isPending || undefined}
            className={cn(BUTTON_PRIMARY, "w-full disabled:opacity-55 sm:w-auto")}
          >
            {isPending ? "Submitting…" : isAmend ? "Save changes" : "Submit register"}
          </button>
        </div>
      </form>
    </div>
  );
}
