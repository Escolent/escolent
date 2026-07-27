// Static skeleton list — no shimmer (a DB fetch, not an AI call — design/
// DESIGN-SYSTEM.md §9).
import { Skeleton } from "@/components/ui/skeleton";

export default function StudentTermLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-48" />
      </div>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );
}
