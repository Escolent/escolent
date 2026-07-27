// design/DESIGN-SYSTEM.md §6.7 — the sticky-column/sticky-header 2-axis grid
// (students × assessments). Graduates that section from SPEC to BUILT.
//
// `<List>`/`<ListRow>` (§6.5) is a stacked list — one axis. This is a real
// grid: a real `<table>` with `<th scope="row">` on the sticky first column
// (row identity, e.g. a student's name) and `<th scope="col">` on the
// header row (column identity, e.g. an assessment), so a screen reader
// announces the row/column relationship correctly — never a styled `<div>`
// grid pretending to be one.
//
// Uses ONLY existing tokens (border/surface/surface-raised, existing text
// tokens, `rounded-2xl` container) — no new colour, spacing, or radius
// token. Cell values render in Geist Mono (§3 — "a number a bursar might
// paste"); a mark qualifies.
//
// NEVER renders below `md` (§8.4 mobile-first discipline — no
// horizontal-scroll table on a phone, ever). The caller is responsible for
// building the two `<List>` fallback views for small screens and toggling
// between this and them; this component itself just refuses to render
// small by being wrapped `hidden md:block`.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DataGridColumn {
  key: string;
  /** Rendered inside the sticky header cell — typically a <Link> plus a
   * provenance <Badge>, per the caller's own markup (this component doesn't
   * know about assessments/provenance, it only lays out cells). */
  header: ReactNode;
}

export interface DataGridRow {
  key: string;
  /** Rendered inside the sticky first column — typically a <Link> to the
   * row's own detail screen (e.g. a student's term view). */
  rowHeader: ReactNode;
  /** One cell per column, keyed by DataGridColumn.key. A column with no
   * entry for a given row renders the shared `emptyCell` below. */
  cells: Record<string, ReactNode>;
}

const EMPTY_CELL = <span className="text-subtle">—</span>;

export function DataGrid({
  columns,
  rows,
  rowHeaderLabel,
  className,
}: {
  columns: DataGridColumn[];
  rows: DataGridRow[];
  /** The sticky column's own `<th scope="col">` label — e.g. "Student". */
  rowHeaderLabel: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("hidden overflow-x-auto rounded-2xl border border-border bg-surface md:block", className)}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-20 border-b border-r border-border bg-surface-raised px-4 py-3 text-left font-medium text-foreground"
            >
              {rowHeaderLabel}
            </th>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className="sticky top-0 z-10 min-w-32 border-b border-border bg-surface-raised px-4 py-3 text-left font-medium text-foreground"
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, i) => (
            <tr key={row.key} className={i % 2 === 1 ? "bg-surface-raised/40" : undefined}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r border-border bg-surface px-4 py-3 text-left font-medium text-foreground"
              >
                {row.rowHeader}
              </th>
              {columns.map((col) => (
                <td key={col.key} className="whitespace-nowrap px-4 py-3 font-mono text-foreground">
                  {row.cells[col.key] ?? EMPTY_CELL}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
