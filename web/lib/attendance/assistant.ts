// Escolent attendance — the "Ask Escolent" assistant's DETERMINISTIC half.
// No Supabase, no `fetch`, nothing async. The model itself is called
// exactly once per query, through the one gateway (ai.run("attendance.
// assistant", ...) — never here, never any other file), and its ONLY job is
// to classify intent and echo back what it heard. Every function in this
// file is what turns that classification into a safe, auditable action
// against REAL data:
//
//   - parseAssistantOutput: strictly validates the model's raw JSON text,
//     fails closed to "unclear" on anything malformed.
//   - matchStudentByName: matches a raw, model-echoed name fragment against
//     the REAL enrolled roster — the model never picks which student it
//     means, this does, and it never guesses between multiple candidates
//     either (that becomes a disambiguation choice the human resolves).
//
// This split is the direct answer to ADR-011 point 3 (the hardening
// requirement): a wrong guess here would be a wrong fact on a specific
// child's attendance record, so "which real student" is never left to a
// language model's own judgment, even when it was given the real roster as
// context — it's kept to the part LLMs are actually good at (reading free
// text), and everything downstream of "which real row" is ordinary,
// testable code.

export type AssistantQueryType = "absent_on_date" | "most_missed_this_term" | "unsupported";
export type AttendanceStatusWord = "present" | "late" | "absent" | "excused";

export type AssistantIntent =
  | { kind: "query"; queryType: AssistantQueryType; date: string | null }
  | { kind: "mark"; studentNameRaw: string; status: AttendanceStatusWord }
  | { kind: "submit" }
  | { kind: "unclear" };

const STATUS_WORDS: readonly AttendanceStatusWord[] = ["present", "late", "absent", "excused"];
const QUERY_TYPES: readonly AssistantQueryType[] = ["absent_on_date", "most_missed_this_term", "unsupported"];

function isStatusWord(x: unknown): x is AttendanceStatusWord {
  return typeof x === "string" && (STATUS_WORDS as readonly string[]).includes(x);
}

function isQueryType(x: unknown): x is AssistantQueryType {
  return typeof x === "string" && (QUERY_TYPES as readonly string[]).includes(x);
}

/** Strips a leading/trailing markdown code fence — a common model habit
 * even when the prompt explicitly forbids one — before attempting
 * JSON.parse, so a fenced-but-otherwise-valid response doesn't fail closed
 * for a purely cosmetic reason. */
function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Parses the model's raw text output into a safe, typed AssistantIntent.
 * FAIL CLOSED: any malformed JSON, any shape that doesn't match one of the
 * four legal kinds, any wrong field type — all of it becomes
 * `{kind:"unclear"}`, never a thrown error the user sees and never a
 * silent guess. This is the one function standing between "whatever text a
 * language model produced" and code that might act on a child's record, so
 * it stays deliberately strict.
 */
export function parseAssistantOutput(raw: string): AssistantIntent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(raw));
  } catch {
    return { kind: "unclear" };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { kind: "unclear" };
  }
  const obj = parsed as Record<string, unknown>;

  if (obj.kind === "query") {
    const queryType = isQueryType(obj.query_type) ? obj.query_type : "unsupported";
    const date = typeof obj.date === "string" && obj.date.trim() !== "" ? obj.date.trim() : null;
    return { kind: "query", queryType, date };
  }
  if (obj.kind === "mark") {
    const studentNameRaw = typeof obj.student_name_raw === "string" ? obj.student_name_raw.trim() : "";
    if (studentNameRaw === "" || !isStatusWord(obj.status)) {
      return { kind: "unclear" };
    }
    return { kind: "mark", studentNameRaw, status: obj.status };
  }
  if (obj.kind === "submit") {
    return { kind: "submit" };
  }
  return { kind: "unclear" };
}

// ---------------------------------------------------------------------------
// Deterministic roster matching
// ---------------------------------------------------------------------------

export interface RosterStudent {
  id: string;
  name: string;
}

export interface MatchResult {
  matches: RosterStudent[];
}

/** Lowercases, strips diacritics (NFD decomposition + combining-mark
 * removal — "Théo" -> "theo"), and collapses whitespace. Applied to both
 * sides of every comparison below so an accent-typing difference never
 * causes a false "no match". */
function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Matches a raw, model-echoed name fragment against the REAL roster —
 * never a static/hardcoded list (the prototype's own known weakness, per
 * ADR-011 point 3), and never a choice the model makes itself. An exact
 * full-name match (normalized) wins outright; otherwise every roster
 * student who shares a first- or last-name TOKEN with the query is a
 * candidate. Zero candidates means the caller must refuse to propose
 * anything; more than one means the caller must show a disambiguation
 * choice — this function itself never guesses between them.
 */
