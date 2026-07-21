import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { CARD_STATIC } from "@/lib/styles";

export default async function DashboardPage() {
  const membership = await getCurrentMembership();
  const supabase = await createClient();

  // These counts are read through the caller's own RLS-scoped client — the
  // `.eq('school_id', ...)` filter below is a query-shape convenience
  // (indexed column, fewer rows to filter client-side), NOT what makes this
  // safe. RLS's `is_school_staff`/`is_school_member` policies are what
  // actually stop this from ever returning another school's rows, even if
  // this filter were removed or wrong.
  const [{ count: classCount }, { count: studentCount }] = await Promise.all([
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", membership.schoolId)
      .is("deleted_at", null),
  ]);

  const hasClasses = (classCount ?? 0) > 0;
  const hasStudents = (studentCount ?? 0) > 0;

  return (
    <div className="flex max-w-2xl flex-col gap-8 animate-fade-in">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {membership.schoolName}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Signed in as {membership.email} · <span className="capitalize">{membership.role}</span>
        </p>
      </div>

      <div className={CARD_STATIC}>
        <h2 className="text-sm font-medium text-foreground">Get to your first report card</h2>
        <p className="mt-1 text-sm text-muted">
          A report needs a class, a student, and that student enrolled in the class. Three quick
          steps:
        </p>
        <ol className="mt-4 flex flex-col gap-2 text-sm">
          <li className="flex items-center gap-2">
            <StepBadge done={hasClasses} n={1} />
            <Link href="/classes" className="text-accent underline">
              Create a class
            </Link>
            <span className="text-muted">— e.g. &ldquo;8A Mathematics&rdquo;</span>
          </li>
          <li className="flex items-center gap-2">
            <StepBadge done={hasStudents} n={2} />
            <Link href="/students" className="text-accent underline">
              Add a student
            </Link>
          </li>
          <li className="flex items-center gap-2">
            <StepBadge done={hasClasses && hasStudents} n={3} />
            <Link href="/students" className="text-accent underline">
              Enrol the student in the class
            </Link>
            <span className="text-muted">— then open their report page</span>
          </li>
        </ol>
      </div>
    </div>
  );
}

function StepBadge({ done, n }: { done: boolean; n: number }) {
  return (
    <span
      className={
        done
          ? "flex h-5 w-5 items-center justify-center rounded-full bg-success text-xs font-medium text-white"
          : "flex h-5 w-5 items-center justify-center rounded-full border border-border-strong text-xs font-medium text-subtle"
      }
    >
      <span aria-hidden="true">{done ? "✓" : n}</span>
      <span className="sr-only">{done ? `Step ${n}, complete` : `Step ${n}, not yet done`}</span>
    </span>
  );
}
