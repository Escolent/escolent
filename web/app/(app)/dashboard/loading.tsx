// design/DESIGN-SYSTEM.md v1.1 §8.3/§9/§2.9 — the dashboard's own page load
// (membership + count queries) is near-instant in practice, but never
// assumed. A static grey skeleton, no shimmer — that exception is reserved
// for a real in-flight AI generation (§5.4), not an ordinary data fetch.
// Now built on the shared <Skeleton> primitive instead of bespoke inline
// markup, so every other route below reuses the same building block.
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-40 rounded-2xl" />
    </div>
  );
}
