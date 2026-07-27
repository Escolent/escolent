// Attendance Screen 4 — one student's attendance for one term (design spec
// §3 Screen 4 / §7 — the AI-native payoff: "Write report comment" hands off
// to the existing report page, pre-selected, exactly like Gradebook's own
// Screen 4. Attendance is un-re-typed evidence the report draft reads from,
// not a second generation surface here.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/session";
import { List, ListRow, ListRowEmpty } from "@/components/ui/list";
import { TermPicker } from "@/components/ui/term-picker";
import { BUTTON_PRIMARY } from "@/lib/styles";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { computeAttendanceStats } from "@/lib/attendance/history";
import { ATTENDANCE_STATUS_META } from "@/lib/attendance/status-meta";
import { resolveCurrentTerm, type Term } from "@/lib/terms/terms";

interface StudentRow {
  id: string;
  first_name: string;
  last_name: string;
}

interface ClassRow {
  id: string;
  name: string;
}

interface RegisterRow {
  id: string;
  date: string;
}

interface MarkRow {
  register_id: string;
  status: AttendanceStatus;
  note: string | null;
}

export default async function StudentAttendancePage({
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
      .select("id, name")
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
  const currentTerm = requestedTerm ?? resolveCurrentTerm(allTerms, new Date());

  function termHref(termId: string): string {
    return `/attendance/${classId}/student/${studentId}?termId=${termId}`;
  }

  const studentName = `${student.first_name} ${student.last_name}`;

  let registers: RegisterRow[] = [];
  let marks: MarkRow[] = [];
  if (currentTerm) {
    const { data: registerRows } = await supabase
      .from("attendance_registers")
      .select("id, date")
      .eq("school_id", membership.schoolId)
      .eq("class_id", classId)
      .gte("date", currentTerm.starts_on)
      .lte("date", currentTerm.ends_on)
      .is("deleted_at", null)
      .order("date", { ascending: true })
      .returns<RegisterRow[]>();
    registers = registerRows ?? [];

    if (registers.length > 0) {
      const { data: markRows } = await supabase
        .from("attendance_marks")
        .select("register_id, status, note")
        .eq("school_id", membership.schoolId)
        .eq("student_id", studentId)
        .in(
          "register_id",
          registers.map((r) => r.id),
        )
        .is("deleted_at", null)
        .returns<MarkRow[]>();
      marks = markRows ?? [];
    }
  }

  const markByRegister = new Map(marks.map((m) => [m.register_id, m]));
  const stats = computeAttendanceStats(registers.map((r) => markByRegister.get(r.id)?.status ?? "present"));
  const nonPresentDays = registers
    .map((r) => ({ date: r.date, mark: markByRegister.get(r.id) }))
    .filter((d): d is { date: string; mark: MarkRow } => !!d.mark && d.mark.status !== "present");

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <Link href={`/attendance/${classId}`} className="text-sm text-accent underline">
          &larr; {klass.name}
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground">{studentName}</h1>
      </div>

      <TermPicker terms={allTerms} selectedTermId={currentTerm?.id ?? null} hrefForTerm={termHref} />

      {!currentTerm ? (
        <p className="text-sm text-muted">This school hasn&apos;t set up its terms yet.</p>
      ) : registers.length === 0 ? (
        <p className="text-sm text-muted">No attendance recorded for {studentName} this term yet.</p>
      ) : (
        <>
          <div className="rounded-2xl border border-border bg-surface p-6">
            <p className="font-mono text-base text-foreground">
              Present {stats.presentPct}% · {stats.present} of {stats.total} · {stats.absent} absent ·{" "}
              {stats.late} late
            </p>
          </div>

          <Link href={`/students/${studentId}/report?classId=${classId}`} className={`${BUTTON_PRIMARY} self-start`}>
            Write report comment
          </Link>

          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Days not present</p>
            <List>
              {nonPresentDays.map((d) => {
                const meta = ATTENDANCE_STATUS_META[d.mark.status];
                return (
                  <ListRow key={d.date}>
                    <span className="text-sm text-foreground">{d.date}</span>
                    <span className={`flex items-center gap-1.5 text-sm ${meta.textClass}`}>
                      <span className={`inline-flex size-5 items-center justify-center rounded ${meta.bgClass} text-[11px]`}>
                        {meta.letter}
                      </span>
                      {meta.label}
                      {d.mark.note ? ` — ${d.mark.note}` : ""}
                    </span>
                  </ListRow>
                );
              })}
              {nonPresentDays.length === 0 && <ListRowEmpty>Present every day recorded this term.</ListRowEmpty>}
            </List>
          </div>
        </>
      )}
    </div>
  );
}
