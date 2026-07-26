// design/DESIGN-SYSTEM.md v1.1 §2.9 — genuinely new; `web/components/` had
// no shared loading primitive before this pass (the dashboard's own
// loading.tsx was bespoke inline markup). `animate-pulse` is Tailwind's own
// built-in utility, already reduced-motion-safe by default.
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-raised ${className}`} aria-hidden="true" />;
}
