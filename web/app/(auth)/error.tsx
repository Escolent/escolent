"use client"; // Error boundaries must be Client Components

import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/lib/styles";

// design/DESIGN-SYSTEM.md v1.1 §9 — the (auth) group (login/signup/logout)
// had NO error boundary at all before this; a thrown error fell through to
// Next's default, unstyled boundary. Self-contained (no shared (auth)
// layout exists to center it), matching the (app) group's own boundary —
// same copy register, same `unstable_retry` (Next 16's renamed retry prop).
export default function AuthError({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-3 px-6 py-12">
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
    </main>
  );
}
