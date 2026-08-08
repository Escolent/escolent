"use client";

// UE-09 — the Free-tier wall (DESIGN.md §4.8, T-24). Shown in place of any
// Understanding Engine surface when requireUnderstandingEngineAccess()
// (lib/billing/tier.ts) returns allowed: false.
//
// Design notes from DESIGN.md, carried through verbatim:
// - "This is a wall, not a teaser. There is no partial-feature preview, no
//   demo mode." — this component renders ONLY the wall; it is never given
//   real Understanding Engine content to render alongside itself.
// - Short, honest copy per tier — no feature lists beyond what distinguishes
//   the two tiers a Free-tier user could actually move to.
// - "Contact us" is a mailto: link — no in-app purchase flow exists (or is
//   planned for v1).
// - "Go back" returns the user to wherever they came from, never a dead end
//   — router.back() rather than a hardcoded destination, since this wall can
//   be reached from more than one place once Understanding Engine has real
//   routes to gate.
import { useRouter } from "next/navigation";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_STATIC } from "@/lib/styles";
import { cn } from "@/lib/utils";

const CONTACT_EMAIL = "support@escolent.com";

export function UnderstandingEngineUpgradeWall() {
  const router = useRouter();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold text-foreground">This feature needs a subscription</h1>
        <p className="text-sm text-muted">
          Understanding Engine is part of Escolent&apos;s Add-on and Full School-OS tiers.
        </p>
        <p className="text-sm text-muted">
          Understanding Engine helps teachers see what a student&apos;s own written work reveals about their
          understanding — backed by a quoted passage from their submission, not just a grade.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className={CARD_STATIC}>
          <h2 className="text-sm font-semibold text-foreground">Add-on</h2>
          <p className="mt-1 text-xs text-muted">~$8–10/student/year</p>
          <p className="mt-3 text-sm text-foreground">Understanding Engine + LTI + WhatsApp</p>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Escolent Add-on tier")}`}
            className={cn(BUTTON_SECONDARY, "mt-4 w-full")}
          >
            Learn more
          </a>
        </div>

        <div className={CARD_STATIC}>
          <h2 className="text-sm font-semibold text-foreground">Full School-OS</h2>
          <p className="mt-1 text-xs text-muted">~$15–20/student/year</p>
          <p className="mt-3 text-sm text-foreground">
            Everything in Add-on, plus SIS, Attendance, Gradebook, Report Cards, and more.
          </p>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Escolent Full School-OS tier")}`}
            className={cn(BUTTON_SECONDARY, "mt-4 w-full")}
          >
            Learn more
          </a>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Escolent subscription")}`}
          className={cn(BUTTON_PRIMARY, "sm:w-auto")}
        >
          Contact us about a subscription
        </a>
        <button type="button" onClick={() => router.back()} className={cn(BUTTON_SECONDARY, "sm:w-auto")}>
          &larr; Go back
        </button>
      </div>
    </div>
  );
}
