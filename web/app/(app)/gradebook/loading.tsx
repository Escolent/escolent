// Static skeleton, no shimmer — a DB fetch, not an AI call (design/
// DESIGN-SYSTEM.md §9 distinction; matches classes/loading.tsx exactly).
import { Skeleton } from "@/components/ui/skeleton";

export default function GradebookLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );
}
