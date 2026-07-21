"use client"; // Error boundaries must be Client Components

import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/lib/styles";

// Segment-level error boundary covering EVERY page under (app) — dashboard,
// classes, students, the report page, invites. None existed before this
// (design/DESIGN-SYSTEM.md §8.3). Because one component covers every route,
// the copy must stay page-agnostic — it must never name a specific page
// ("your dashboard"), since the same boundary catches a crash on any of them.
// (Caught for real during manual testing: report generation threw when
// ANTHROPIC_API_KEY isn't set, and this boundary rendered with dashboard-
// specific copy on the report page — the bug this generic copy fixes.)
//
// Next 16 renamed the retry prop from `reset` to `unstable_retry` — this is
// exactly the kind of breaking change landing/AGENTS.md warns about; confirmed
// against the vendored docs before writing this, not assumed from training data.
export default function AppError({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <div className="flex max-w-md flex-col gap-3">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Something went wrong.</h1>
      <p className="text-sm text-muted">
        This isn&apos;t something you did — try again. If it keeps happening, email support
        and we&apos;ll take a look.
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => unstable_retry()} className={BUTTON_PRIMARY}>
          Try again
        </button>
        <a href="mailto:support@escolent.com" className={BUTTON_SECONDARY}>
          Email support
        </a>
      </div>
    </div>
  );
}
