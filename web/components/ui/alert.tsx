// design/DESIGN-SYSTEM.md v1.1 §2.10 — replaces the ad hoc banner markup
// duplicated across import (error/notice), students ("no classes yet"),
// and the report page ("not enrolled"). Not interactive (no hover/focus)
// unless it contains its own link/button, which carries its own states.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type AlertVariant = "error" | "warning" | "notice" | "success";

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  error: "border-danger/30 bg-danger/5 text-danger",
  warning: "border-warning/30 bg-warning/5 text-warning",
  notice: "border-border bg-surface-raised text-muted",
  success: "border-success/30 bg-success/5 text-success",
};

export function Alert({
  variant,
  children,
  className,
}: {
  variant: AlertVariant;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("rounded-md border px-3 py-2 text-sm", VARIANT_CLASSES[variant], className)}>{children}</p>
  );
}
