"use client";

// Screen 3 — the speed-critical mark-entry list (design spec §3). One input
// per student, a live "N of total entered · N blank" counter, Enter/Tab
// advances to the next student without touching the mouse, and a sticky
// bottom Save bar. Client-side because the live counter and keyboard
// advance genuinely need local state — everything that actually WRITES a
// mark still goes through the real Server Action (`saveMarks`), not client
// state.
import { useActionState, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { BUTTON_PRIMARY, INPUT_BASE } from "@/lib/styles";
import { saveMarks } from "../actions";
import { initialSaveMarksState } from "../state";

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

export function MarkEntryForm({
  classId,
  assignmentId,
  pointsPossible,
  students,
  initialValues,
}: {
  classId: string;
  assignmentId: string;
  pointsPossible: number | null;
  students: StudentRow[];
  initialValues: Record<string, string>;
}) {
  const [state, formAction, isPending] = useActionState(saveMarks, initialSaveMarksState);
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const entered = students.filter((s) => (values[s.id] ?? "").trim() !== "").length;
  const total = students.length;
  const blank = total - entered;

  function focusStudentAt(index: number) {
    const next = students[index];
    if (next) inputRefs.current[next.id]?.focus();
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="assignment_id" value={assignmentId} />

      <p className="font-mono text-sm text-muted" aria-live="polite">
        {entered} of {total} entered · {blank} blank
      </p>

      {state.status !== "idle" && state.message && (
        <Alert variant={state.status === "success" ? "success" : "error"}>{state.message}</Alert>
      )}

      <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
        {students.map((s, i) => {
          const fieldError = state.fieldErrors[s.id];
          const fullName = `${s.first_name} ${s.last_name}`;
          return (
            <div
              key={s.id}
              className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <label htmlFor={`mark_${s.id}`} className="text-sm text-foreground">
                {fullName}
              </label>
              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-2">
                  <input
                    id={`mark_${s.id}`}
                    name={`mark_${s.id}`}
                    ref={(el) => {
                      inputRefs.current[s.id] = el;
                    }}
                    defaultValue={initialValues[s.id] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [s.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        focusStudentAt(i + 1);
                      }
                    }}
                    aria-label={pointsPossible !== null ? `${fullName}, mark out of ${pointsPossible}` : `${fullName}, mark`}
                    aria-invalid={fieldError ? "true" : undefined}
                    aria-describedby={fieldError ? `mark_${s.id}_error` : undefined}
                    autoComplete="off"
                    inputMode={pointsPossible !== null ? "decimal" : "text"}
                    className={cn(INPUT_BASE, "min-h-11 w-28 text-right font-mono md:min-h-0")}
                  />
                  {pointsPossible !== null && <span className="text-xs text-subtle">/ {pointsPossible}</span>}
                </div>
                {fieldError && (
                  <span id={`mark_${s.id}_error`} className="text-xs text-danger">
                    {fieldError}
                  </span>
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
          {isPending ? "Saving…" : "Save marks"}
        </button>
      </div>
    </form>
  );
}
