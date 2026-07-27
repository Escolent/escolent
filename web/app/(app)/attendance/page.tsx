// Attendance Screen 1 — the single entry point (design spec §2/§3 Screen
// 1). Today's registers for the staff member's classes (per build-plan
// §2a, "my classes" = every class at the school, matching Gradebook's own
// live precedent — no teacher <-> class teaching-assignment table exists
// yet), plus the admin-only school-wide completeness tally, plus the
// query-only "Ask Escolent" bar.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isAdminRole } from "@/lib/session";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { List, ListRow } from "@/components/ui/list";
import { AskEscolentBar } from "@/components/attendance/ask-escolent-bar";
import { completenessTally } from "@/lib/attendance/history";
import { toDateOnly } from "@/lib/terms/terms";
import { DateNav } from "./_components/date-nav";
import { askAttendanceOverview } from "./actions";

interface ClassRow {
  id: string;
  name: string;
  subject: string | null;
  homeroom_staff_id: string | null;
}

interface RegisterRow {
  id: string;
  class_id: string;
  status: "draft" | "submitted";
}

interface MarkRow {
  register_id: string;
  status: "present" | "late" | "absent" | "excused";
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dateLabel(dateIso: string, todayIso: string): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  const weekday = WEEKDAY_NAMES[d.getUTCDay()];
  const suffix = `${weekday.slice(0, 3)} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
  return dateIso === todayIso ? `Today · ${suffix}` : suffix;
}

function addDaysIso(dateIso: string, delta: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toDateOnly(d);
}

function isWeekend(dateIso: string): boolean {
  const day = new Date(`${dateIso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const membership = await getCurrentMembership();
  const { date: requestedDate } = await searchParams;
  const supabase = await createClient();

  const todayIso = toDateOnly(new Date());
  const selectedDate = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : todayIso;

  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, subject, homeroom_staff_id")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .order("name", { ascending: true })
    .returns<ClassRow[]>();
  const classRows = classes ?? [];

  let registers: RegisterRow[] = [];
  let marks: MarkRow[] = [];
  if (classRows.length > 0) {
    const { data: registerRows } = await supabase
      .from("attendance_registers")
      .select("id, class_id, status")
      .eq("school_id", membership.schoolId)
      .eq("date", selectedDate)
      .in(
        "class_id",
        classRows.map((c) => c.id),
      )
      .is("deleted_at", null)
      .returns<RegisterRow[]>();
    registers = registerRows ?? [];

    if (registers.length > 0) {
      const { data: markRows } = await supabase
        .from("attendance_marks")
        .select("register_id, status")
        .eq("school_id", membership.schoolId)
        .in(
          "register_id",
          registers.map((r) => r.id),
        )
        .is("deleted_at", null)
        .returns<MarkRow[]>();
      marks = markRows ?? [];
    }
  }

  const registerByClass = new Map(registers.map((r) => [r.class_id, r]));
  const marksByRegister = new Map<string, MarkRow[]>();
  for (const m of marks) {
    const list = marksByRegister.get(m.register_id) ?? [];
    list.push(m);
    marksByRegister.set(m.register_id, list);
  }

  const isAdmin = isAdminRole(membership.role);

  let teacherNameByStaffId = new Map<string, string>();
  if (isAdmin) {
    const staffIds = [...new Set(classRows.map((c) => c.homeroom_staff_id).filter((id): id is string => !!id))];
    if (staffIds.length > 0) {
      const { data: staffRows } = await supabase
        .from("staff")
        .select("id, first_name, last_name")
        .eq("school_id", membership.schoolId)
        .in("id", staffIds)
        .returns<{ id: string; first_name: string; last_name: string }[]>();
      teacherNameByStaffId = new Map((staffRows ?? []).map((s) => [s.id, `${s.first_name} ${s.last_name}`]));
    }
  }

  const tally = isAdmin
    ? completenessTally(
        classRows.map((c) => ({
          classId: c.id,
          className: c.name,
          teacherName: c.homeroom_staff_id ? (teacherNameByStaffId.get(c.homeroom_staff_id) ?? null) : null,
          registerStatus: registerByClass.get(c.id)?.status ?? null,
        })),
      )
    : null;

  const basePath = "/attendance";
  const prevHref = `${basePath}?date=${addDaysIso(selectedDate, -1)}`;
  const nextHref = `${basePath}?date=${addDaysIso(selectedDate, 1)}`;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Attendance</h1>
        <div className="mt-2">
          <DateNav
            dateIso={selectedDate}
            dateLabel={dateLabel(selectedDate, todayIso)}
            prevHref={prevHref}
            nextHref={nextHref}
            basePath={basePath}
          />
        </div>
      </div>

      <AskEscolentBar
        suggestions={["Who was absent yesterday?", "Which students have missed the most this term?"]}
        askAction={askAttendanceOverview.bind(null, selectedDate)}
      />

      {classRows.length === 0 ? (
        <p className="text-sm text-muted">
          No classes yet. Attendance follows your classes —{" "}
          <Link href="/classes" className="text-accent underline">
            create one first
          </Link>
          .
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {isWeekend(selectedDate) && (
            <Alert variant="notice">
              {WEEKDAY_NAMES[new Date(`${selectedDate}T00:00:00Z`).getUTCDay()]} — most schools don&apos;t take a
              register today. You can still take one.
            </Alert>
          )}

          <List>
            {classRows.map((c) => {
              const register = registerByClass.get(c.id);
              const registerMarks = register ? (marksByRegister.get(register.id) ?? []) : [];
              const present = registerMarks.filter((m) => m.status === "present").length;
              return (
                <ListRow key={c.id} className="sm:items-center">
                  <Link
                    href={`/attendance/${c.id}?date=${selectedDate}`}
                    className="flex w-full flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="text-sm font-medium text-foreground">
                      {c.name}
                      {c.subject && <span className="ml-2 font-normal text-muted">{c.subject}</span>}
                    </span>
                    {!register && <Badge variant="neutral">Not taken</Badge>}
                    {register?.status === "draft" && <Badge variant="draft">Draft · {registerMarks.length} marked</Badge>}
                    {register?.status === "submitted" && (
                      <Badge variant="success">
                        Submitted · {present}/{registerMarks.length}
                      </Badge>
                    )}
                  </Link>
                </ListRow>
              );
            })}
          </List>

          {isAdmin && tally && (
            <details className="rounded-2xl border border-border bg-surface p-5">
              <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm text-foreground">
                <span>
                  Registers taken today:{" "}
                  <span className="font-mono font-medium">
                    {tally.done} of {tally.total}
                  </span>
                </span>
                <span className="text-xs text-accent underline">Still to take</span>
              </summary>
              <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3">
                {tally.outstanding.length === 0 ? (
                  <p className="text-xs text-muted">Every register is in.</p>
                ) : (
                  tally.outstanding.map((o) => (
                    <div key={o.classId} className="flex items-center justify-between gap-2 text-xs">
                      <Link href={`/attendance/${o.classId}?date=${selectedDate}`} className="text-foreground">
                        {o.className}
                      </Link>
                      <span className="text-muted">{o.teacherName ?? "—"}</span>
                    </div>
                  ))
                )}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
