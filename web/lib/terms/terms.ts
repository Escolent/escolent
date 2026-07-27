// Escolent — pure term-resolution logic. No Supabase import, no `fetch`,
// nothing async — same discipline as web/lib/import/*.ts, so this is
// unit-testable without a live database (see terms.test.ts).
//
// Relocated 2026-07-27 from web/lib/gradebook/terms.ts to this neutral home:
// `terms` is a shared spine concept (ADR-010), and Attendance became the
// SECOND feature to depend on `resolveCurrentTerm`/`groupTermsByAcademicYear`
// — a second, unrelated consumer is exactly the point a "gradebook-owned"
// path stops making sense. Gradebook's own imports were updated to match;
// nothing about the logic itself changed in the move.
//
// A term's non-overlap is enforced in the database (the
// `terms_no_overlap_per_school` exclusion constraint, originally shipped in
// the gradebook migration) — that is what lets this file assume "at most one
// term contains any given date" rather than re-checking it here.

export interface Term {
  id: string;
  name: string;
  /** 'YYYY-MM-DD' — a Postgres `date`, always this shape from the DB. */
  starts_on: string;
  ends_on: string;
  sort_order: number;
}

// Dates are compared as plain 'YYYY-MM-DD' strings, not `Date` objects. Two
// ISO-8601 date-only strings compare correctly with ordinary string
// comparison (lexicographic order matches chronological order for this
// fixed-width format), which sidesteps every timezone-conversion footgun
// that parsing into a `Date` and comparing epoch millis would introduce. This
// module never receives a `Date` from the DB for a term's own bounds — only
// `today` (the caller's "as of when" moment) is a `Date`, converted to the
// same 'YYYY-MM-DD' shape once, at the boundary.
export function toDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function bySortThenStart(a: Term, b: Term): number {
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.starts_on.localeCompare(b.starts_on);
}

// Days between two 'YYYY-MM-DD' strings — used only to measure "how far is
// today from this term" for the holiday-gap fallback below, never to decide
// containment (containment is a direct string-range check).
function daysBetween(a: string, b: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / msPerDay;
}

/**
 * The one term whose [starts_on, ends_on] (inclusive both ends, matching the
 * DB's `'[]'` exclusion-constraint range) contains `today`. The DB constraint
 * guarantees at most one such term exists per school, so this never has to
 * pick among several.
 *
 * If `today` falls in a gap between terms (school holidays — genuinely
 * expected, not an error), falls back to the NEAREST term by calendar
 * distance: the most recent one that already ended, or the soonest one yet
 * to start, whichever is closer. Ties break by `sort_order`.
 *
 * Returns `null` only when there are no terms at all (a school that hasn't
 * set up Settings -> Terms yet, or whose seeding didn't run) — every caller
 * (Screens 1/2/4) must handle that as its own "no term configured" state,
 * never as "term 0".
 */
export function resolveCurrentTerm(terms: Term[], today: Date): Term | null {
  if (terms.length === 0) return null;

  const todayStr = toDateOnly(today);
  const sorted = [...terms].sort(bySortThenStart);

  const containing = sorted.find((t) => t.starts_on <= todayStr && todayStr <= t.ends_on);
  if (containing) return containing;

  // In a gap: nearest by distance to either boundary, not "most recent past"
  // outright — a school just before its very first term (e.g. importing
  // records in December for a January Term 1 start) should land on the
  // UPCOMING term, not be told "there is no current term."
  let best: Term | null = null;
  let bestDistance = Infinity;
  for (const t of sorted) {
    const distance = todayStr < t.starts_on ? daysBetween(todayStr, t.starts_on) : daysBetween(todayStr, t.ends_on);
    if (distance < bestDistance) {
      best = t;
      bestDistance = distance;
    }
  }
  return best;
}

export interface TermYearGroup {
  /** The calendar year of the group's terms' `starts_on` (not an academic
   * year spanning two calendar years — SA's school year is Jan-Dec, matching
   * the seeded default terms; a school running a Sept-June year would simply
   * see groups keyed by each term's own start year, which still keeps the
   * "never a flat 48-row list" grouping useful even though the label reads
   * as a single year rather than "2026/27"). */
  year: number;
  terms: Term[];
}

/**
 * Groups terms by the calendar year they start in, each group's terms sorted
 * by `sort_order`, groups sorted most-recent-year-first — the shape Screens
 * 1/2/5's year-grouped term picker render directly (design spec: "never a
 * flat 48-row list").
 */
export function groupTermsByAcademicYear(terms: Term[]): TermYearGroup[] {
  const byYear = new Map<number, Term[]>();
  for (const t of terms) {
    const year = Number(t.starts_on.slice(0, 4));
    const existing = byYear.get(year);
    if (existing) {
      existing.push(t);
    } else {
      byYear.set(year, [t]);
    }
  }
  return [...byYear.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, group]) => ({ year, terms: [...group].sort(bySortThenStart) }));
}
