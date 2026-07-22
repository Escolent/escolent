// Escolent evals harness — shared types. One example = one report_card.comment case:
// a real (or, for one deliberately-flagged case, synthetic) input plus the facts a
// good comment should reflect, per supabase/seed/export_eval_examples.py.
export interface EvalExample {
  id: string;
  school: string;
  input: {
    student_name: string;
    subject: string;
    teacher_notes: string;
  };
  /** Facts the judge checks are reflected in the comment's own words — not exact-match text. */
  must_mention: string[];
  max_words: number;
  /** True only for the hand-built classes.subject-IS-NULL stand-in — see export script. */
  synthetic?: boolean;
  note?: string;
}
