// Static skeleton grid — a few grey header cells + rows, no shimmer (a DB
// fetch, not an AI call — design/DESIGN-SYSTEM.md §9).
import { Skeleton } from "@/components/ui/skeleton";

export default function ClassGradebookLoading() {
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-48" />
      </div>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
