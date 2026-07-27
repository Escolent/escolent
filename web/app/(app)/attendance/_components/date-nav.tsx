"use client";

// Screen 1's date control (design spec §3 Screen 1 — "Today · Mon 27 Jul",
// prev/next chevrons + a picker). A day, not a term, is Attendance's
// primary axis. The chevrons are plain <Link>s (server-computed hrefs, no
// JS needed); the native date input needs onChange to navigate, which is
// the one genuinely interactive piece here — same small client-boundary
// pattern as MobileGridToggle/sidebar-nav.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { INPUT_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";

export function DateNav({
  dateIso,
  dateLabel,
  prevHref,
  nextHref,
  basePath,
}: {
  dateIso: string;
  dateLabel: string;
  prevHref: string;
  nextHref: string;
  basePath: string;
}) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-2">
      <Link
        href={prevHref}
        aria-label="Previous day"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border text-foreground hover:bg-surface-raised sm:min-h-9 sm:min-w-9"
      >
        &larr;
      </Link>
      <span className="font-mono text-sm text-foreground">{dateLabel}</span>
      <Link
        href={nextHref}
        aria-label="Next day"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border text-foreground hover:bg-surface-raised sm:min-h-9 sm:min-w-9"
      >
        &rarr;
      </Link>
      <input
        type="date"
        aria-label="Pick a date"
        defaultValue={dateIso}
        onChange={(e) => {
          if (e.target.value) router.push(`${basePath}?date=${e.target.value}`);
        }}
        className={cn(INPUT_BASE, "min-h-11 w-auto sm:min-h-9")}
      />
    </div>
  );
}
