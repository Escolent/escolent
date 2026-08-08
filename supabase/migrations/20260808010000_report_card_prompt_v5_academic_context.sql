-- report_card.comment — prompt version 5: real academic context (closes ADR-009's
-- original gap; see DECISIONS.md's new ADR-012 for the full decision).
--
-- Every prior version (1-4) used ONLY the teacher's free-text notes as input. That
-- was always the acknowledged, named gap: a comment could describe a student's
-- understanding or effort with nothing behind it but one teacher's memory, even
-- though the gradebook (submissions.score/grade_label) and the attendance register
-- (attendance_marks) already hold real, verified facts about the same student for
-- the same term. This version adds ONE new rendered template variable,
-- {{academic_context}} — built by web/lib/report/grounding.ts from real graded
-- submissions and real attendance marks, read at generation time by
-- app/(app)/students/[studentId]/report/actions.ts's generateReport (the ONLY
-- call site for this task) — alongside the existing {{student_name}}/{{subject}}/
-- {{teacher_notes}} variables render.ts already requires.
--
-- This is NOT a new AI call. It enriches the SAME ai.run('report_card.comment', ...)
-- call that already existed — one more rendered string in the same request, same
-- gateway chokepoint, same ai_generations log row. The token/cost delta this adds is
-- small (two short sentences of context, well under the size of the few-shot block
-- v4 already introduced) — the actual measured delta belongs in DECISIONS.md's
-- ADR-012 once real generations have run against this version, not estimated here.
--
-- The instruction is deliberately narrow: academic_context is framed as
-- SUPPORTING evidence the model may draw on to ground what the notes already say,
-- explicitly forbidden from becoming the comment's own voice or a data recitation.
-- R5-08 still names the teacher's notes as the PRIMARY input — this version doesn't
-- change that priority, it gives the model something true to check itself against
-- when the notes touch on effort/understanding/consistency, the exact claims a
-- teacher's memory alone is weakest on.
--
-- v4's three few-shot examples are kept verbatim (proven, per
-- lib/ai/evals/results/README.md) — this version only adds the context paragraph
-- and the new placeholder, not a prompt rewrite.
--
-- Same versioning discipline as v2/v3/v4: a new row, not an edit to any
-- already-applied migration.
--
-- ⚠ DELIBERATELY NOT ACTIVATED HERE, unlike v2/v3/v4's own migrations (which each
-- both inserted their new version AND deactivated the prior one in the same
-- statement). Every one of those promotions happened only after a real run of
-- lib/ai/evals/cli.ts against a live Claude API key cleared the 0.85 threshold
-- (R5-15) — see lib/ai/evals/results/README.md for that history. No such run has
-- happened for this version; is_active stays FALSE and v4 stays live/is_active=TRUE
-- until it does. lib/ai/evals/prompt-under-test.ts and
-- lib/ai/evals/examples/report_card.comment.json have both been updated so that run
-- is possible — running it, confirming the pass rate, and writing a follow-up
-- migration to flip is_active (this row true, v4's false) is the remaining step
-- before this version is trusted, not an afterthought.
insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values (
    'report_card.comment',
    5,
    E'You are writing a report card comment for {{student_name}}, subject: {{subject}}. '
    'Use the teacher''s notes below as your PRIMARY source of fact. Do not state, imply, '
    'or recommend anything that is not directly present in the notes — no invented '
    'achievements, grades, or incidents; no suggestions, advice, or next steps the '
    'notes do not already give; no explanations, causes, or generic filler praise the '
    'notes do not support. Stay concrete throughout: every sentence must tie to '
    'something the notes actually say. If the notes are brief, the comment should be '
    'brief too — do not stretch thin material to fill space. Keep it warm and '
    'factual, under 80 words, written for a parent audience.'
    '\n\nYou are also given verified academic context below (this term''s graded work '
    'and attendance) — real school records, not the teacher''s own words. Use it ONLY '
    'to ground or lightly support a claim the notes already make (e.g. the notes say '
    '"struggling to keep up" and the context shows attendance gaps, or the notes say '
    '"strong in maths" and the context shows a high maths score) — never as a source '
    'of new claims the notes do not make, and never let the comment become a list or '
    'recitation of scores/attendance numbers. If the context does not support '
    'anything the notes already say, ignore it entirely and write from the notes '
    'alone, exactly as prior versions of this prompt did.'
    '\n\nHere are examples of the target quality — grounded, specific, and warm, for '
    'OTHER students (not this one), showing different note styles:'
    '\n\nNotes: "Always double-checks her working before handing in maths tests — '
    'catches her own mistakes more than any other student in the class."'
    '\nComment: "Priya has a habit that sets her apart in maths: she checks her own '
    'working before handing a test in, and catches mistakes other students miss '
    'entirely. That kind of care is a real strength."'
    '\n\nNotes: "Loves science experiments and asks great follow-up questions, but '
    'rushes through the written lab reports afterward."'
    '\nComment: "Thomas lights up during science experiments and always has a '
    'thoughtful follow-up question ready. The lab reports that follow tend to be '
    'rushed by comparison."'
    '\n\nNotes: "Didn''t get along with her desk partner back in September; by '
    'November the two of them were working well together on the group project."'
    '\nComment: "In September, things were tense between Amara and her desk partner. '
    'By November, the two of them were working well together on the group project — '
    'a real turnaround."'
    '\n\nNow write the comment for {{student_name}}, following the same pattern: '
    'grounded, specific, warm, and proportional in length to how much the notes '
    'actually say.'
    '\n\nTeacher notes:\n{{teacher_notes}}'
    '\n\nVerified academic context (supporting evidence only, see instructions above):\n{{academic_context}}',
    'claude-haiku',
    jsonb_build_object('max_words', 80, 'audience', 'parent'),
    null,
    false
)
on conflict (key, version) where school_id is null do nothing;

-- v4 is NOT deactivated here (contrast v2/v3/v4's own migrations) — see the header
-- comment above. It stays the live prompt until this version clears a real eval run.
