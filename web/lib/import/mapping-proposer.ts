// Escolent migration agent — the column-mapping proposer. This is the seam:
// today's only implementation (`createRuleBasedMappingProposer`) runs Tiers
// 1-3 (exact / alias / fuzzy) below, entirely rule-based, zero AI spend. A
// future `createLlmMappingProposer(ai, ctx)` — NOT built yet, real API
// credit is still blocked — would implement the exact same `MappingProposer`
// interface, calling `ai.run('import.column_mapping', {...}, ctx)` on the
// CALLING STAFF MEMBER'S OWN session client (never service-role), the same
// dual-credential lesson `lib/ai/gateway.ts`'s synchronous path was built
// on. Whichever implementation is constructed is injected wherever it's
// used (see `map/page.tsx`) — nothing upstream of this file would need to
// change to swap one in. It would only ever run as a fallback when the
// rule-based top proposal's confidence is below ~0.6, preserving zero-spend
// unless a header is genuinely ambiguous (COST-DISCIPLINE.md).
//
// The human mapping dropdown remains the only commit gate regardless of
// which tier (or, later, which implementation) produced a proposal — see
// `map/actions.ts`'s `submitMapping`, which never calls this file at all;
// it trusts only the human-submitted target field per column.
import { guessTargetField, normalizeHeader } from "./mapping";
import { aliasMatch, FIELD_ALIASES } from "./aliases";
import { fuzzyMatch } from "./string-distance";
import type { StudentTargetField } from "./confidence";

export type MappingTier = "exact" | "alias" | "fuzzy" | "value-signal";

export interface MappingProposal {
  targetField: StudentTargetField;
  /** 0..1, HEADER-level confidence — a new concept this slice introduces.
   * Not to be confused with `confidence.ts`'s `checkRow` confidence, which
   * is a per-ROW data-quality score computed later, on already-mapped
   * values. This slice does not touch that system. */
  confidence: number;
  /** Human-readable "why", surfaced in the mapping UI as a hint — e.g.
   * "exact match", "alias: surname", "fuzzy match (92%) of 'last_name'". */
  rationale: string;
  tier: MappingTier;
}

export interface MappingProposer {
  /**
   * Ranked by trust-tier then confidence (see `compareProposals`) — the
   * FIRST element is always the best proposal, never merely the one with
   * the highest raw confidence number. Empty array means nothing cleared
   * any tier's floor for this header.
   *
   * `sampleValues` is accepted from day one (always `[]` in this slice) so
   * a future Tier 4 (value-signal: DOB-shaped dates, small enumerations,
   * mostly-unique tokens sampled from the column's actual data) can be
   * added later with NO signature change here or at any call site.
   */
  proposeMapping(
    header: string,
    sampleValues: string[],
    candidateFields: readonly StudentTargetField[],
  ): Promise<MappingProposal[]>;
}

const TIER_RANK: Record<MappingTier, number> = { exact: 0, alias: 1, fuzzy: 2, "value-signal": 3 };

/**
 * Ranks by TIER first, confidence only as a tie-breaker within the same
 * tier. This is deliberate, not incidental: alias confidence is a fixed
 * 0.9, but fuzzy's range (~0.82-0.99, the exact floor from
 * `string-distance.ts`'s default threshold) can numerically EXCEED 0.9 for
 * a very close typo — so sorting by raw confidence alone could let a
 * strong-but-wrong fuzzy match on one field outrank a correct alias match
 * on a different field. Ranking by tier first makes that impossible by
 * construction, and (unlike capping fuzzy's ceiling below alias's floor)
 * needs no re-tuning if either band's numbers ever change, and extends
 * cleanly to Tier 4 without revisiting this comparator.
 */
export function compareProposals(a: MappingProposal, b: MappingProposal): number {
  const tierDiff = TIER_RANK[a.tier] - TIER_RANK[b.tier];
  if (tierDiff !== 0) return tierDiff;
  return b.confidence - a.confidence;
}

const EXACT_CONFIDENCE = 1.0;
const ALIAS_CONFIDENCE = 0.9;

export function createRuleBasedMappingProposer(): MappingProposer {
  return {
    // async to match the seam (see interface doc above) — the rule-based
    // body itself is synchronous today; a future LLM-backed implementation
    // needs no signature change here.
    async proposeMapping(header, _sampleValues, candidateFields) {
      const normalized = normalizeHeader(header);
      const proposals: MappingProposal[] = [];

      // Tier 1 — exact match. Reuses guessTargetField itself (not a
      // reimplementation of its normalize-and-find logic) so this stays the
      // single source of truth for "what counts as exact." guessTargetField
      // always checks against the full STUDENT_TARGET_FIELDS, though, so
      // its result is re-checked against the caller's own `candidateFields`
      // — required for correctness if a future non-student mapper (e.g.
      // guardians) ever reuses this proposer with a narrower field list.
      const exactGuess = guessTargetField(header);
      const exact = exactGuess && candidateFields.includes(exactGuess) ? exactGuess : undefined;
      if (exact) {
        proposals.push({ targetField: exact, confidence: EXACT_CONFIDENCE, rationale: "exact match", tier: "exact" });
      }

      // Tier 2 — alias/synonym dictionary.
      const alias = aliasMatch(normalized, candidateFields);
      if (alias) {
        proposals.push({
          targetField: alias,
          confidence: ALIAS_CONFIDENCE,
          rationale: `alias: ${normalized}`,
          tier: "alias",
        });
      }

      // Tier 3 — fuzzy match against BOTH canonical names and alias tokens,
      // restricted to candidateFields. Each fuzzy candidate string is
      // resolved back to its owning target field so the proposal always
      // names a field, not a raw string.
      const fuzzyCandidates: { token: string; field: StudentTargetField }[] = [];
      for (const field of candidateFields) {
        fuzzyCandidates.push({ token: field, field });
        for (const token of FIELD_ALIASES[field]) {
          fuzzyCandidates.push({ token, field });
        }
      }
      const fuzzy = fuzzyMatch(
        normalized,
        fuzzyCandidates.map((c) => c.token),
      );
      if (fuzzy) {
        const owningField = fuzzyCandidates.find((c) => c.token === fuzzy.candidate)?.field;
        if (owningField) {
          proposals.push({
            targetField: owningField,
            confidence: fuzzy.score,
            rationale: `fuzzy match (${Math.round(fuzzy.score * 100)}%) of '${fuzzy.candidate}'`,
            tier: "fuzzy",
          });
        }
      }

      // De-dupe by targetField, keeping only each field's best (highest-tier,
      // then highest-confidence) proposal — e.g. a header that both alias-
      // and fuzzy-matches the SAME field should appear once, as the alias.
      const bestByField = new Map<StudentTargetField, MappingProposal>();
      for (const p of proposals) {
        const existing = bestByField.get(p.targetField);
        if (!existing || compareProposals(p, existing) < 0) {
          bestByField.set(p.targetField, p);
        }
      }

      return [...bestByField.values()].sort(compareProposals);
    },
  };
}
