// design/DESIGN-SYSTEM.md v1.1 §2.8 — the report page's clickable class
// filters, kept as a component DISTINCT from <Badge> on purpose: this one
// is genuinely interactive (a real hover + focus-visible ring + an active
// state), so it must never be visually confused with a static status pill.
// min-h-11 (44px) below `md` only — the touch-target gap the audit found
// (today's filter pills are ~px-3 py-1, well under 44px); at `md`+ a mouse
// is assumed, so it's allowed to be more compact.
import Link from "next/link";
import { cn } from "@/lib/utils";

export function FilterPill({
  href,
  active,
  children,
}: {
  href: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium",
        "transition-colors duration-150 ease-out",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "md:min-h-0 md:py-1",
        active
          ? "border-primary bg-primary/10 text-primary"
          : "border-border bg-surface text-foreground hover:bg-surface-raised",
      )}
    >
      {children}
    </Link>
  );
}
