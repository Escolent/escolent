"use client";

// The "Ask Escolent" attendance assistant (design spec §7 UPDATE / ADR-011).
// Shared by Screen 1 (query-only) and Screen 2 (full: query + mark +
// submit) — the SAME component, because the only real difference is which
// callbacks the caller wires up: Screen 1 never passes `onApproveMark`/
// `onApproveSubmit`, so a "pending"/"ambiguous" result never appears there
// even if the model somehow classified one (the Server Action behind
// Screen 1's `askAction` refuses those intents server-side before this
// component ever sees them — see attendance/actions.ts).
//
// Approval gate (ADR-011 point 2, non-negotiable): a "mark"/"submit"
// classification is ALWAYS shown as a named, specific pending proposal with
// Approve/Discard — nothing is ever applied automatically. "Select" on an
// ambiguous result only narrows WHICH student the proposal is about; it is
// not itself a write, and still requires a separate Approve click after.
import { useState, useTransition } from "react";
import { Spinner } from "@/components/ui/spinner";
import { BUTTON_PRIMARY, INPUT_BASE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import type { AttendanceStatusWord } from "@/lib/attendance/assistant";
import type { AskCandidate, AskProvenance, AskState } from "@/app/(app)/attendance/ask-state";
import { initialAskState } from "@/app/(app)/attendance/ask-state";

function formatProvenance(p: AskProvenance): string {
  return `${p.model} · ${p.inputTokens}+${p.outputTokens} tokens · ${p.latencyMs}ms · $${p.costUsd.toFixed(6)}`;
}

const STATUS_LABEL: Record<string, string> = { present: "Present", late: "Late", absent: "Absent", excused: "Excused" };

export function AskEscolentBar({
  suggestions,
  askAction,
  onApproveMark,
  onApproveSubmit,
}: {
  suggestions: string[];
  askAction: (query: string) => Promise<AskState>;
  /** Only provided on Screen 2 — writes ONE mark immediately on Approve. */
  onApproveMark?: (studentId: string, status: AttendanceStatusWord, generationId: string) => Promise<AskState>;
  /** Only provided on Screen 2 — submits the register AS CURRENTLY SHOWN
   * on screen (not a stale snapshot from when the proposal was made): the
   * caller re-submits the real register form via a ref, this callback just
   * stamps the AI provenance onto that same, single write path. */
  onApproveSubmit?: (generationId: string) => Promise<AskState>;
}) {
  const [prompt, setPrompt] = useState("");
  const [state, setState] = useState<AskState>(initialAskState);
  const [isPending, startTransition] = useTransition();

  function runAsk(query: string) {
    if (!query.trim()) return;
    setPrompt(query);
    startTransition(async () => {
      const next = await askAction(query);
      setState(next);
    });
  }

  function selectCandidate(
    askedText: string,
    candidate: AskCandidate,
    status: AttendanceStatusWord,
    generationId: string,
    provenance: AskProvenance,
  ) {
    setState({
      status: "ok",
      message: null,
      result: {
        kind: "mark_pending",
        askedText,
        studentId: candidate.id,
        studentName: candidate.name,
        status,
        fromStatus: candidate.currentStatus,
        generationId,
        provenance,
      },
    });
  }

  function approve() {
    const result = state.result;
    if (!result) return;
    startTransition(async () => {
      if (result.kind === "mark_pending" && onApproveMark) {
        const next = await onApproveMark(result.studentId, result.status, result.generationId);
        setState(next);
      } else if (result.kind === "submit_pending" && onApproveSubmit) {
        const next = await onApproveSubmit(result.generationId);
        setState(next);
      }
    });
  }

  function discard() {
    setState(initialAskState);
    setPrompt("");
  }

  const result = state.result;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Ask Escolent</h2>
        <span className="text-xs text-muted">
          Query attendance, or ask it to mark and submit — nothing changes until you approve it.
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAsk(prompt);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='e.g. "Mark Théo Lambert late today" or "Who was absent yesterday?"'
          className={cn(INPUT_BASE, "min-h-11 flex-1")}
        />
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending || undefined}
          className={cn(BUTTON_PRIMARY, "min-h-11 disabled:opacity-55")}
        >
          {isPending && <Spinner />}
          {isPending ? "Thinking…" : "Ask"}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => runAsk(s)}
            className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted hover:bg-surface-raised"
          >
            {s}
          </button>
        ))}
      </div>

      {state.status === "error" && state.message && <p className="text-sm text-danger">{state.message}</p>}

      {result && (
        <div className="rounded-lg bg-surface-raised p-4">
          {result.kind !== "applied" && <p className="text-xs text-muted">You asked: &ldquo;{result.askedText}&rdquo;</p>}

          {result.kind === "query" && (
            <>
              <p className="mt-2 text-sm text-foreground">{result.answerText}</p>
              <p className="mt-1.5 font-mono text-xs text-subtle">{formatProvenance(result.provenance)}</p>
            </>
          )}

          {result.kind === "info" && (
            <>
              <p className="mt-2 text-sm text-foreground">{result.answerText}</p>
              <p className="mt-1.5 font-mono text-xs text-subtle">{formatProvenance(result.provenance)}</p>
            </>
          )}

          {result.kind === "ambiguous" && (
            <>
              <p className="mt-2 text-sm text-foreground">More than one student matches that — who did you mean?</p>
              <div className="mt-2 flex flex-col gap-1.5">
                {result.candidates.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-md bg-surface px-3 py-2 text-sm">
                    <span className="text-foreground">{c.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        selectCandidate(result.askedText, c, result.status, result.generationId, result.provenance)
                      }
                      className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
                    >
                      Select
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-1.5 font-mono text-xs text-subtle">{formatProvenance(result.provenance)}</p>
            </>
          )}

          {result.kind === "mark_pending" && (
            <>
              <p className="mt-2 text-sm text-foreground">
                Mark {result.studentName} as {STATUS_LABEL[result.status]}
                {result.fromStatus ? ` (currently ${STATUS_LABEL[result.fromStatus]})` : ""}.
              </p>
              <p className="mt-1.5 font-mono text-xs text-subtle">{formatProvenance(result.provenance)}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={approve}
                  disabled={isPending || !onApproveMark}
                  className="rounded-md bg-success px-4 py-1.5 text-xs font-medium text-white disabled:opacity-55"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={discard}
                  className="rounded-md border border-border px-4 py-1.5 text-xs font-medium text-foreground"
                >
                  Discard
                </button>
              </div>
            </>
          )}

          {result.kind === "submit_pending" && (
            <>
              <p className="mt-2 text-sm text-foreground">Submit today&apos;s register as currently shown.</p>
              <p className="mt-1.5 font-mono text-xs text-subtle">{formatProvenance(result.provenance)}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={approve}
                  disabled={isPending || !onApproveSubmit}
                  className="rounded-md bg-success px-4 py-1.5 text-xs font-medium text-white disabled:opacity-55"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={discard}
                  className="rounded-md border border-border px-4 py-1.5 text-xs font-medium text-foreground"
                >
                  Discard
                </button>
              </div>
            </>
          )}

          {result.kind === "applied" && (
            <p className="flex items-center gap-1.5 text-sm text-success">
              <span
                aria-hidden="true"
                className="flex size-4 items-center justify-center rounded-full bg-success text-[10px] text-white"
              >
                ✓
              </span>
              {result.message}
            </p>
          )}
        </div>
      )}

      <p className="text-xs text-subtle">
        Escolent never marks or infers attendance on its own — every change here was typed and approved by a
        person.
      </p>
    </div>
  );
}
