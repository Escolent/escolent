// Gradebook Screen 2 — the class grid: students × assessments for the
// current term (design spec §3 Screen 2). Desktop gets the real
// <DataGrid>; below `md` it collapses to two <List> views behind a
// segmented toggle — the grid itself never renders on a phone (§8.4).
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole, isStaffRole } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DataGrid, type DataGridColumn, type DataGridRow } from "@/components/ui/data-grid";
import { Field } from "@/components/ui/field";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY } from "@/lib/styles";
import { classAverage, countEntry } from "@/lib/gradebook/marks";
import { isEditableProvenance, provenanceLabel } from "@/lib/gradebook/provenance";
import { resolveCurrentTerm, type Term } from "@/lib/gradebook/terms";
import { TermPicker } from "../_components/term-picker";
import { MobileGridToggle } from "../_components/mobile-grid-toggle";
import { createAssessment } from "./actions";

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

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface SubmissionRow {
  assignment_id: string;
  student_id: string;
  score: number | null;
  grade_label: string | null;
}

export default async function ClassGradebookPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ termId?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { classId } = await params;
  const { termId: requestedTermId } = await searchParams;
  const supabase = await createClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name, subject")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<ClassRow>();

  if (!klass) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That class wasn&apos;t found (or isn&apos;t in your school).{" "}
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

  function termHref(termId: string): string {
    return `/gradebook/${classId}?termId=${termId}`;
  }

  // No terms configured at all — the school hasn't run Settings -> Terms
  // yet (or the seeding trigger never ran). Never render a grid with
  // nothing to scope it to (design spec §3 Screen 2 "Empty (no term
  // configured)").
  if (allTerms.length === 0) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <Link href="/gradebook" className="text-sm text-accent underline">
          &larr; Gradebook
        </Link>
        <h1 className="text-xl font-semibold text-foreground">{klass.name}</h1>
        <p className="text-sm text-muted">
          This school hasn&apos;t set up its terms yet.{" "}
          {isAdminRole(membership.role) ? (
            <>
              An admin can name your terms in{" "}
              <Link href="/settings/terms" className="text-accent underline">
                Settings
              </Link>
              .
            </>
          ) : (
            "Ask an admin to set up your terms."
          )}
        </p>
      </div>
    );
  }

  // `selectedTerm` is guaranteed non-null past this point: resolveCurrentTerm
  // only returns null for an EMPTY terms list, and the early return above
  // already handled that case. Re-typed here (not cast with `as`) so every
  // use below is genuinely null-safe, not just asserted so.
  const currentTerm: Term = requestedTerm ?? (resolveCurrentTerm(allTerms, new Date()) as Term);

  const [{ data: assignments }, { data: enrolments }] = await Promise.all([
    supabase
      .from("assignments")
      .select("id, title, points_possible, due_at, source_system")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .neq("status", "archived")
      .is("deleted_at", null)
      .eq("term_id", currentTerm.id)
      .order("due_at", { ascending: true, nullsFirst: false })
      .returns<AssignmentRow[]>(),
    supabase
      .from("enrolments")
      .select("student_id, students(id, first_name, last_name)")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .is("deleted_at", null)
      .is("end_date", null)
      .returns<{ student_id: string; students: StudentRow | null }[]>(),
  ]);

  const assignmentRows = assignments ?? [];
  const students = (enrolments ?? [])
    .map((e) => e.students)
    .filter((s): s is StudentRow => s !== null)
    .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`));

  let submissions: SubmissionRow[] = [];
  if (assignmentRows.length > 0 && students.length > 0) {
    const { data } = await supabase
      .from("submissions")
      .select("assignment_id, student_id, score, grade_label")
      .eq("school_id", membership.schoolId)
      .in(
        "assignment_id",
        assignmentRows.map((a) => a.id),
      )
      .is("deleted_at", null)
      .returns<SubmissionRow[]>();
    submissions = data ?? [];
  }

  const markByKey = new Map(submissions.map((s) => [`${s.assignment_id}:${s.student_id}`, s]));

  function markDisplay(assignmentId: string, studentId: string): string | null {
    const mark = markByKey.get(`${assignmentId}:${studentId}`);
    if (!mark) return null;
    if (mark.score !== null) return String(mark.score);
    return mark.grade_label;
  }

  const canWrite = isStaffRole(membership.role);

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <div>
        <Link href="/gradebook" className="text-sm text-accent underline">
          &larr; Gradebook
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{klass.name}</h1>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <TermPicker terms={allTerms} selectedTermId={currentTerm.id} hrefForTerm={termHref} />
      </div>

      {canWrite && (
        <Card className="flex flex-col gap-3">
          <form action={createAssessment} className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-foreground">New assessment</h2>
            <input type="hidden" name="class_id" value={classId} />
            <input type="hidden" name="term_id" value={currentTerm.id} />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Field label="What's this mark for?" name="title" required placeholder="Term 3 test" className="flex-1" />
              <Field label="Out of" name="points_possible" type="number" placeholder="50" />
              <Field label="Date" name="due_at" type="date" />
            </div>
            <SubmitButton className={`${BUTTON_PRIMARY} self-start`} pendingLabel="Adding…">
              Add &amp; enter marks
            </SubmitButton>
          </form>
        </Card>
      )}

      {students.length === 0 ? (
        <p className="text-sm text-muted">
          No students in this class yet.{" "}
          <Link href="/students" className="text-accent underline">
            Enrol students first
          </Link>
          .
        </p>
      ) : assignmentRows.length === 0 ? (
        <p className="text-sm text-muted">
          No marks yet for {currentTerm.name}. Record your first set of marks — a test, a quiz, an
          oral. It takes about a minute.
        </p>
      ) : (
        <>
          <DesktopGrid
            classId={classId}
            selectedTermId={currentTerm.id}
            assignments={assignmentRows}
            students={students}
            markDisplay={markDisplay}
          />
          <MobileGridToggle
            assessmentsView={
              <AssessmentsList
                classId={classId}
                selectedTermId={currentTerm.id}
                assignments={assignmentRows}
                students={students}
                markByKey={markByKey}
              />
            }
            studentsView={
              <StudentsList
                classId={classId}
                selectedTermId={currentTerm.id}
                students={students}
                assignments={assignmentRows}
                markByKey={markByKey}
              />
            }
          />
        </>
      )}
    </div>
  );
}

function assessmentHref(classId: string, assignmentId: string, termId: string | null): string {
  return termId
    ? `/gradebook/${classId}/assessment/${assignmentId}?termId=${termId}`
    : `/gradebook/${classId}/assessment/${assignmentId}`;
}

function studentHref(classId: string, studentId: string, termId: string | null): string {
  return termId ? `/gradebook/${classId}/student/${studentId}?termId=${termId}` : `/gradebook/${classId}/student/${studentId}`;
}

function DesktopGrid({
  classId,
  selectedTermId,
  assignments,
  students,
  markDisplay,
}: {
  classId: string;
  selectedTermId: string | null;
  assignments: AssignmentRow[];
  students: StudentRow[];
  markDisplay: (assignmentId: string, studentId: string) => string | null;
}) {
  const columns: DataGridColumn[] = assignments.map((a) => ({
    key: a.id,
    header: (
      <div className="flex flex-col gap-1">
        {isEditableProvenance(a.source_system) ? (
          <Link href={assessmentHref(classId, a.id, selectedTermId)} className="text-accent underline">
            {a.title}
          </Link>
        ) : (
          <span title="Synced from Google Classroom — edit it there, not here.">{a.title}</span>
        )}
        <Badge variant="neutral">{provenanceLabel(a.source_system)}</Badge>
      </div>
    ),
  }));

  const studentAverages: (number | null)[] = [];
  const rows: DataGridRow[] = students.map((s) => {
    const cells: Record<string, React.ReactNode> = {};
    const numericScores: number[] = [];
    for (const a of assignments) {
      const display = markDisplay(a.id, s.id);
      if (display !== null) {
        cells[a.id] = display;
        const asNumber = Number(display);
        if (Number.isFinite(asNumber) && display.trim() !== "") numericScores.push(asNumber);
      }
    }
    const avg = classAverage(numericScores);
    studentAverages.push(avg);
    return {
      key: s.id,
      rowHeader: (
        <Link href={studentHref(classId, s.id, selectedTermId)} className="text-accent underline">
          {s.first_name} {s.last_name}
        </Link>
      ),
      cells: { ...cells, __average: avg !== null ? String(avg) : "—" },
    };
  });

  const columnsWithAverage: DataGridColumn[] = [
    ...columns,
    // Flagged in web/lib/gradebook/marks.ts: this codebase has no
    // subscription-tier/entitlement system yet, so this "Standard tier"
    // computed column is shown to every school unconditionally in v1 —
    // there is nothing to gate it against today.
    { key: "__average", header: <span className="text-muted">Average</span> },
  ];

  const overallAverage = classAverage(studentAverages);
  const classAvgRow: DataGridRow = {
    key: "__class_avg",
    rowHeader: <span className="font-medium text-foreground">Class avg</span>,
    cells: {
      ...Object.fromEntries(
        assignments.map((a) => {
          const scores = students
            .map((s) => markDisplay(a.id, s.id))
            .filter((d): d is string => d !== null)
            .map(Number)
            .filter(Number.isFinite);
          const avg = classAverage(scores);
          return [a.id, avg !== null ? String(avg) : "—"];
        }),
      ),
      __average: overallAverage !== null ? String(overallAverage) : "—",
    },
  };

  return (
    <DataGrid rowHeaderLabel="Student" columns={columnsWithAverage} rows={[...rows, classAvgRow]} />
  );
}

function AssessmentsList({
  classId,
  selectedTermId,
  assignments,
  students,
  markByKey,
}: {
  classId: string;
  selectedTermId: string | null;
  assignments: AssignmentRow[];
  students: StudentRow[];
  markByKey: Map<string, SubmissionRow>;
}) {
  return (
    <List>
      {assignments.map((a) => {
        const { entered: enteredCount, total, blank } = countEntry(
          students.map((s) => (markByKey.has(`${a.id}:${s.id}`) ? 0 : null)),
        );
        return (
          <ListRow key={a.id}>
            <Link href={assessmentHref(classId, a.id, selectedTermId)} className="flex w-full flex-col gap-1">
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                {a.title}
                <Badge variant="neutral">{provenanceLabel(a.source_system)}</Badge>
              </span>
              <span className="font-mono text-xs text-subtle">
                {enteredCount} of {total} entered · {blank} blank
              </span>
            </Link>
          </ListRow>
        );
      })}
      {assignments.length === 0 && <ListRowEmpty>No assessments yet.</ListRowEmpty>}
    </List>
  );
}

function StudentsList({
  classId,
  selectedTermId,
  students,
  assignments,
  markByKey,
}: {
  classId: string;
  selectedTermId: string | null;
  students: StudentRow[];
  assignments: AssignmentRow[];
  markByKey: Map<string, SubmissionRow>;
}) {
  return (
    <List>
      {students.map((s) => {
        const entered = assignments.filter((a) => markByKey.has(`${a.id}:${s.id}`)).length;
        return (
          <ListRow key={s.id}>
            <Link href={studentHref(classId, s.id, selectedTermId)} className="flex w-full items-center justify-between">
              <span className="text-sm font-medium text-foreground">
                {s.first_name} {s.last_name}
              </span>
              <span className="font-mono text-xs text-subtle">
                {entered} of {assignments.length} marks
              </span>
            </Link>
          </ListRow>
        );
      })}
      {students.length === 0 && <ListRowEmpty>No students in this class yet.</ListRowEmpty>}
    </List>
  );
}
