"use client";

// design/DESIGN-SYSTEM.md v1.1 §2.1/§4.2 — the single highest-value new
// component in the design pass. Before this, every Server-Action submit
// button in the product (~15 of them, including the AI report-generation
// button, which triggers a real multi-second `ai.run()` call) gave zero
// visual feedback while its action ran and had no double-submit guard.
// `useFormStatus` must be read from a CHILD of the `<form>`, which is why
// this is its own small client component rather than a prop on the page —
// the page itself stays a Server Component.
import { useFormStatus } from "react-dom";
import { Spinner } from "./spinner";

interface SubmitButtonProps {
  className: string;
  children: React.ReactNode;
  /** Shown in place of `children` while pending — e.g. "Generating…". */
  pendingLabel?: string;
}

export function SubmitButton({ className, children, pendingLabel }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
      {pending && <Spinner />}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
