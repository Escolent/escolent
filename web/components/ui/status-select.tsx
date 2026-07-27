"use client";

// design/DESIGN-SYSTEM.md §6 — graduates the "per-student status selector"
// pattern flagged in the Attendance design spec §8 from SPEC to BUILT. A
// compact segmented radio group of 4 status chips (Present/Late/Absent/
// Excused) — a real <input type="radio"> per option inside a real
// role="radiogroup", never a styled <div> pretending to be one (§6.5's "a
// control must announce its role" discipline; §10 non-negotiable: a screen
// reader must announce "{studentName}, attendance: Present, selected;
// Late; Absent; Excused"). Present is pre-selected by the caller (the
// register defaults every student to Present) — this component itself is
// just the controlled radio group.
//
// Contrast (design spec §8, carried verbatim): the selected chip is a
// TINTED selection (`bg-{status}/10 text-{status} border-{status}`), never
// a solid fill — a solid warning fill with white text sits at a bare ~4.5:1
// AA pass this system doesn't trust for a control tapped all day, one-
// handed. The tinted pattern keeps the coloured text on white
// (#b45309 on white ~5.9:1, #166534 ~6.4:1, #b91c1c ~5.9:1 — all comfortably
// clear of AA) and reuses the exact grammar <TierBadge> already established
// (`bg-tier/10 text-tier`). No new colour token: reuses --success/
// --warning/--danger, plus a neutral (no-colour) treatment for Excused —
// Excused is a reason given, not a severity, so it deliberately does not
// join the red/amber/green vocabulary the other three use.
import { cn } from "@/lib/utils";
import type { AttendanceStatus } from "@/lib/attendance/register";

const OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "late", label: "Late" },
  { value: "absent", label: "Absent" },
  { value: "excused", label: "Excused" },
];

const SELECTED_CLASSES: Record<AttendanceStatus, string> = {
  present: "border-success bg-success/10 text-success",
  late: "border-warning bg-warning/10 text-warning",
  absent: "border-danger bg-danger/10 text-danger",
  excused: "border-border-strong bg-surface-raised text-foreground",
};

const UNSELECTED_CLASSES = "border-border bg-surface text-muted";

export function StatusSelect({
  studentName,
  groupName,
  value,
  onChange,
}: {
  /** Used to build the radiogroup's accessible name — "{studentName},
   * attendance" — so a screen reader announces who this control is about,
   * not just which option is selected. */
  studentName: string;
  /** A unique native `name` for this student's own radio group (e.g.
   * `status_${studentId}`) — this doubles as the real form field name the
   * register's Server Action reads on submit. */
  groupName: string;
  value: AttendanceStatus;
  onChange: (next: AttendanceStatus) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={`${studentName}, attendance`}
      className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
    >
      {OPTIONS.map((opt) => {
        const checked = value === opt.value;
        return (
          <label
            key={opt.value}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-medium sm:min-h-0 sm:py-1.5",
              checked ? SELECTED_CLASSES[opt.value] : UNSELECTED_CLASSES,
            )}
          >
            <input
              type="radio"
              name={groupName}
              value={opt.value}
              checked={checked}
              onChange={() => onChange(opt.value)}
              className="size-3.5 shrink-0 accent-primary"
            />
            {opt.label}
          </label>
        );
      })}
    </div>
  );
}
