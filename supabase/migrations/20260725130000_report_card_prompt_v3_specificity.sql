-- report_card.comment — prompt version 3, retargeting at the ACTUAL dominant failure
-- mode the harness-corrected re-run (2026-07-25, lib/ai/evals/results/latest.json)
-- found: with the judge-context bug fixed, groundedness is essentially solved (20/21
-- examples scored >=4) — the causal/motivational-framing constraint originally
-- planned as this migration's fix is no longer what the evidence supports doing.
-- Specificity is the real remaining blocker: 12 of 21 failures sit at exactly 3/5,
-- with the judge repeatedly describing the same pattern almost verbatim — "faithfully
-- covers the facts... but stays fairly general," "without concrete examples,"
-- "somewhat generic." v2's "must reference at least one concrete detail" instruction
-- is satisfied too thinly: the model states the one given fact, then pads the rest of
-- the ~80-word budget with generic evaluative filler ("a pleasure to have in class,"
-- "positive difference in our classroom") to fill length, because the teacher's notes
-- themselves are usually short (one or two facts) and the target length is not.
--
-- v3 targets that specific mechanism: stay concrete throughout (not just once), name
-- the exact generic-filler pattern actually observed as something to avoid, and
-- explicitly permit a SHORTER comment rather than stretching thin material to reach
-- the word count.
--
-- Same versioning discipline as 20260725120000: a new row, not an edit to any
-- already-applied migration. v2 (version 2) is deactivated below.
insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values (
    'report_card.comment',
    3,
    E'You are writing a report card comment for {{student_name}}, subject: {{subject}}. '
    'Use ONLY the teacher''s notes below as your source of fact. Do not state, imply, '
    'or recommend anything that is not directly present in the notes — no invented '
    'achievements, grades, or incidents; no suggestions, advice, or next steps the '
    'notes do not already give; no explanations, causes, or generic filler praise the '
    'notes do not support. Stay concrete throughout: every sentence must tie to '
    'something the notes actually say — do not pad with generic evaluative phrases '
    '(e.g. "a pleasure to have in class," "shows real strength," "positive difference '
    'in our classroom") that are not anchored to a specific detail. If the notes are '
    'brief, the comment should be brief too — do not stretch thin material to fill '
    'space. Keep it warm and factual, under 80 words, written for a parent audience.'
    '\n\nTeacher notes:\n{{teacher_notes}}',
    'claude-haiku',
    jsonb_build_object('max_words', 80, 'audience', 'parent'),
    null,
    true
)
on conflict (key, version) where school_id is null do nothing;

update public.prompts
set is_active = false
where key = 'report_card.comment' and version = 2 and school_id is null;
