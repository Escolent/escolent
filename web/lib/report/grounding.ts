// Escolent — report-card generation grounding (closes ADR-009's original
// gap; see DECISIONS.md's new ADR-012 for the full decision record).
//
// R5-08 previously used ONLY the teacher's own free-text notes as the AI
// prompt's input. This file formats two real, structured facts about the
// student — their graded work this term, and their attendance rate this
// term — into short, plain-language summaries the prompt can include
// alongside those notes. It does not add a new AI call: the gateway's
// existing single ai.run('report_card.comment', ...) call just receives one
// more rendered template variable (see prompt version 5,
// 20260808000000_report_card_prompt_v5_academic_context.sql).
//
// Same discipline as every other lib/ file in this codebase: pure,
// DOM/Supabase-free formatting logic here; the actual DB reads (which
// submissions/marks exist for this student/class/term) live in
// app/(app)/students/[studentId]/report/actions.ts, right next to the
// ai.run() call they feed.
//
// Deliberately NOT a data dump. The formatted strings below are short (one
// line each) and phrased as supporting context, not a spreadsheet — the
// new prompt version instructs the model to use this only to ground and
// support what the teacher's own notes already say, never to lead with
// numbers or let the comment read like a report generated from a table.
import type { AttendanceStats } from "@/lib/attendance/history";

export interface GradedWorkItem {
  assignmentTitle: string;
  /** Exactly one of score/gradeLabel is expected to be meaningful per
   * submissions' own shape (numeric mark OR a symbolic grade_label) — both
   * are accepted here and formatted together when both happen to be set,
   * rather than this module picking one and silently dropping the other. */
  score: number | null;
  pointsPossible: number | null;
  gradeLabel: string | null;
}

/**
 * "Recent graded work: Fractions Quiz — 8/10; Reading Reflection — B+."
 * Empty input produces an honest empty-state sentence, never a blank line
 * that could read as "nothing to report" — matching this codebase's
 * standing four-states discipline (NFR-REL-01) even inside a plain string.
 */
export function formatGradedWorkSummary(items: GradedWorkItem[]): string {
  if (items.length === 0) {
    return "No graded work recorded yet this term.";
  }
  const parts = items.map((item) => {
    const mark = formatMark(item);
    return mark ? `${item.assignmentTitle} — ${mark}` : item.assignmentTitle;
  });
  return `Recent graded work: ${parts.join("; ")}.`;
}

function formatMark(item: GradedWorkItem): string | null {
  const bits: string[] = [];
  if (item.score !== null) {
    bits.push(item.pointsPossible !== null ? `${item.score}/${item.pointsPossible}` : String(item.score));
  }
  if (item.gradeLabel) {
    bits.push(item.gradeLabel);
  }
  return bits.length > 0 ? bits.join(", ") : null;
}

/**
 * "Attendance this term: present 94% (56 of 60 sessions; 3 absent, 1
 * late)." Mirrors Screen 4's own summary line (history.ts's
 * computeAttendanceStats is the same function that powers it) so a parent
 * reading BOTH the report comment and the attendance screen never sees two
 * differently-computed numbers for the same thing.
 */
export function formatAttendanceSummary(stats: AttendanceStats): string {
  if (stats.total === 0 || stats.presentPct === null) {
    return "No attendance data recorded yet this term.";
  }
  const details: string[] = [];
  if (stats.absent > 0) details.push(`${stats.absent} absent`);
  if (stats.late > 0) details.push(`${stats.late} late`);
  if (stats.excused > 0) details.push(`${stats.excused} excused`);
  const detailText = details.length > 0 ? `; ${details.join(", ")}` : "";
  return `Attendance this term: present ${stats.presentPct}% (${stats.present} of ${stats.total} sessions${detailText}).`;
}

/**
 * The single rendered value the new prompt version's {{academic_context}}
 * placeholder receives — two short sentences, always both present (each
 * degrading to its own honest "nothing yet" sentence independently, so a
 * student with marks but no attendance data — or vice versa — never
 * produces a broken or one-sided context block).
 */
export function buildAcademicContext(input: { gradedWork: GradedWorkItem[]; attendance: AttendanceStats }): string {
  return `${formatGradedWorkSummary(input.gradedWork)} ${formatAttendanceSummary(input.attendance)}`;
}
