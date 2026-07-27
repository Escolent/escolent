// design/DESIGN-SYSTEM.md v1.1 §2.8 — replaces 4+ hand-rolled variants
// (statusBadgeClass on the report page, class-filter pills, enrolment
// pills, invite status text, import clean/quarantined/committed counts).
// Not interactive by design — no hover/focus/disabled — so a static badge
// can never look tappable. See FilterPill for the genuinely interactive
// look-alike (the report page's clickable class filters).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant = "neutral" | "success" | "primary" | "danger" | "warning" | "draft";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-surface-raised text-muted",
  success: "bg-success/10 text-success",
  primary: "bg-primary/10 text-primary",
  danger: "bg-danger/10 text-danger",
  warning: "bg-warning/5 text-warning border border-warning/30",
  // design/DESIGN-SYSTEM.md §2.3/§6.6 — the report page's "tentative" status
  // (draft) gets the exact dashed-outline treatment TierBadge's lowest-trust
  // `value-signal` tier already uses, reusing the SAME token
  // (`--tier-signal` literally is `var(--border-strong)`) rather than a new
  // hue — the state-accent bar next to it was already dashed, but only the
  // decorative element carried that signal; this puts it on the readable
  // badge too.
  draft: "border border-dashed border-border-strong text-muted",
};

export function Badge({
  variant = "neutral",
  children,
  className,
}: {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-medium capitalize",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
