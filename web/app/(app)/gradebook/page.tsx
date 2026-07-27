// Gradebook Screen 1 — the single entry point (design spec §2): pick a
// class. Per ADR-009's accepted v1.00 gap (no teacher <-> class
// teaching-assignment table exists yet), "the staff's classes" is every
// class at the school, same scope RLS already gives any staff member —
// not narrowed to "classes I teach."
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { resolveCurrentTerm, type Term } from "@/lib/gradebook/terms";
import { TermPicker } from "./_components/term-picker";

interface ClassRow {
  id: string;
  name: string;
  subject: string | null;
}

function countBy(rows: { class_id: string }[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.class_id, (map.get(row.class_id) ?? 0) + 1);
  }
  return map;
}

export default async function GradebookPage({
  searchParams,
}: {
  searchParams: Promise<{ termId?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { termId: requestedTermId } = await searchParams;
  const supabase = await createClient();

  const [{ data: classes }, { data: terms }] = await Promise.all([
    supabase
      .from("classes")
      .select("id, name, subject")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .returns<ClassRow[]>(),
    supabase
      .from("terms")
      .select("id, name, starts_on, ends_on, sort_order")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .returns<Term[]>(),
  ]);

  const allTerms = terms ?? [];
  const requestedTerm = allTerms.find((t) => t.id === requestedTermId) ?? null;
  const selectedTerm = requestedTerm ?? resolveCurrentTerm(allTerms, new Date());
  const classRows = classes ?? [];

  let assignmentCounts = new Map<string, number>();
  let enrolmentCounts = new Map<string, number>();

  if (classRows.length > 0) {
    const classIds = classRows.map((c) => c.id);

    let assignmentsQuery = supabase
      .from("assignments")
      .select("class_id")
      .eq("school_id", membership.schoolId)
      .neq("status", "archived")
      .is("deleted_at", null)
      .in("class_id", classIds);
    assignmentsQuery = selectedTerm
      ? assignmentsQuery.eq("term_id", selectedTerm.id)
      : assignmentsQuery.is("term_id", null);
    const { data: assignmentRows } = await assignmentsQuery.returns<{ class_id: string }[]>();
    assignmentCounts = countBy(assignmentRows ?? []);

    const { data: enrolmentRows } = await supabase
      .from("enrolments")
      .select("class_id")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .is("end_date", null)
      .in("class_id", classIds)
      .returns<{ class_id: string }[]>();
    enrolmentCounts = countBy(enrolmentRows ?? []);
  }

  function classHref(classId: string): string {
    return selectedTerm ? `/gradebook/${classId}?termId=${selectedTerm.id}` : `/gradebook/${classId}`;
  }

  function termHref(termId: string): string {
    return `/gradebook?termId=${termId}`;
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Gradebook</h1>
        <p className="mt-1 text-sm text-muted">Pick a class to see or enter marks.</p>
      </div>

      <TermPicker terms={allTerms} selectedTermId={selectedTerm?.id ?? null} hrefForTerm={termHref} />

      <List>
        {classRows.map((c) => (
          <ListRow key={c.id} className="sm:items-center">
            <Link
              href={classHref(c.id)}
              className="flex w-full flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-sm font-medium text-foreground">
                {c.name}
                {c.subject && <span className="ml-2 font-normal text-muted">{c.subject}</span>}
              </span>
              <span className="font-mono text-xs text-subtle">
                {enrolmentCounts.get(c.id) ?? 0} students · {assignmentCounts.get(c.id) ?? 0} assessments
                {selectedTerm ? ` · ${selectedTerm.name}` : ""}
              </span>
            </Link>
          </ListRow>
        ))}
        {classRows.length === 0 && (
          <ListRowEmpty>
            No classes yet. Gradebook follows your classes —{" "}
            <Link href="/classes" className="text-accent underline">
              create one first
            </Link>
            .
          </ListRowEmpty>
        )}
      </List>
    </div>
  );
}
