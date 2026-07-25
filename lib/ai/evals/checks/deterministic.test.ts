import { describe, expect, it } from 'vitest';
import { runDeterministicChecks } from './deterministic.js';
import type { EvalExample } from '../types.js';

function makeExample(overrides: Partial<EvalExample> = {}): EvalExample {
  return {
    id: 'ex-1',
    school: 'Ashcombe Grange School',
    input: {
      student_name: 'Kimberly Burton',
      subject: 'Homeroom',
      teacher_notes: 'Resolved a disagreement with a classmate.',
    },
    must_mention: ['resolved a disagreement'],
    max_words: 80,
    ...overrides,
  };
}

describe('runDeterministicChecks — name-mention check (the Kimberly/Kimberley fuzzy-fallback fix)', () => {
  it('still passes on an exact first-name match (unchanged fast path)', () => {
    const result = runDeterministicChecks('Kimberly has made real progress this term.', makeExample());
    expect(result.passed).toBe(true);
  });

  it('tolerates a single-character spelling variant caught live (Kimberly vs Kimberley)', () => {
    const result = runDeterministicChecks('Kimberley has made real progress this term.', makeExample());
    expect(result.passed).toBe(true);
  });

  it('still fails when the name is genuinely absent, not just spelled differently', () => {
    const result = runDeterministicChecks('The student has made real progress this term.', makeExample());
    expect(result.passed).toBe(false);
    expect(result.failures[0]).toContain('does not mention');
  });

  it('does NOT fuzzy-tolerate a short name — the same short-string trap string-distance.ts guards against', () => {
    // "Ed" vs "Al" is within edit distance 2, but a 1-edit tolerance on a 2-character
    // name would accept almost any short word — the length guard (>=5) keeps this
    // exact-match-only for short names.
    const example = makeExample({ input: { student_name: 'Ed Smith', subject: 'Homeroom', teacher_notes: 'Good effort.' } });
    const result = runDeterministicChecks('Al has made real progress this term.', example);
    expect(result.passed).toBe(false);
  });

  it('does not accept a name that is genuinely different, just similar length', () => {
    const example = makeExample({
      input: { student_name: 'Barbara Jones', subject: 'Homeroom', teacher_notes: 'Good effort.' },
    });
    const result = runDeterministicChecks('Deborah has made real progress this term.', example);
    expect(result.passed).toBe(false);
  });
});
