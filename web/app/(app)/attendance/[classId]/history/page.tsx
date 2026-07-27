// Attendance Screen 3 — class attendance history (design spec §3 Screen 3).
// The one place the §6.7 sticky 2-axis grid is reused (students × dates —
// a genuine fit, confirmed as a general pattern by this second, unrelated
// use, not a Gradebook one-off). Never renders below `md`; the mobile
// fallback collapses to two <List> views behind a segmented toggle, same
// discipline as Gradebook's own class grid.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { DataGrid, type DataGridColumn, type DataGridRow } from "@/components/ui/data-grid";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { TermPicker } from "@/components/ui/term-picker";
import { MobileGridToggle } from "@/components/ui/mobile-grid-toggle";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { ATTENDANCE_STATUS_META } from "@/lib/attendance/status-meta";
import { resolveCurrentTerm, type Term } from "@/lib/terms/terms";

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
  date: string;
}

interface MarkRow {
  register_id: string;
  student_id: string;
  status: AttendanceStatus;
}

export default async function ClassAttendanceHistoryPage({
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
    .select("id, name")
    .eq("id", classId)
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .maybeSingle<ClassRow>();

  if (!klass) {
    return (
      <div className="max-w-5xl">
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

  const { data: terms } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, sort_order")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<Term[]>();
  const allTerms = terms ?? [];
  const requestedTerm = allTerms.find((t) => t.id === requestedTermId) ?? null;

  function termHref(termId: string): string {
    return `/attendance/${classId}/history?termId=${termId}`;
  }

  if (allTerms.length === 0) {
    return (
      <div className="flex max-w-2xl flex-col gap-4">
        <Link href={`/attendance/${classId}`} className="text-sm text-accent underline">
          &larr; {klass.name}
        </Link>
        <h1 className="text-xl font-semibold text-foreground">{klass.name} · history</h1>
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

  const currentTerm: Term = requestedTerm ?? (resolveCurrentTerm(allTerms, new Date()) as Term);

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

  const { data: registers } = await supabase
    .from("attendance_registers")
    .select("id, date")
    .eq("school_id", membership.schoolId)
    .eq("class_id", classId)
    .gte("date", currentTerm.starts_on)
    .lte("date", currentTerm.ends_on)
    .is("deleted_at", null)
    .order("date", { ascending: true })
    .returns<RegisterRow[]>();
  const registerRows = registers ?? [];

  let marks: MarkRow[] = [];
  if (registerRows.length > 0) {
    const { data: markRows } = await supabase
      .from("attendance_marks")
      .select("register_id, student_id, status")
      .eq("school_id", membership.schoolId)
      .in(
        "register_id",
        registerRows.map((r) => r.id),
      )
      .is("deleted_at", null)
      .returns<MarkRow[]>();
    marks = markRows ?? [];
  }

  const markByKey = new Map(marks.map((m) => [`${m.register_id}:${m.student_id}`, m.status]));

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div>
        <Link href={`/attendance/${classId}`} className="text-sm text-accent underline">
          &larr; {klass.name}
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{klass.name} · history</h1>
      </div>

      <TermPicker terms={allTerms} selectedTermId={currentTerm.id} hrefForTerm={termHref} />

      {students.length === 0 ? (
        <p className="text-sm text-muted">
          No students in this class yet.{" "}
          <Link href="/students" className="text-accent underline">
            Enrol students first
          </Link>
          .
        </p>
      ) : registerRows.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted">No registers yet for {currentTerm.name}.</p>
          <Link
            href={`/attendance/${classId}`}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Take today&apos;s register
          </Link>
        </div>
      ) : (
        <>
          <DesktopGrid classId={classId} students={students} registers={registerRows} markByKey={markByKey} />
          <MobileGridToggle
            assessmentsView={
              <DateList classId={classId} students={students} registers={registerRows} markByKey={markByKey} />
            }
            studentsView={
              <StudentList
                classId={classId}
                selectedTermId={currentTerm.id}
                students={students}
                registers={registerRows}
                markByKey={markByKey}
              />
            }
          />
        </>
      )}
    </div>
  );
}

function studentPct(students: StudentRow[], registers: RegisterRow[], markByKey: Map<string, AttendanceStatus>, studentId: string): string {
  if (registers.length === 0) return "—";
  const present = registers.filter((r) => markByKey.get(`${r.id}:${studentId}`) === "present").length;
  return `${Math.round((present / registers.length) * 100)}%`;
}

function DesktopGrid({
  classId,
  students,
  registers,
  markByKey,
}: {
  classId: string;
  students: StudentRow[];
  registers: RegisterRow[];
  markByKey: Map<string, AttendanceStatus>;
}) {
  const columns: DataGridColumn[] = [
    ...registers.map((r) => ({
      key: r.id,
      header: (
        <Link href={`/attendance/${classId}?date=${r.date}`} className="text-accent underline">
          {r.date.slice(5)}
        </Link>
      ),
    })),
    { key: "__pct", header: <span className="text-muted">% present</span> },
  ];

  const rows: DataGridRow[] = students.map((s) => {
    const cells: Record<string, React.ReactNode> = {};
    for (const r of registers) {
      const status = markByKey.get(`${r.id}:${s.id}`);
      if (status) {
        const meta = ATTENDANCE_STATUS_META[status];
        cells[r.id] = (
          <span
            className={`inline-flex size-6 items-center justify-center rounded-md ${meta.bgClass} ${meta.textClass}`}
            title={meta.label}
          >
            {meta.letter}
          </span>
        );
      }
    }
    cells.__pct = studentPct(students, registers, markByKey, s.id);
    return {
      key: s.id,
      rowHeader: (
        <Link href={`/attendance/${classId}/student/${s.id}`} className="text-accent underline">
          {s.first_name} {s.last_name}
        </Link>
      ),
      cells,
    };
  });

  return (
    <div className="flex flex-col gap-2">
      <DataGrid rowHeaderLabel="Student" columns={columns} rows={rows} />
      <div className="flex flex-wrap gap-3">
        {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map((k) => {
          const meta = ATTENDANCE_STATUS_META[k];
          return (
            <span key={k} className="flex items-center gap-1.5 text-xs text-muted">
              <span className={`inline-flex size-4 items-center justify-center rounded ${meta.bgClass} ${meta.textClass} text-[10px]`}>
                {meta.letter}
              </span>
              {meta.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function DateList({
  classId,
  students,
  registers,
  markByKey,
}: {
  classId: string;
  students: StudentRow[];
  registers: RegisterRow[];
  markByKey: Map<string, AttendanceStatus>;
}) {
  return (
    <List>
      {registers.map((r) => {
        const present = students.filter((s) => markByKey.get(`${r.id}:${s.id}`) === "present").length;
        return (
          <ListRow key={r.id}>
            <Link href={`/attendance/${classId}?date=${r.date}`} className="flex w-full items-center justify-between">
              <span className="text-sm font-medium text-foreground">{r.date}</span>
              <span className="font-mono text-xs text-subtle">
                {present}/{students.length} present
              </span>
            </Link>
          </ListRow>
        );
      })}
      {registers.length === 0 && <ListRowEmpty>No registers yet.</ListRowEmpty>}
    </List>
  );
}

function StudentList({
  classId,
  selectedTermId,
  students,
  registers,
  markByKey,
}: {
  classId: string;
  selectedTermId: string;
  students: StudentRow[];
  registers: RegisterRow[];
  markByKey: Map<string, AttendanceStatus>;
}) {
  return (
    <List>
      {students.map((s) => {
        const absences = registers.filter((r) => markByKey.get(`${r.id}:${s.id}`) === "absent").length;
        return (
          <ListRow key={s.id}>
            <Link
              href={`/attendance/${classId}/student/${s.id}?termId=${selectedTermId}`}
              className="flex w-full items-center justify-between"
            >
              <span className="text-sm font-medium text-foreground">
                {s.first_name} {s.last_name}
              </span>
              <span className="font-mono text-xs text-subtle">
                {studentPct(students, registers, markByKey, s.id)} · {absences} absent
              </span>
            </Link>
          </ListRow>
        );
      })}
      {students.length === 0 && <ListRowEmpty>No students in this class yet.</ListRowEmpty>}
    </List>
  );
}
