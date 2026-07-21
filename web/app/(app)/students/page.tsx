import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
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
        <form
          action={addStudent}
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
        >
          <h2 className="text-sm font-medium text-foreground">Add a student</h2>
          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1 text-sm text-foreground">
              First name
              <input
                name="first_name"
                required
                className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm text-foreground">
              Last name
              <input
                name="last_name"
                required
                className="rounded-md border border-border bg-surface px-3 py-2 outline-none focus:border-primary focus:ring-1 focus:ring-ring"
              />
            </label>
          </div>
          <button
            type="submit"
            className="self-start rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Add student
          </button>
        </form>
      )}

      {(classes ?? []).length === 0 && (
        <p className="rounded-md border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">
          No classes yet —{" "}
          <Link href="/classes" className="underline">
            create one first
          </Link>{" "}
          so you can enrol a student.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {(students ?? []).map((s) => {
          const activeEnrolments = (s.enrolments ?? []).filter((e) => !e.end_date);
          return (
            <li key={s.id} className="rounded-lg border border-border bg-surface p-4">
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
                  <span
                    key={e.id}
                    className="rounded-full bg-surface-raised px-3 py-1 text-xs text-muted"
                  >
                    {e.classes?.name}
                    {e.classes?.subject ? ` — ${e.classes.subject}` : ""}
                  </span>
                ))}
                {activeEnrolments.length === 0 && (
                  <span className="text-xs text-subtle">Not enrolled in any class yet.</span>
                )}
              </div>

              {canWrite && (classes ?? []).length > 0 && (
                <form action={enrolStudent} className="mt-3 flex items-center gap-2">
                  <input type="hidden" name="student_id" value={s.id} />
                  <select
                    name="class_id"
                    required
                    defaultValue=""
                    className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
                  >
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
                  <button
                    type="submit"
                    className="rounded-md border border-border px-3 py-1 text-sm text-foreground hover:bg-surface-raised"
                  >
                    Enrol
                  </button>
                </form>
              )}
            </li>
          );
        })}
        {(students ?? []).length === 0 && <li className="text-sm text-muted">No students yet.</li>}
      </ul>
    </div>
  );
}
