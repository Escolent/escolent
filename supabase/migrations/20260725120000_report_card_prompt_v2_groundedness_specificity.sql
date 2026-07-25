-- report_card.comment — prompt version 2, closing the two real failure modes the
-- first real eval run (2026-07-25, lib/ai/evals/results/latest.json) found: 2/21
-- passed (9.5%) against the 0.8 placeholder threshold, with failures concentrated on
-- two judge axes, not scattered randomly:
--
--   - groundedness: the model reliably added unrequested advice/recommendations
--     ("practice reading at home", "break tasks into smaller chunks") and generic
--     causal/explanatory filler ("this reflects her commitment to...") that the
--     teacher's actual notes never said. v1's instruction ("do not invent
--     achievements, grades, or incidents") only forbade three specific categories —
--     it never told the model to avoid inventing ADVICE or EXPLANATIONS, which is
--     exactly the gap the model walked through.
--   - specificity: outputs were warm and on-tone but frequently generic enough that
--     the judge scored 3/5 (below the ≥4 bar) — nothing in v1 required the comment to
--     actually anchor to a concrete, particular detail from the notes.
--
-- This migration does NOT edit the existing version-1 row
-- (20260718120700_seed_prompts.sql) — that migration has already been applied to
-- escolent-dev, and this repo's own supabase-migration-pattern skill is explicit:
-- never edit an already-applied migration, supersede it with a new one instead.
-- Versioning (the `prompts` table's whole reason to have a `version` column) means
-- exactly this: add a new row, don't overwrite the old one. resolvePrompt
-- (lib/ai/store.ts) already picks the highest-`version` active row for a
-- key/school_id automatically — no application code changes needed for this to take
-- effect. Version 1 is explicitly deactivated below so there's no ambiguity for
-- anyone reading the table directly, even though resolvePrompt's own ordering would
-- have picked version 2 regardless.
insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values (
    'report_card.comment',
    2,
    E'You are writing a report card comment for {{student_name}}, subject: {{subject}}. '
    'Use ONLY the teacher''s notes below as your source of fact. Do not state, imply, '
    'or recommend anything that is not directly present in the notes — no invented '
    'achievements, grades, or incidents; no suggestions, advice, or next steps the '
    'notes do not already give; no explanations, causes, or generic filler praise the '
    'notes do not support. The comment must reference at least one concrete, specific '
    'detail drawn directly from the notes — never a generic phrase that could '
    'describe any student. Keep it warm and factual, under 80 words, written for a '
    'parent audience.'
    '\n\nTeacher notes:\n{{teacher_notes}}',
    'claude-haiku',
    jsonb_build_object('max_words', 80, 'audience', 'parent'),
    null,
    true
)
on conflict (key, version) where school_id is null do nothing;

update public.prompts
set is_active = false
where key = 'report_card.comment' and version = 1 and school_id is null;
