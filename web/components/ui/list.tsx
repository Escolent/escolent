// design/DESIGN-SYSTEM.md v1.1 §2.11 — the `divide-y ... rounded-2xl`
// wrapper + row pattern repeated (and drifting — see the rounded-lg note on
// <Card>) across classes, invites, and import (past imports, committed
// rows). `<ListRow>` stacks to a column below `sm` so a long label doesn't
// overflow next to its trailing status/action — the audit's concrete
// overflow-risk case for these lists on a 360-390px viewport.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function List({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul className={cn("flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface", className)}>
      {children}
    </ul>
  );
}

export function ListRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li className={cn("flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      {children}
    </li>
  );
}

export function ListRowEmpty({ children }: { children: ReactNode }) {
  return <li className="px-4 py-3 text-sm text-muted">{children}</li>;
}
