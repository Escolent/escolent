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
//
// R3-04 offline handling: when the device has no connection at submit time,
// this form does NOT attempt the Server Action at all (that would just hang
// or throw a raw fetch failure into the nearest error boundary — see
// offline-queue.ts's header for why). Instead it queues the exact submit
// payload in localStorage (lib/attendance/offline-queue.ts, kept DOM-free
// and unit-tested there) and shows the "saved offline, will sync" notice
// R3-04 requires verbatim — never a failure message. A `online` listener
// (plus a check on mount, for "was already offline when this page loaded")
// replays the queued payload through the SAME submitAttendanceRegister
// Server Action a live click would use, the moment connectivity returns.
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { StatusSelect } from "@/components/ui/status-select";
import { AskEscolentBar } from "@/components/attendance/ask-escolent-bar";
import { BUTTON_PRIMARY, INPUT_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import { buildDefaultMarks, summarizeRegister, type AttendanceStatus } from "@/lib/attendance/register";
import {
  clearQueuedSubmission,
  loadQueuedSubmission,
  queuedSubmissionToFormData,
  saveQueuedSubmission,
  type QueuedRegisterSubmission,
} from "@/lib/attendance/offline-queue";
import { approveMarkProposal, approveSubmitProposal, askAttendanceAssistant, submitAttendanceRegister } from "../actions";
import { initialSubmitRegisterState } from "../state";

type OfflineSyncStatus = "idle" | "queued" | "syncing" | "synced" | "sync-failed";

interface OfflineSyncState {
  status: OfflineSyncStatus;
  message: string | null;
}

const OFFLINE_SYNC_IDLE: OfflineSyncState = { status: "idle", message: null };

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
  const router = useRouter();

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

  // R3-04 offline state. Separate from `state` (useActionState's own
  // success/error pair) on purpose: `state` only ever changes as a result
  // of the form's native action actually running, which a queued-offline
  // submit deliberately never triggers (see the onSubmit handler below) —
  // reusing `state` for the offline case would mean either faking a
  // useActionState transition or losing the real action's own error
  // reporting. Two independent pieces of status, rendered as at most one
  // visible Alert (offlineSync takes priority when it's non-idle), is
  // simpler than merging them into one shape that has to represent both.
  const [offlineSync, setOfflineSync] = useState<OfflineSyncState>(OFFLINE_SYNC_IDLE);
  const syncInFlightRef = useRef(false);

  const isAmend = registerStatus === "submitted";
  const summary = summarizeRegister(students.map((s) => statuses[s.id] ?? "present"));

  // Attempts to replay a queued offline submission through the SAME
  // Server Action a live click uses. Guarded by syncInFlightRef against
  // overlapping calls (React StrictMode's double-effect-invocation in dev,
  // plus the mount check and the 'online' listener both being able to fire
  // close together on a real reconnect).
  async function trySyncQueuedSubmission() {
    if (syncInFlightRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const queued: QueuedRegisterSubmission | null = loadQueuedSubmission(window.localStorage, classId, dateIso);
    if (!queued) return;

    syncInFlightRef.current = true;
    setOfflineSync({ status: "syncing", message: "Syncing your offline register…" });
    try {
      const result = await submitAttendanceRegister(initialSubmitRegisterState, queuedSubmissionToFormData(queued));
      if (result.status === "success") {
        clearQueuedSubmission(window.localStorage, classId, dateIso);
        setOfflineSync({ status: "synced", message: result.message ?? "Synced." });
        // Pulls fresh existingMarks/registerStatus/submittedAt from the
        // server so the screen reflects what was just synced — the queued
        // submission was built from THIS component's own state, so nothing
        // visually changes except the "submitted"/amend banner and the
        // offline notice itself.
        router.refresh();
      } else {
        // Left queued on purpose — the next reconnect (or next mount) gets
        // another attempt. R3-04 governs the offline->reconnect path, not
        // every possible sync failure reason, so this stays a gentle,
        // retry-eligible notice rather than a dead end.
        setOfflineSync({
          status: "sync-failed",
          message: "Couldn't sync your offline register yet — we'll keep trying when you're back online.",
        });
      }
    } catch {
      setOfflineSync({
        status: "sync-failed",
        message: "Couldn't sync your offline register yet — we'll keep trying when you're back online.",
      });
    } finally {
      syncInFlightRef.current = false;
    }
  }

  useEffect(() => {
    // Covers "this page loaded with something already queued from an
    // earlier offline attempt" — whether that's because connectivity
    // returned while the tab was closed, or the tab has been open the
    // whole time and just now came back online (the 'online' listener
    // below covers that second case too; this call is a no-op if nothing
    // is queued or the device is still offline). Deferred a microtask past
    // the effect's own synchronous body (react-hooks/set-state-in-effect) —
    // trySyncQueuedSubmission's first branch can set state before its own
    // first `await`, which the lint rule (correctly) treats as "setState
    // synchronously within an effect" if called directly here.
    queueMicrotask(() => void trySyncQueuedSubmission());

    function handleOnline() {
      void trySyncQueuedSubmission();
    }
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trySyncQueuedSubmission closes over classId/dateIso, both stable for this component's lifetime (a navigation to a different class/date remounts this component with new props, it doesn't re-render in place).
  }, [classId, dateIso]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      e.preventDefault();
      const submission: QueuedRegisterSubmission = {
        classId,
        dateIso,
        marks: students.map((s) => ({
          studentId: s.id,
          status: statuses[s.id] ?? "present",
          note: notes[s.id] ?? "",
        })),
        queuedAtIso: new Date().toISOString(),
      };
      const saved = saveQueuedSubmission(window.localStorage, submission);
      setOfflineSync(
        saved
          ? { status: "queued", message: "Saved offline — will sync automatically when you're back online." }
          // Exceedingly rare (localStorage itself unavailable/full) — still
          // not the raw failure message R3-04 rules out; the marks are
          // still on screen and nothing was lost, same promise as every
          // other error state in this form.
          : { status: "sync-failed", message: "Couldn't save offline right now — your marks are still on screen. Try submitting again once you're reconnected." },
      );
    } else if (offlineSync.status !== "idle") {
      // A normal online submit after an earlier offline/sync notice was
      // showing — let the real action's own state (below) take over as the
      // single source of truth again rather than leaving a stale notice up.
      setOfflineSync(OFFLINE_SYNC_IDLE);
    }
  }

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

      <form action={formAction} onSubmit={handleSubmit} className="flex flex-col gap-4">
        <input type="hidden" name="class_id" value={classId} />
        <input type="hidden" name="date" value={dateIso} />
        <input type="hidden" name="student_ids" value={students.map((s) => s.id).join(",")} />

        <div className="sticky top-0 z-10 rounded-lg bg-surface-raised px-4 py-2.5" aria-live="polite">
          <span className="font-mono text-sm text-foreground">
            {summary.total} students · {summary.present} present · {summary.away} away
          </span>
        </div>

        {/* offlineSync takes priority over the action's own state — see the
            state declaration above for why the two are kept separate rather
            than merged. aria-live so a screen reader announces "saved
            offline" the same way it would announce a normal success/error
            Alert. */}
        {offlineSync.status !== "idle" && offlineSync.message ? (
          <Alert variant={offlineSync.status === "sync-failed" ? "warning" : "notice"}>{offlineSync.message}</Alert>
        ) : (
          state.status !== "idle" &&
          state.message && <Alert variant={state.status === "success" ? "success" : "error"}>{state.message}</Alert>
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
