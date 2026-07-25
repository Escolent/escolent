-- report_card.comment — prompt version 4: few-shot examples, not another instruction
-- sentence. v3's re-run (2026-07-25, lib/ai/evals/results/README.md) showed
-- single-instruction wordsmithing had hit a ceiling: forbidding generic filler didn't
-- move specificity (still 9/21 >=4) and introduced a new warmth regression instead
-- (the judge started calling outputs "formulaic," "functional rather than personally
-- warm"). The hypothesis this migration tests: SHOWING the model 2-3 worked examples
-- of grounded+specific+warm output teaches the actual pattern (how to be warm using
-- only the concrete specifics already given, not through generic uplifting filler)
-- better than describing it in prose.
--
-- The three examples below are hand-authored, NOT drawn from
-- lib/ai/evals/examples/report_card.comment.json — using eval examples as few-shot
-- material would leak the test set into the prompt itself and invalidate the eval as
-- an out-of-sample check. They deliberately vary in note "shape" so the model learns
-- the pattern, not a template to copy: a single-trait note (Priya, academic
-- diligence), a strength/gap-contrast note (Thomas, passion vs. follow-through), and
-- a temporal-arc note (Amara, a social relationship changing over the term). Every
-- example comment states nothing beyond its own notes, cites at least one concrete
-- detail from them, and stays exactly as long as the notes warrant — modeling v3's
-- "brief notes, brief comment" rule instead of just stating it.
--
-- Same versioning discipline as v2/v3: a new row, not an edit to any already-applied
-- migration. v3 (version 3) is deactivated below.
insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values (
    'report_card.comment',
    4,
    E'You are writing a report card comment for {{student_name}}, subject: {{subject}}. '
    'Use ONLY the teacher''s notes below as your source of fact. Do not state, imply, '
    'or recommend anything that is not directly present in the notes — no invented '
    'achievements, grades, or incidents; no suggestions, advice, or next steps the '
    'notes do not already give; no explanations, causes, or generic filler praise the '
    'notes do not support. Stay concrete throughout: every sentence must tie to '
    'something the notes actually say. If the notes are brief, the comment should be '
    'brief too — do not stretch thin material to fill space. Keep it warm and '
    'factual, under 80 words, written for a parent audience.'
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
    '\n\nTeacher notes:\n{{teacher_notes}}',
    'claude-haiku',
    jsonb_build_object('max_words', 80, 'audience', 'parent'),
    null,
    true
)
on conflict (key, version) where school_id is null do nothing;

update public.prompts
set is_active = false
where key = 'report_card.comment' and version = 3 and school_id is null;
