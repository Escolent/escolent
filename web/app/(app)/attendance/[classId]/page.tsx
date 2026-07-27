// Attendance Screen 2 — the class register (design spec §3 Screen 2). All
// four states are handled below: loading (loading.tsx), empty (no
// students), error (class not found), full (the real register). Deliberately
// does NOT use the §6.7 sticky grid — one day, one axis, a list of radio
// groups (see design spec §8).
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import { Alert } from "@/components/ui/alert";
import { toDateOnly } from "@/lib/terms/terms";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { RegisterForm } from "./_components/register-form";

interface ClassRow {
  id: string;
  name: string;
}

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface RegisterRow {
  id: string;
  status: "draft" | "submitted";
  submitted_by: string | null;
  submitted_at: string | null;
}

interface MarkRow {
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
}

function dateLabel(dateIso: string): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()];
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${weekday} ${d.getUTCDate()} ${month}`;
}

export default async function ClassRegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { classId } = await params;
  const { date: requestedDate } = await searchParams;
  const supabase = await createClient();

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<ClassRow>();

  if (!klass) {
    return (
      <div className="max-w-2xl">
        <p className="text-sm text-muted">
          That class wasn&apos;t found (or isn&apos;t in your school).{" "}
          <Link href="/attendance" className="text-accent underline">
            Back to Attendance
          </Link>
          .
        </p>
      </div>
    );
  }

  const todayIso = toDateOnly(new Date());
  const dateIso = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : todayIso;

  const { data: enrolments } = await supabase
    .from("enrolments")
    .select("student_id, students(id, first_name, last_name)")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .is("deleted_at", null)
    .is("end_date", null)
    .returns<{ student_id: string; students: StudentRow | null }[]>();

  const students = (enrolments ?? [])
    .map((e) => e.students)
    .filter((s): s is StudentRow => s !== null)
    .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`));

  const { data: register } = await supabase
    .from("attendance_registers")
    .select("id, status, submitted_by, submitted_at")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .eq("date", dateIso)
    .is("deleted_at", null)
    .maybeSingle<RegisterRow>();

  let marks: MarkRow[] = [];
  if (register) {
    const { data: markRows } = await supabase
      .from("attendance_marks")
      .select("student_id, status, note")
      .eq("school_id", membership.schoolId)
      .eq("register_id", register.id)
      .is("deleted_at", null)
      .returns<MarkRow[]>();
    marks = markRows ?? [];
  }

  let submittedByName: string | null = null;
  if (register?.submitted_by) {
    const { data: staffRow } = await supabase
      .from("staff")
      .select("first_name, last_name")
      .eq("id", register.submitted_by)
      .eq("school_id", membership.schoolId)
      .maybeSingle<{ first_name: string; last_name: string }>();
    submittedByName = staffRow ? `${staffRow.first_name} ${staffRow.last_name}` : null;
  }

  const canWrite = isStaffRole(membership.role);
  const isWeekend = [0, 6].includes(new Date(`${dateIso}T00:00:00Z`).getUTCDay());

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div>
        <Link href={`/attendance?date=${dateIso}`} className="text-sm text-accent underline">
          &larr; Attendance
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">
          {klass.name}
          {register?.status !== "submitted" && " · register"}
        </h1>
        <p className="mt-1 text-sm text-muted">{dateLabel(dateIso)}</p>
      </div>

      {isWeekend && (
        <Alert variant="notice">Most schools don&apos;t take a register today. You can still take one.</Alert>
      )}

      {students.length === 0 ? (
        <p className="text-sm text-muted">
          No students in this class yet.{" "}
          <Link href="/students" className="text-accent underline">
            Enrol students first
          </Link>
          .
        </p>
      ) : !canWrite ? (
        <p className="text-sm text-muted">Only staff can take a register.</p>
      ) : (
        <RegisterForm
          classId={classId}
          dateIso={dateIso}
          students={students}
          existingMarks={marks}
          registerStatus={register?.status ?? null}
          submittedByName={submittedByName}
          submittedAt={register?.submitted_at ?? null}
        />
      )}
    </div>
  );
}
