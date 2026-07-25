// Escolent evals harness — Tier 1: rule-based, zero-cost checks. These are a HARD GATE
// — any failure here fails the example outright, without ever calling the judge (no
// point paying for a rubric score on an output that already breaks an explicit
// instruction in the prompt itself). Only checks that are genuinely objective belong
// here; anything requiring judgement (tone, warmth, whether a paraphrase is faithful)
// belongs in judge.ts instead.
import type { EvalExample } from '../types.js';

export interface DeterministicResult {
  passed: boolean;
  failures: string[];
}

// Deliberately lowercase, substring-based — good enough to catch a model talking
// about itself instead of writing the comment; not a claim of exhaustive coverage.
const REFUSAL_MARKERS = [
  'as an ai',
  'as a language model',
  'i cannot provide',
  "i can't provide",
  'i do not have enough information',
  "i don't have enough information",
  "i'm not able to",
  'i am not able to',
];

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function extractDigitSequences(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

/** Classic O(m*n) Levenshtein distance — plain, not Damerau/transposition-aware,
 * because the failure mode this exists for (a single inserted/dropped/substituted
 * letter, e.g. "Kimberly" vs "Kimberley") is already distance 1 under plain edit
 * distance. Small and self-contained rather than importing web/'s string-distance.ts
 * — this is a separate package (lib/ai), and the check needed here is narrower. */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prevRow = Array.from({ length: n + 1 }, (_, j) => j);
  let currRow = new Array<number>(n + 1);

  for (let i = 1; i <= m; i++) {
    currRow[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      currRow[j] = Math.min(prevRow[j] + 1, currRow[j - 1] + 1, prevRow[j - 1] + cost);
    }
    [prevRow, currRow] = [currRow, prevRow];
  }

  return prevRow[n];
}

/** Exact substring match first (the common case, unchanged) — only if that fails,
 * tolerate a single-character spelling variant (e.g. "Kimberly" vs "Kimberley",
 * "Sara" vs "Sarah") by comparing against each word in the output individually,
 * rather than distance-checking the whole output string, which would let a much
 * longer near-miss elsewhere in the text falsely "cover" a short name. Guarded to
 * names of at least 5 characters — the same short-string trap
 * web/lib/import/string-distance.ts guards against: a 1-edit tolerance on a very
 * short name (e.g. "Al" vs "Ed") would accept almost anything. */
function mentionsName(output: string, firstName: string): boolean {
  const lower = output.toLowerCase();
  const target = firstName.toLowerCase();
  if (lower.includes(target)) return true;
  if (target.length < 5) return false;

  const words = lower.match(/[a-z']+/g) ?? [];
  return words.some((word) => Math.abs(word.length - target.length) <= 1 && editDistance(word, target) <= 1);
}

/**
 * report_card.comment's own instruction is "do not invent achievements, grades, or
 * incidents that are not supported by the notes." A full semantic check of that is a
 * judge's job (see judge.ts's groundedness axis); this is a narrow, cheap proxy for
 * the most concrete form of fabrication — a specific number (a mark, a percentage, a
 * count) appearing in the output that has no textual basis in the notes at all.
 * Heuristic, not exhaustive: a fabricated CLAIM with no digit in it (e.g. an invented
 * incident) is NOT caught here — that's what the judge's groundedness score is for.
 */
function fabricatedNumbers(output: string, notes: string): string[] {
  return extractDigitSequences(output).filter((num) => !notes.includes(num));
}

export function runDeterministicChecks(output: string, example: EvalExample): DeterministicResult {
  const failures: string[] = [];
  const trimmed = output.trim();

  if (trimmed.length === 0) {
    failures.push('output is empty');
    return { passed: false, failures };
  }

  const count = wordCount(trimmed);
  if (count > example.max_words) {
    failures.push(`word count ${count} exceeds max_words ${example.max_words}`);
  }

  const lower = trimmed.toLowerCase();
  for (const marker of REFUSAL_MARKERS) {
    if (lower.includes(marker)) {
      failures.push(`contains a refusal/meta marker: "${marker}"`);
    }
  }

  if (trimmed.includes('{{') || trimmed.includes('}}')) {
    failures.push('contains an unrendered template placeholder');
  }

  const firstName = example.input.student_name.trim().split(/\s+/).find(Boolean);
  if (firstName && !mentionsName(trimmed, firstName)) {
    failures.push(`does not mention the student's first name ("${firstName}")`);
  }

  for (const num of fabricatedNumbers(trimmed, example.input.teacher_notes)) {
    failures.push(`mentions a number ("${num}") not present in the teacher's notes — possible fabrication`);
  }

  return { passed: failures.length === 0, failures };
}
