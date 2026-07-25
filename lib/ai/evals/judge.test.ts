import { describe, expect, it } from 'vitest';
import { buildJudgePrompt } from './judge.js';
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
});
