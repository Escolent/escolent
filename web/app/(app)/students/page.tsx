import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SELECT_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import { addStudent, enrolStudent } from "./actions";

interface ClassRow {
  id: string;
  name: string;
  subject: string | null;
}

interface EnrolmentRow {
  id: string;
  class_id: string;
  end_date: string | null;
  classes: ClassRow | null;
}

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
  enrolments: EnrolmentRow[] | null;
}

export default async function StudentsPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  const [{ data: students }, { data: classes }] = await Promise.all([
    supabase
      .from("students")
      .select("id, first_name, last_name, enrolments(id, class_id, end_date, classes(id, name, subject))")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<StudentRow[]>(),
    supabase
      .from("classes")
      .select("id, name, subject")
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null)
      .order("name")
      .returns<ClassRow[]>(),
  ]);

  const canWrite = isStaffRole(membership.role);

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Students</h1>
        <p className="mt-1 text-sm text-muted">
          Enrol a student in a class to unlock report generation for that subject.
        </p>
      </div>

      {canWrite && (
        <Card className="flex flex-col gap-3">
          <form action={addStudent} className="flex flex-col gap-3">
            <h2 className="text-sm font-medium text-foreground">Add a student</h2>
            {/* Stacks below sm — two side-by-side inputs with no fallback
                was a real mobile squeeze (design/DESIGN-SYSTEM.md v1.1 §3.3). */}
            <div className="flex flex-col gap-3 sm:flex-row">
              <Field label="First name" name="first_name" required className="flex-1" />
              <Field label="Last name" name="last_name" required className="flex-1" />
            </div>
            <SubmitButton className={`${BUTTON_PRIMARY} self-start`} pendingLabel="Adding…">
              Add student
            </SubmitButton>
          </form>
        </Card>
      )}

      {(classes ?? []).length === 0 && (
        <Alert variant="warning">
          No classes yet —{" "}
          <Link href="/classes" className="underline">
            create one first
          </Link>{" "}
          so you can enrol a student.
        </Alert>
      )}

      <ul className="flex flex-col gap-3">
        {(students ?? []).map((s) => {
          const activeEnrolments = (s.enrolments ?? []).filter((e) => !e.end_date);
          return (
            <Card key={s.id} className="p-4">
              <div className="flex items-center justify-between">
                <p className="font-medium text-foreground">
                  {s.first_name} {s.last_name}
                </p>
                {activeEnrolments.length > 0 && (
                  <Link href={`/students/${s.id}/report`} className="text-sm text-accent underline">
                    Generate report
                  </Link>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-2">
                {activeEnrolments.map((e) => (
                  <Badge key={e.id}>
                    {e.classes?.name}
                    {e.classes?.subject ? ` — ${e.classes.subject}` : ""}
                  </Badge>
                ))}
                {activeEnrolments.length === 0 && (
                  <span className="text-xs text-subtle">Not enrolled in any class yet.</span>
                )}
              </div>

              {canWrite && (classes ?? []).length > 0 && (
                <form
                  action={enrolStudent}
                  className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <input type="hidden" name="student_id" value={s.id} />
                  <select name="class_id" required defaultValue="" className={cn(SELECT_BASE, "flex-1 sm:flex-none")}>
                    <option value="" disabled>
                      Enrol in class…
                    </option>
                    {(classes ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.subject ? ` — ${c.subject}` : ""}
                      </option>
                    ))}
                  </select>
                  <SubmitButton className={BUTTON_SECONDARY} pendingLabel="Enrolling…">
                    Enrol
                  </SubmitButton>
                </form>
              )}
            </Card>
          );
        })}
        {(students ?? []).length === 0 && <li className="text-sm text-muted">No students yet.</li>}
      </ul>
    </div>
  );
}
