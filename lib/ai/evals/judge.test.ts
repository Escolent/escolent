import { describe, expect, it } from 'vitest';
import { buildJudgePrompt, judgePassed } from './judge.js';
import type { JudgeScore } from './judge.js';
import type { EvalExample } from './types.js';

const EXAMPLE: EvalExample = {
  id: 'ex-1',
  school: 'Meridian International Academy',
  input: {
    student_name: 'Kevin Pham',
    subject: 'Homeroom',
    teacher_notes: 'Consistently the first to finish set work and often asks for something more challenging to do.',
  },
  must_mention: ['finishes work quickly', 'asks for extra challenge'],
  max_words: 80,
};

describe('buildJudgePrompt — subject/student_name context (fixes the "homeroom" false-positive)', () => {
  it('passes the student name and subject to the judge, not just the notes', () => {
    const { user } = buildJudgePrompt(EXAMPLE, 'Kevin consistently finishes homeroom work quickly.');
    expect(user).toContain('Kevin Pham');
    expect(user).toContain('Homeroom');
  });

  it("tells the judge the name/subject are given facts, not the writer's invention", () => {
    const { system } = buildJudgePrompt(EXAMPLE, 'Kevin consistently finishes homeroom work quickly.');
    expect(system.toLowerCase()).toContain('real, given facts');
    expect(system.toLowerCase()).toContain('do not score groundedness down');
  });

  it('tells the judge to grade specificity relative to how much material the notes contain', () => {
    const { user } = buildJudgePrompt(EXAMPLE, 'Kevin consistently finishes homeroom work quickly.');
    expect(user.toLowerCase()).toContain('relative to');
    expect(user.toLowerCase()).toContain('do not penalize');
  });
});

function score(overrides: Partial<JudgeScore> = {}): JudgeScore {
  return { groundedness: 5, warmth: 5, specificity: 5, tone: 5, rationale: 'n/a', ...overrides };
}

describe('judgePassed — split criterion (2026-07-25 rubric revision)', () => {
  it('fails on groundedness < 4 regardless of how strong the other three axes are — the strict gate', () => {
    expect(judgePassed(score({ groundedness: 3 }))).toBe(false);
  });

  it('passes groundedness == 4 exactly (the gate is >=4, not >4)', () => {
    expect(judgePassed(score({ groundedness: 4 }))).toBe(true);
  });

  it('passes a single soft dip on one of the other three axes if the average still clears 4 and the floor holds', () => {
    // warmth=3, specificity=5, tone=5 -> average 13/3 = 4.33 (>=4), floor 3 (>=3) -- passes.
    // This is exactly the "one soft dip on an otherwise-strong comment" case the old
    // "every axis >=4" bar used to fail unnecessarily.
    expect(judgePassed(score({ warmth: 3, specificity: 5, tone: 5 }))).toBe(true);
  });

  it('fails when the average of the other three is below 4, even with no single axis below the floor', () => {
    // warmth=3, specificity=3, tone=3 -> average 3 (<4) -- fails, nothing craters but nothing is strong either.
    expect(judgePassed(score({ warmth: 3, specificity: 3, tone: 3 }))).toBe(false);
  });

  it('fails when one axis craters below the floor, even if the average still clears 4', () => {
    // warmth=2, specificity=5, tone=5 -> average 4.0 (>=4) but floor 2 (<3) -- fails.
    // This is the "nothing can crater unnoticed" protection.
    expect(judgePassed(score({ warmth: 2, specificity: 5, tone: 5 }))).toBe(false);
  });

  it('passes a perfect score', () => {
    expect(judgePassed(score())).toBe(true);
  });
});
