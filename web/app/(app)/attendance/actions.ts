"use server";

// Screen 1's "Ask Escolent" bar — QUERY ONLY (build-plan §3: mark/submit is
// deliberately Screen-2-only, since only there is a single class+date
// already in view; attempting a class-ambiguous write from here would need
// a second name-matching problem — matching a CLASS, not a student — that
// this build doesn't take on). A "mark"/"submit" classification from here
// always gets redirected to "open the class's own register" rather than
// attempted.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ai } from "@escolent/ai-gateway";
import { createClient } from "@/lib/supabase/server";
import { getCurrentMembership, isStaffRole } from "@/lib/session";
import {
  buildAbsentOnDateAnswer,
  buildMostMissedAnswer,
  parseAssistantOutput,
  resolveQueryDate,
  UNSUPPORTED_QUERY_ANSWER,
} from "@/lib/attendance/assistant";
import { NOTABLE_ABSENCE_THRESHOLD } from "@/lib/attendance/history";
import { resolveCurrentTerm, type Term } from "@/lib/terms/terms";
import type { AskProvenance, AskState } from "./ask-state";

function errorState(message: string): AskState {
  return { status: "error", message, result: null };
}

export async function askAttendanceOverview(dateIso: string, query: string): Promise<AskState> {
  const membership = await getCurrentMembership();
  if (!isStaffRole(membership.role)) {
    return errorState("Only staff can use the attendance assistant.");
  }
  const trimmed = query.trim();
  if (!trimmed) {
    return errorState("Ask a question first.");
  }

  const supabase = await createClient();
  let provenance: AskProvenance;
  let rawOutput: string;

  try {
    // No roster/mark context needed here — Screen 1 never proposes a
    // write, so the model is only ever asked to classify a QUESTION.
    const result = await ai.run(
      "attendance.assistant",
      { class_name: "your classes", today: dateIso, query: trimmed, roster_json: "[]" },
      { supabase, schoolId: membership.schoolId },
    );
    provenance = {
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: result.usage.latencyMs,
      costUsd: result.usage.costUsd,
    };
    rawOutput = typeof result.output === "string" ? result.output : "";
  } catch {
    return errorState("The assistant couldn't answer that just now — try again.");
  }

  const intent = parseAssistantOutput(rawOutput);

  if (intent.kind === "mark" || intent.kind === "submit") {
    return {
      status: "ok",
      message: null,
      result: {
        kind: "info",
        askedText: trimmed,
        answerText: "Open a class's own register to mark or submit it — I can only do that from there.",
        provenance,
      },
    };
  }

  if (intent.kind === "unclear" || intent.queryType === "unsupported") {
    return {
      status: "ok",
      message: null,
      result: { kind: "info", askedText: trimmed, answerText: UNSUPPORTED_QUERY_ANSWER, provenance },
    };
  }

  const { data: classes } = await supabase
    .from("classes")
    .select("id")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<{ id: string }[]>();
  const classIds = (classes ?? []).map((c) => c.id);

  if (intent.queryType === "absent_on_date") {
    const resolvedDate = resolveQueryDate(intent.date, dateIso);
    const { awayCount, registerTaken } = await countAwayOnDate(supabase, membership.schoolId, classIds, resolvedDate);
    return {
      status: "ok",
      message: null,
      result: {
        kind: "query",
        askedText: trimmed,
        // classLabel: null — this is the whole-school query, there is no
        // single class to name (see [classId]/actions.ts for the
        // class-scoped equivalent, which passes the class's own name).
        answerText: buildAbsentOnDateAnswer({ dateLabel: resolvedDate, awayCount, registerTaken, classLabel: null }),
        provenance,
      },
    };
  }

  // most_missed_this_term — whole-school, current term (resolved against
  // the currently-selected day, not necessarily the calendar's real today).
  const { data: terms } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, sort_order")
    .eq("school_id", membership.schoolId)
    .is("deleted_at", null)
    .returns<Term[]>();
  const currentTerm = resolveCurrentTerm(terms ?? [], new Date(`${dateIso}T00:00:00Z`));
  const notableCount = currentTerm
    ? await countNotableAbsentees(supabase, membership.schoolId, classIds, currentTerm)
    : 0;

  return {
    status: "ok",
    message: null,
    result: { kind: "query", askedText: trimmed, answerText: buildMostMissedAnswer({ notableCount }), provenance },
  };
}

