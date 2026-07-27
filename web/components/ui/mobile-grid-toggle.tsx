"use client";

// Below `md`, the sticky-column grid never renders (design/DESIGN-SYSTEM.md
// §6.7/§8.4 — no horizontal-scroll table on a phone, ever). This is the
// segmented control that switches between the two <List> fallback views
// (assessment-list / student-list) the design spec calls for. A small,
// genuinely interactive piece of client state — the same kind of boundary
// `sidebar-nav.tsx`/`submit-button.tsx` already use — rather than two
// separately-linked static sections, so a teacher on a phone can flip
// between "which assessment" and "which student" without a page reload.
import { useState } from "react";
import { cn } from "@/lib/utils";

export function MobileGridToggle({
  assessmentsView,
  studentsView,
}: {
  assessmentsView: React.ReactNode;
  studentsView: React.ReactNode;
}) {
  const [view, setView] = useState<"assessments" | "students">("assessments");

  return (
    <div className="flex flex-col gap-3 md:hidden">
      <div className="inline-flex w-fit rounded-md border border-border bg-surface p-1 text-sm">
        <button
          type="button"
          onClick={() => setView("assessments")}
          aria-pressed={view === "assessments"}
          className={cn(
            "min-h-11 rounded px-3 sm:min-h-0 sm:py-1",
            view === "assessments" ? "bg-surface-raised font-medium text-foreground" : "text-muted",
          )}
        >
          Assessments
        </button>
        <button
          type="button"
          onClick={() => setView("students")}
          aria-pressed={view === "students"}
          className={cn(
            "min-h-11 rounded px-3 sm:min-h-0 sm:py-1",
            view === "students" ? "bg-surface-raised font-medium text-foreground" : "text-muted",
          )}
        >
          Students
        </button>
      </div>
      {view === "assessments" ? assessmentsView : studentsView}
    </div>
  );
}
