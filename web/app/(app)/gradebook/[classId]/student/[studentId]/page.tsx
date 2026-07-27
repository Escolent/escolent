// Gradebook Screen 4 — one student's marks for one term, and the handoff to
// the AI report page (design spec §3 Screen 4 / §7 — the AI-native payoff:
// the gradebook is the un-re-typed evidence the report page reads, not a
// second generation surface here).
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { classAverage } from "@/lib/gradebook/marks";
import { provenanceLabel } from "@/lib/gradebook/provenance";
import { resolveCurrentTerm, type Term } from "@/lib/gradebook/terms";
import { TermPicker } from "../../../_components/term-picker";

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface ClassRow {
  id: string;
  name: string;
  subject: string | null;
}

interface AssignmentRow {
  id: string;
  title: string;
  points_possible: number | null;
  due_at: string | null;
  source_system: string | null;
}

interface SubmissionRow {
  assignment_id: string;
  score: number | null;
  grade_label: string | null;
}

export default async function StudentTermPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string; studentId: string }>;
  searchParams: Promise<{ termId?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { classId, studentId } = await params;
  const { termId: requestedTermId } = await searchParams;
  const supabase = await createClient();

  const [{ data: student }, { data: klass }] = await Promise.all([
    supabase
      .from("students")
      .select("id, first_name, last_name")
      .eq("id", studentId)
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .maybeSingle<StudentRow>(),
    supabase
      .from("classes")
      .select("id, name, subject")
      .eq("id", classId)
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .maybeSingle<ClassRow>(),
  ]);

  if (!student || !klass) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That student or class wasn&apos;t found (or isn&apos;t in your school).{" "}
          <Link href="/gradebook" className="text-accent underline">
            Back to Gradebook
          </Link>
        </p>
      </div>
    );
  }

  const { data: terms } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, sort_order")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<Term[]>();

  const allTerms = terms ?? [];
  const requestedTerm = allTerms.find((t) => t.id === requestedTermId) ?? null;
  const currentTerm = requestedTerm ?? resolveCurrentTerm(allTerms, new Date());

  function termHref(termId: string): string {
    return `/gradebook/${classId}/student/${studentId}?termId=${termId}`;
  }

  const studentName = `${student.first_name} ${student.last_name}`;

  let assignments: AssignmentRow[] = [];
  let submissions: SubmissionRow[] = [];

  if (currentTerm) {
    const { data: assignmentRows } = await supabase
      .from("assignments")
      .select("id, title, points_possible, due_at, source_system")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .eq("term_id", currentTerm.id)
      .neq("status", "archived")
      .is("deleted_at", null)
      .order("due_at", { ascending: true, nullsFirst: false })
      .returns<AssignmentRow[]>();
    assignments = assignmentRows ?? [];

    if (assignments.length > 0) {
      const { data: submissionRows } = await supabase
        .from("submissions")
        .select("assignment_id, score, grade_label")
        .eq("school_id", membership.schoolId)
        .eq("student_id", studentId)
        .in(
          "assignment_id",
          assignments.map((a) => a.id),
        )
        .is("deleted_at", null)
        .returns<SubmissionRow[]>();
      submissions = submissionRows ?? [];
    }
  }

  const markByAssignment = new Map(submissions.map((s) => [s.assignment_id, s]));
  const numericScores = submissions.filter((s) => s.score !== null).map((s) => s.score as number);
  // A simple, honest "term average" — the plain mean of this student's own
  // marks this term. `weightedTermSummary` (lib/gradebook/marks.ts) exists
  // for category-weighted maths (tests 40% / homework 20% / exam 40%) but
  // there is no category/weight CONFIGURATION anywhere in this build yet
  // (no UI to set a category on an assessment) — inventing one here would be
  // designing a feature nobody asked for yet. This card uses the simpler,
  // already-real computation until that config exists.
  const termAverage = classAverage(numericScores);

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <Link href={`/gradebook/${classId}`} className="text-sm text-accent underline">
          &larr; {klass.name}
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{studentName}</h1>
      </div>

      <TermPicker terms={allTerms} selectedTermId={currentTerm?.id ?? null} hrefForTerm={termHref} />

      {currentTerm && assignments.length > 0 && (
        <Card className="flex items-center justify-between">
          <span className="text-sm text-muted">
            {/* Flagged in web/lib/gradebook/marks.ts: no subscription-tier
                system exists yet, so this computed summary shows for every
                school in v1, not just a "Standard" tier. */}
            {currentTerm.name} average
          </span>
          <span className="font-mono text-lg font-medium text-foreground">
            {termAverage !== null ? termAverage : "—"}
          </span>
        </Card>
      )}

      <Link href={`/students/${studentId}/report?classId=${classId}`} className={`${BUTTON_PRIMARY} self-start`}>
        Write report comment
      </Link>

      {!currentTerm ? (
        <p className="text-sm text-muted">This school hasn&apos;t set up its terms yet.</p>
      ) : (
        <List>
          {assignments.map((a) => {
            const mark = markByAssignment.get(a.id);
            const display = mark ? (mark.score !== null ? String(mark.score) : mark.grade_label) : null;
            return (
              <ListRow key={a.id}>
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  {a.title}
                  <Badge variant="neutral">{provenanceLabel(a.source_system)}</Badge>
                </span>
                <span className="font-mono text-sm text-foreground">
                  {display ?? "—"}
                  {a.points_possible !== null && display ? ` / ${a.points_possible}` : ""}
                </span>
              </ListRow>
            );
          })}
          {assignments.length === 0 && (
            <ListRowEmpty>
              No marks recorded for {studentName} this term yet.{" "}
              <Link href={`/gradebook/${classId}`} className="text-accent underline">
                Back to the class gradebook
              </Link>
              .
            </ListRowEmpty>
          )}
        </List>
      )}
    </div>
  );
}
