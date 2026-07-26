// design/DESIGN-SYSTEM.md §2.6/§6.6 — the propose-and-confirm shared grammar's
// two consuming shapes: a single mapping PROPOSAL (map screen, one per column
// header) and a per-row CONFIDENCE FLAG (review screen, zero or more per row).
// Both reuse the same tier-badge/mono-confidence/always-visible-rationale
// vocabulary from tier-badge.tsx; they stay two focused exports rather than
// one because their data shapes (a ranked proposal vs. a fired flag) are
// genuinely different, not just styled differently.
import { cn } from "@/lib/utils";
import { TierBadge } from "./tier-badge";
import type { MappingProposal } from "@/lib/import/mapping-proposer";
import type { ConfidenceFlag } from "@/lib/import/confidence";
import type { GuardianConfidenceFlag } from "@/lib/import/guardian-confidence";

/** Map screen: the top proposal for one CSV header. Confidence is the
 * HEADER-level number `mapping-proposer.ts` computes (0..1) — always in
 * Geist Mono per design/DESIGN-SYSTEM.md §3, never fabricated when absent
 * (review's per-flag usage below has no equivalent number and doesn't try
 * to show one). */
export function ProposalSuggestion({ proposal, label }: { proposal: MappingProposal<string>; label: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle sm:justify-end">
      <TierBadge tier={proposal.tier} />
      <span>
        Guessed <span className="text-foreground">{label}</span>
      </span>
      <span className="font-mono text-subtle">{proposal.confidence.toFixed(3)}</span>
      <span>— {proposal.rationale}</span>
    </p>
  );
}

function LockGlyph() {
  // Blocking is a real, separate signal from "needs a look" (severity:
  // 'flag' without blocksCommit) — colour alone can't carry that (§10's
  // accessibility rule), so it gets its own glyph + a visually-hidden label,
  // not just a different shade of the same warning treatment.
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3 w-3 shrink-0">
        <rect x="3.5" y="7" width="9" height="6" rx="1.25" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.3" />
      </svg>
      <span className="sr-only">Blocks commit —</span>
    </>
  );
}

/** Review screen: one already-fired flag on one row. `before`/`after` are
 * only ever passed for an `auto-fixed` flag with a `field` — they render a
 * diff ONLY when they genuinely still differ. Under today's persistence
 * (`map/actions.ts` stores `checkRow`'s already-cleaned result as
 * `import_rows.mapped`), that's typically never once a row reaches this
 * screen — the fix already happened and was saved, so there's nothing left
 * to diff. This still does the honest comparison rather than assume a diff
 * exists, so it's correct if that persistence ever changes instead of
 * silently going stale. */
export function ConfidenceFlagRow({
  flag,
  before,
  after,
}: {
  flag: ConfidenceFlag | GuardianConfidenceFlag;
  before?: string;
  after?: string;
}) {
  const isBlocking = flag.severity === "flag" && flag.blocksCommit === true;
  const isAdvisory = flag.severity === "flag" && !flag.blocksCommit;
  const showDiff = flag.severity === "auto-fixed" && before !== undefined && after !== undefined && before !== after;

  return (
    <li
      className={cn(
        "flex flex-col gap-1 rounded-md border px-3 py-1.5 text-xs",
        isBlocking && "border-danger/40 bg-danger/5 text-danger",
        isAdvisory && "border-warning/30 bg-warning/5 text-warning",
        flag.severity === "auto-fixed" && "border-border bg-surface-raised text-muted",
      )}
    >
      <span className="flex items-center gap-1.5">
        {isBlocking && <LockGlyph />}
        {flag.message}
      </span>
      {showDiff && (
        <span className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-subtle">
          <span className="line-through">{before || "(blank)"}</span>
          <span aria-hidden="true">→</span>
          <span>{after || "(blank)"}</span>
        </span>
      )}
    </li>
  );
}

/** Review screen: a compact, non-blocking-the-button notice above "Approve &
 * commit" when the row currently has a blocking flag. Deliberately does NOT
 * disable the button — see the review page's own comment on why (this app
 * has no client-side reactivity, so a disabled button would trap a human
 * mid-edit with no way to resubmit their own fix). The real gate is
 * `review/actions.ts` re-checking `blocksCommit` on the current values at
 * commit time; this is only the visual heads-up. */
export function BlockingNotice({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-xs text-danger", className)}>
      <LockGlyph />
      This row can&apos;t be saved until the flagged issue above is fixed.
    </p>
  );
}
