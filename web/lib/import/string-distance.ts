// Escolent migration agent — Tier 3 of column-header matching: fuzzy
// (edit-distance) matching for headers that are typos or near-variants of a
// canonical field name or alias token, not caught by exact (Tier 1) or
// alias (Tier 2) matching. Hand-rolled, no new dependency — consistent with
// this repo's "prefer boring technology" rule, the same call `render.ts`
// made to avoid pulling in Handlebars/Mustache.

/**
 * Damerau-Levenshtein distance (optimal-string-alignment variant): the
 * classic insertion/deletion/substitution DP, PLUS a fourth move — swapping
 * two ADJACENT characters counts as a single edit, not two. This is
 * deliberate, not an embellishment: adjacent-letter transposition ("frist"
 * for "first", "recieve" for "receive") is one of the single most common
 * real human/OCR typo patterns, and plain Levenshtein scores it as 2 edits
 * (a delete + an insert) — enough to push a very recognizable typo below
 * `fuzzyMatch`'s similarity floor and silently produce ZERO proposal,
 * indistinguishable from a genuinely unmappable column. Caught live: a real
 * CSV upload with the header "Frist Name" got no pre-select AND no
 * rationale hint at all under plain Levenshtein (similarity 0.80, just
 * under the 0.82 default floor) before this fix.
 *
 * "Optimal string alignment" (not full/unrestricted Damerau-Levenshtein)
 * means a substring is never transposed more than once — sufficient here;
 * header text is never long or degenerate enough for that distinction to
 * matter, and OSA is the simpler, more commonly implemented variant.
 */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  // Three rows (not two) are needed: the transposition check looks back to
  // row i-2 as well as row i-1.
  let prevPrevRow = new Array<number>(n + 1).fill(0);
  let prevRow = Array.from({ length: n + 1 }, (_, j) => j);
  let currRow = new Array<number>(n + 1);

  for (let i = 1; i <= m; i++) {
    currRow[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        prevRow[j] + 1, // deletion
        currRow[j - 1] + 1, // insertion
        prevRow[j - 1] + cost, // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, prevPrevRow[j - 2] + 1); // adjacent transposition
      }
      currRow[j] = best;
    }
    [prevPrevRow, prevRow, currRow] = [prevRow, currRow, prevPrevRow];
  }

  return prevRow[n];
}

/** 1 - distance / max(len), in [0, 1]. Two empty strings are defined as
 * identical (1); one empty and one non-empty is defined as totally
 * dissimilar (0), matching what `maxLen === 0` would otherwise divide by. */
export function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - editDistance(a, b) / maxLen;
}

export interface FuzzyOptions {
  /** BOTH the header and the candidate must clear this length, or the pair
   * is skipped entirely — this is the guard against the "id" vs "dob" trap:
   * naive edit distance on very short strings looks deceptively close
   * (distance 2 on 3-character strings is a 33%+ edit, but similarity()
   * alone doesn't know 3 characters is too little signal to trust). */
  minLength?: number;
  /** Relative-similarity floor, not an absolute edit-distance cap — a cap
   * would need re-tuning per candidate length; a relative floor doesn't. */
  threshold?: number;
}

const DEFAULT_MIN_LENGTH = 4;
const DEFAULT_THRESHOLD = 0.82;

/**
 * Best fuzzy match for `normalizedHeader` among `candidates` (canonical
 * field names and/or flattened alias tokens — both already normalized),
 * above the similarity floor. Returns null when nothing qualifies —
 * never guesses past the floor, and never considers a candidate shorter
 * than `minLength` characters, or the header itself if it's shorter.
 */
export function fuzzyMatch(
  normalizedHeader: string,
  candidates: readonly string[],
  options: FuzzyOptions = {},
): { candidate: string; score: number } | null {
  const minLength = options.minLength ?? DEFAULT_MIN_LENGTH;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;

  if (normalizedHeader.length < minLength) return null;

  let best: { candidate: string; score: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.length < minLength) continue;
    const score = similarity(normalizedHeader, candidate);
    if (score >= threshold && (best === null || score > best.score)) {
      best = { candidate, score };
    }
  }
  return best;
}
