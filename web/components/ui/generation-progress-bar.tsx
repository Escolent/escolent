"use client";

// design/DESIGN-SYSTEM.md v1.1 §4.2 — the one real AI-native gap this pass
// fixes. "Generate comment" used to trigger a multi-second `ai.run()` call
// with ZERO visual feedback — no spinner, no disabled state, no
// double-submit guard. Renders only while its parent form is pending (the
// §5.4 "bounded, real, busy-state motion" exception — a loop permitted
// ONLY while a real async op is in flight, gone the instant it resolves),
// and reserves its own height so the draft card appearing below causes no
// layout jump.
import { useFormStatus } from "react-dom";

export function GenerationProgressBar() {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <div className="h-0.5 overflow-hidden rounded-full bg-surface-raised motion-reduce:hidden" aria-hidden="true">
      <div className="h-full w-1/3 animate-indeterminate rounded-full bg-primary" />
    </div>
  );
}
