// Static skeleton, no shimmer — a DB fetch, not an AI call (design/
// DESIGN-SYSTEM.md §9).
import { Skeleton } from "@/components/ui/skeleton";

export default function ClassRegisterLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-48" />
      </div>
      <Skeleton className="h-32 rounded-2xl" />
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-11 rounded-md" />
        ))}
      </div>
    </div>
  );
}
