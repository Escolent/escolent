// Shared state shape for the "Ask Escolent" attendance assistant — used by
// BOTH actions.ts files (this folder's, and [classId]/actions.ts's) and by
// the shared client component (components/attendance/ask-escolent-bar.tsx).
// A plain module, not "use server": a "use server" file may only export
// async functions (see gradebook/[classId]/assessment/[assessmentId]/
// state.ts for the same split, for the same reason).
import type { AttendanceStatusWord } from "@/lib/attendance/assistant";

export interface AskProvenance {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd: number;
}

export interface AskCandidate {
  id: string;
  name: string;
  /** The student's current mark status, if any — carried alongside so
   * selecting a candidate can build the mark-pending card entirely
   * client-side, with no second server round trip. */
  currentStatus: AttendanceStatusWord | null;
}

// Every variant below is exactly what the finalized Claude Design
// prototype's own state machine distinguishes (aiAwaiting / aiApplied /
// aiAmbiguous / aiIsAction) — see attendance_final.html's renderVals().
export type AskResult =
  | { kind: "query"; askedText: string; answerText: string; provenance: AskProvenance }
  // A plain informational reply — "I couldn't find a student matching
  // that name", "open a class's own register to mark or submit it", the
  // generic fallback. Never proposes anything; nothing to approve.
  | { kind: "info"; askedText: string; answerText: string; provenance: AskProvenance }
  | {
      kind: "ambiguous";
      askedText: string;
      status: AttendanceStatusWord;
      candidates: AskCandidate[];
      generationId: string;
      provenance: AskProvenance;
    }
  | {
      kind: "mark_pending";
      askedText: string;
      studentId: string;
      studentName: string;
      status: AttendanceStatusWord;
      fromStatus: AttendanceStatusWord | null;
      generationId: string;
      provenance: AskProvenance;
    }
  | { kind: "submit_pending"; askedText: string; generationId: string; provenance: AskProvenance }
  | { kind: "applied"; message: string };

export interface AskState {
  status: "idle" | "ok" | "error";
  message: string | null;
  result: AskResult | null;
}

export const initialAskState: AskState = { status: "idle", message: null, result: null };
