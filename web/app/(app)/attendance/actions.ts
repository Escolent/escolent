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
    const awayCount = await countAwayOnDate(supabase, membership.schoolId, classIds, resolvedDate);
    return {
      status: "ok",
      message: null,
      result: {
        kind: "query",
        askedText: trimmed,
        answerText: buildAbsentOnDateAnswer({ dateLabel: resolvedDate, awayCount }),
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

// Shared with [classId]/actions.ts's own query handling would duplicate
// this; kept small and local since the class-scoped version there filters
// by ONE register (a plain .eq), not a whole-school IN-list — different
// enough shapes that a shared helper would need its own branching anyway.
async function countAwayOnDate(
  supabase: SupabaseClient,
  schoolId: string,
  classIds: string[],
  dateIso: string,
): Promise<number> {
  if (classIds.length === 0) return 0;
  const { data: registers } = await supabase
    .from("attendance_registers")
    .select("id")
    .eq("school_id", schoolId)
    .in("class_id", classIds)
    .eq("date", dateIso)
    .is("deleted_at", null)
    .returns<{ id: string }[]>();
  const registerIds = (registers ?? []).map((r: { id: string }) => r.id);
  if (registerIds.length === 0) return 0;
  const { count } = await supabase
    .from("attendance_marks")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .in("register_id", registerIds)
    .neq("status", "present")
    .is("deleted_at", null);
  return count ?? 0;
}

async function countNotableAbsentees(
  supabase: SupabaseClient,
  schoolId: string,
  classIds: string[],
  term: Term,
): Promise<number> {
  if (classIds.length === 0) return 0;
  const { data: registers } = await supabase
    .from("attendance_registers")
    .select("id")
    .eq("school_id", schoolId)
    .in("class_id", classIds)
    .gte("date", term.starts_on)
    .lte("date", term.ends_on)
    .is("deleted_at", null)
    .returns<{ id: string }[]>();
  const registerIds = (registers ?? []).map((r: { id: string }) => r.id);
  if (registerIds.length === 0) return 0;
  const { data: absences } = await supabase
    .from("attendance_marks")
    .select("student_id")
    .eq("school_id", schoolId)
    .in("register_id", registerIds)
    .eq("status", "absent")
    .is("deleted_at", null)
    .returns<{ student_id: string }[]>();
  const counts = new Map<string, number>();
  for (const a of absences ?? []) counts.set(a.student_id, (counts.get(a.student_id) ?? 0) + 1);
  return [...counts.values()].filter((n) => n >= NOTABLE_ABSENCE_THRESHOLD).length;
}
