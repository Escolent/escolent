// Gradebook Screen 3 — mark entry (design spec §3). Deliberately spare: one
// assessment, all students, one input each. Zero AI (plan §0) — a mark is a
// human-owned fact.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { Field } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_SECONDARY, SELECT_BASE } from "@/lib/styles";
import { provenanceLabel } from "@/lib/gradebook/provenance";
import type { Term } from "@/lib/gradebook/terms";
import { MarkEntryForm } from "./_components/mark-entry-form";
import { editAssessment } from "./actions";

interface AssignmentRow {
  id: string;
  title: string;
  points_possible: number | null;
  due_at: string | null;
  term_id: string | null;
  source_system: string | null;
}

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface SubmissionRow {
  student_id: string;
  score: number | null;
  grade_label: string | null;
}

export default async function MarkEntryPage({
  params,
}: {
  params: Promise<{ classId: string; assessmentId: string }>;
}) {
  const membership = await getCurrentMembership();
  const { classId, assessmentId } = await params;
  const supabase = await createClient();

  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, title, points_possible, due_at, term_id, source_system")
    .eq("id", assessmentId)
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .maybeSingle<AssignmentRow>();

  if (!assignment) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That assessment wasn&apos;t found (or isn&apos;t in your school).{" "}
          <Link href={`/gradebook/${classId}`} className="text-accent underline">
            Back to the class
          </Link>
        </p>
      </div>
    );
  }

  const [{ data: enrolments }, { data: submissionsData }, { data: terms }] = await Promise.all([
    supabase
      .from("enrolments")
      .select("student_id, students(id, first_name, last_name)")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .is("deleted_at", null)
      .is("end_date", null)
      .returns<{ student_id: string; students: StudentRow | null }[]>(),
    supabase
      .from("submissions")
      .select("student_id, score, grade_label")
      .eq("school_id", membership.schoolId)
      .eq("assignment_id", assessmentId)
      .is("deleted_at", null)
      .returns<SubmissionRow[]>(),
    supabase
      .from("terms")
      .select("id, name, starts_on, ends_on, sort_order")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .returns<Term[]>(),
  ]);

  const students = (enrolments ?? [])
    .map((e) => e.students)
    .filter((s): s is StudentRow => s !== null)
    .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`));

  const initialValues: Record<string, string> = {};
  for (const sub of submissionsData ?? []) {
    initialValues[sub.student_id] = sub.score !== null ? String(sub.score) : (sub.grade_label ?? "");
  }

  const allTerms = terms ?? [];
  const isReadOnly = assignment.source_system === "google_classroom";
  const canWrite = isStaffRole(membership.role) && !isReadOnly;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <Link href={`/gradebook/${classId}`} className="text-sm text-accent underline">
          &larr; Back to class
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{assignment.title}</h1>
        <p className="mt-1 text-sm text-muted">
          {provenanceLabel(assignment.source_system)}
          {assignment.points_possible !== null ? ` · Out of ${assignment.points_possible}` : ""}
          {assignment.due_at ? ` · ${new Date(assignment.due_at).toLocaleDateString()}` : ""}
        </p>
      </div>

      {isReadOnly && (
        <p className="text-sm text-muted">
          Synced from Google Classroom — edit it there, not here. The marks below are shown for reference only.
        </p>
      )}

      {canWrite && (
        <details className="text-sm">
          <summary className="cursor-pointer text-accent underline">Edit assessment</summary>
          <form action={editAssessment} className="mt-3 flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <input type="hidden" name="class_id" value={classId} />
            <input type="hidden" name="assignment_id" value={assessmentId} />
            <Field label="What's this mark for?" name="title" required defaultValue={assignment.title} />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Field
                label="Out of"
                name="points_possible"
                type="number"
                defaultValue={assignment.points_possible !== null ? String(assignment.points_possible) : ""}
              />
              <Field
                label="Date"
                name="due_at"
                type="date"
                defaultValue={assignment.due_at ? assignment.due_at.slice(0, 10) : ""}
              />
              <label className="flex flex-col gap-1 text-sm text-foreground">
                Term
                <select name="term_id" defaultValue={assignment.term_id ?? ""} className={SELECT_BASE}>
                  <option value="">No term</option>
                  {allTerms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <SubmitButton className={`${BUTTON_SECONDARY} self-start`} pendingLabel="Saving…">
              Save details
            </SubmitButton>
          </form>
        </details>
      )}

      {students.length === 0 ? (
        <p className="text-sm text-muted">
          No students in this class yet.{" "}
          <Link href="/students" className="text-accent underline">
            Enrol students first
          </Link>
          .
        </p>
      ) : canWrite ? (
        <MarkEntryForm
          classId={classId}
          assignmentId={assessmentId}
          pointsPossible={assignment.points_possible}
          students={students}
          initialValues={initialValues}
        />
      ) : (
        <ReadOnlyMarksList students={students} initialValues={initialValues} pointsPossible={assignment.points_possible} />
      )}
    </div>
  );
}

function ReadOnlyMarksList({
  students,
  initialValues,
  pointsPossible,
}: {
  students: StudentRow[];
  initialValues: Record<string, string>;
  pointsPossible: number | null;
}) {
  return (
    <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
      {students.map((s) => (
        <div key={s.id} className="flex items-center justify-between px-4 py-3">
          <span className="text-sm text-foreground">
            {s.first_name} {s.last_name}
          </span>
          <span className="font-mono text-sm text-foreground">
            {initialValues[s.id] || "—"}
            {pointsPossible !== null && initialValues[s.id] ? ` / ${pointsPossible}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
