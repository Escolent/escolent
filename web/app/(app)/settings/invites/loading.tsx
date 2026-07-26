// design/DESIGN-SYSTEM.md v1.1 §9 — one of 8 routes that had NO loading
// state at all before this pass (only dashboard did).
import { Skeleton } from "@/components/ui/skeleton";

export default function InvitesLoading() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-72" />
      </div>
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
    </div>
  );
}
