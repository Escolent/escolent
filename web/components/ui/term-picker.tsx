// Shared across every screen that needs a term filter — one component so
// "never a flat 48-row list" (Gradebook design spec §3) is solved once, not
// re-derived per page. Originally Gradebook-only
// (app/(app)/gradebook/_components/term-picker.tsx); relocated here
// 2026-07-27 when Attendance's history screen became the second, unrelated
// consumer — same trigger, same reasoning as web/lib/terms/terms.ts's own
// move (see that file's header).
//
// A plain Server Component: the "Change term" disclosure is a native
// <details>/<summary> element, not client-side state — keyboard-accessible
// and JS-free, matching this app's "every action is a real
// button/link/form" rule (design spec §5) without needing a client
// component just to toggle a picker open.
import { FilterPill } from "@/components/ui/filter-pill";
import type { Term } from "@/lib/terms/terms";
import { groupTermsByAcademicYear } from "@/lib/terms/terms";

export function TermPicker({
  terms,
  selectedTermId,
  hrefForTerm,
}: {
  terms: Term[];
  selectedTermId: string | null;
  hrefForTerm: (termId: string) => string;
}) {
  if (terms.length === 0) return null;

  const groups = groupTermsByAcademicYear(terms);
  const selectedGroupIndex = Math.max(
    0,
    groups.findIndex((g) => g.terms.some((t) => t.id === selectedTermId)),
  );
  const selectedGroup = groups[selectedGroupIndex];
  const otherGroups = groups.filter((_, i) => i !== selectedGroupIndex);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {selectedGroup.terms.map((t) => (
          <FilterPill key={t.id} href={hrefForTerm(t.id)} active={t.id === selectedTermId}>
            {t.name}
          </FilterPill>
        ))}
      </div>
      {otherGroups.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-accent underline">Change term</summary>
          <div className="mt-2 flex flex-col gap-2">
            {otherGroups.map((group) => (
              <div key={group.year} className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-subtle">{group.year}</span>
                {group.terms.map((t) => (
                  <FilterPill key={t.id} href={hrefForTerm(t.id)} active={t.id === selectedTermId}>
                    {t.name}
                  </FilterPill>
                ))}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