export function matchStudentByName(roster: RosterStudent[], rawName: string): MatchResult {
  const needle = normalize(rawName);
  if (needle === "") return { matches: [] };

  const exact = roster.filter((s) => normalize(s.name) === needle);
  if (exact.length > 0) return { matches: exact };

  const needleTokens = new Set(needle.split(" ").filter((t) => t.length > 0));
  const candidates = roster.filter((s) => {
    const nameTokens = normalize(s.name)
      .split(" ")
      .filter((t) => t.length > 0);
    return nameTokens.some((t) => needleTokens.has(t));
  });

  return { matches: candidates };
}

// ---------------------------------------------------------------------------
// Deterministic query answers — the model classifies WHICH question was
// asked; these functions phrase the answer from data a Server Action
// already computed with a plain, real database query. No number or name a
// user ever sees on the query path is generated text.
// ---------------------------------------------------------------------------

export interface AbsentOnDateAnswerInput {
  dateLabel: string;
  awayCount: number;
  /** staff-reviewer fix: was a register actually taken (draft or
   * submitted) for this date/scope at all? The absence of a register is
   * NOT evidence that everyone was present — it is the absence of any
   * evidence at all. Callers MUST thread this through from a real
   * existence check (did a matching `attendance_registers` row come back?)
   * rather than defaulting `awayCount` to 0 when nothing was found. */
  registerTaken: boolean;
  /** The class name, for the class-scoped caller ([classId]/actions.ts)
   * only. `null`/omitted for the whole-school caller (attendance/actions.ts),
   * which has no single class to name. */
  classLabel?: string | null;
}

// Deliberately DIFFERENT definitions of "missed" from buildMostMissedAnswer
// below — on purpose, not an oversight (staff-reviewer finding: the two
// numbers must never silently mean different things to whoever reads
// both). This function answers "who wasn't in the room for the full
// session today", which should count a late arrival and an already-excused
// absence alongside a plain absence — all three mean the student was not
// present the whole time. buildMostMissedAnswer answers a different
// question — "which students have an escalating PATTERN worth a pastoral
// conversation" — where lateness and an already-excused, explained absence
// are not the same signal as an unexplained one, so only `status =
// 'absent'` counts there. Since the two answers measure different things
// by design, each one's own wording says exactly what it counted, so a
// Deputy Head asking both questions never mistakes one number for the
// other.
export function buildAbsentOnDateAnswer(input: AbsentOnDateAnswerInput): string {
  const { dateLabel, awayCount, registerTaken, classLabel } = input;
  if (!registerTaken) {
    return classLabel
      ? `No register was taken for ${classLabel} on ${dateLabel}.`
      : `No register was taken anywhere on ${dateLabel}.`;
  }
  if (awayCount === 0) {
    return `Everyone was present on ${dateLabel}.`;
  }
  return `${awayCount} ${awayCount === 1 ? "student was" : "students were"} marked away (absent, late, or excused) on ${dateLabel}.`;
}

export interface MostMissedAnswerInput {
  notableCount: number;
}

/** Counts ONLY `status = 'absent'` (never late/excused) — see the
 * definitional note on buildAbsentOnDateAnswer above for why that's a
 * deliberate, different choice from that function's broader "away" count.
 * "Absences" in this sentence's own wording already says precisely what
 * was counted. */
export function buildMostMissedAnswer(input: MostMissedAnswerInput): string {
  if (input.notableCount === 0) {
    return "No students have any recorded absences this term.";
  }
  return `${input.notableCount} ${input.notableCount === 1 ? "student has" : "students have"} 3 or more absences this term.`;
}

export const UNSUPPORTED_QUERY_ANSWER =
  "I can answer questions about your classes' attendance, or mark and submit registers when you ask directly — try one of the suggestions below.";

function addDays(dateIso: string, delta: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Resolves the model's echoed `date` field (an ISO date, or a relative word
 * like "yesterday"/"today") against a reference date — the register's own
 * date on Screen 2, or the calendar day currently selected on Screen 1.
 * Anything else (missing, unparseable, a word we don't recognise) falls
 * back to the reference date itself: defaulting to "today" is the least
 * surprising interpretation of an ambiguous date, and this function never
 * guesses at a DIFFERENT day than what was actually said.
 */
export function resolveQueryDate(raw: string | null, referenceDateIso: string): string {
  const word = (raw ?? "").trim().toLowerCase();
  if (word === "" || word === "today") return referenceDateIso;
  if (word === "yesterday") return addDays(referenceDateIso, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(word)) return word;
  return referenceDateIso;
}
