// design/DESIGN-SYSTEM.md §8.3/§9 — the dashboard's own page load (membership
// + count queries) is near-instant in practice, but never assumed. A static
// grey skeleton, no shimmer — that exception is reserved for a real in-flight
// AI generation (§5.4), not an ordinary data fetch. Tailwind's own
// `animate-pulse` is already reduced-motion-safe by default.
export default function DashboardLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="h-6 w-48 animate-pulse rounded-md bg-surface-raised" />
        <div className="h-4 w-64 animate-pulse rounded-md bg-surface-raised" />
      </div>
      <div className="h-40 animate-pulse rounded-2xl bg-surface-raised" />
    </div>
  );
}