interface AwayOnDateResult {
  awayCount: number;
  /** staff-reviewer fix: did a register (draft or submitted) actually exist
   * for this date, across the school's classes, at all? `awayCount` alone
   * can't distinguish "checked, zero were away" from "nothing was ever
   * recorded" — both used to return 0 and get reported as "everyone was
   * present", a false safety claim built from missing data. */
  registerTaken: boolean;
}

// Shared with [classId]/actions.ts's own query handling would duplicate
// this; kept small and local since the class-scoped version there filters
// by ONE register (a plain .eq), not a whole-school IN-list — different
// enough shapes that a shared helper would need its own branching anyway.
async function countAwayOnDate(
  supabase: SupabaseClient,
  schoolId: string,
  classIds: string[],
  dateIso: string,
): Promise<AwayOnDateResult> {
  if (classIds.length === 0) return { awayCount: 0, registerTaken: false };
  const { data: registers } = await supabase
    .from("attendance_registers")
    .select("id")
    .eq("school_id", schoolId)
    .in("class_id", classIds)
    .eq("date", dateIso)
    .is("deleted_at", null)
    .returns<{ id: string }[]>();
  const registerIds = (registers ?? []).map((r: { id: string }) => r.id);
  if (registerIds.length === 0) return { awayCount: 0, registerTaken: false };
  const { count } = await supabase
    .from("attendance_marks")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .in("register_id", registerIds)
    .neq("status", "present")
    .is("deleted_at", null);
  return { awayCount: count ?? 0, registerTaken: true };
}

// staff-reviewer fix: this used to fetch every register in the term across
// every class, then every absent mark on every one of those registers, into
// this Server Action, and aggregate in JS with a Map — at a real school
// (thousands of registers/marks a term across dozens of classes) that risks
// PostgREST request-size/URL-length limits (a huge `.in("register_id",
// [...])` list) and pulls far more data into this action than it needs.
// Pushed into Postgres instead, via the attendance_notable_absentees RPC
// (supabase/migrations/20260727150000_attendance_absence_counts_rpc.sql) —
// a plain SECURITY INVOKER function, so it runs as the caller's own
// `authenticated` role and is scoped by the SAME RLS policies as every
// other query in this file (`is_school_staff`), never a service-role-style
// bypass. countAwayOnDate above is NOT changed to use it: that one query is
// bounded by "registers for one day across this school's classes" (at most
// one register per class), a much smaller and non-scaling shape than "every
// register across an entire TERM", so the same fix isn't needed there yet.
async function countNotableAbsentees(
  supabase: SupabaseClient,
  schoolId: string,
  classIds: string[],
  term: Term,
): Promise<number> {
  if (classIds.length === 0) return 0;
  // NOTE ON TYPING: this project has no generated Supabase `Database` type
  // (every client is the plain, untyped `SupabaseClient`), and with that
  // default, `.rpc(...).returns<T[]>()`'s own type-level array/single-object
  // guard misfires on an untyped RPC call (it cannot tell the function
  // returns a SET, not one row) — a TypeScript-only quirk, not a runtime
  // one. Casting the raw `data` below is the same "we know the real shape,
  // Postgres/RLS enforces it at runtime" trust every other `.returns<T>()`
  // call in this codebase already places in the client, just expressed as
  // a cast instead of a generic here because that's the form that compiles.
  const { data } = await supabase.rpc("attendance_notable_absentees", {
    p_school_id: schoolId,
    p_class_ids: classIds,
    p_start_date: term.starts_on,
    p_end_date: term.ends_on,
    p_min_count: NOTABLE_ABSENCE_THRESHOLD,
  });
  const absentees = (data ?? []) as { student_id: string; absence_count: number }[];
  return absentees.length;
}
