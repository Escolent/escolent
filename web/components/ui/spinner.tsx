// design/DESIGN-SYSTEM.md v1.1 §2.9 — genuinely new primitive; neither this
// nor a shared skeleton existed anywhere in the product before this pass.
// Reduced-motion: `animate-spin` has no built-in reduced-motion fallback,
// so this hides itself entirely under `prefers-reduced-motion: reduce`
// (`motion-reduce:hidden`) — callers that show a Spinner during a real
// async operation (the only place it belongs, per §5.4's "bounded, real,
// busy-state motion" exception) must pair it with a static text label
// alongside it (see SubmitButton's `pendingLabel`), which becomes the sole
// signal once the spinner disappears.
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`size-3.5 animate-spin motion-reduce:hidden ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
