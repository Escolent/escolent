-- Escolent seed prompts — the first two global (school_id IS NULL) prompts.
--
-- These are placeholders: real house-style and rubric-aware versions come
-- later, per-school, as school_id-scoped overrides (see the `prompts` table
-- and its RLS policy in 20260718120300_rls_policies.sql — a school admin can
-- write their own override, but only service_role / migrations like this one
-- can write a global, school_id IS NULL prompt).
--
-- ON CONFLICT targets the partial unique index prompts_key_version_global_uidx
-- (key, version) WHERE school_id IS NULL, so this migration is safe to run
-- more than once.

insert into public.prompts (key, version, template, model_default, params, school_id, is_active)
values
    (
        'report_card.comment',
        1,
        E'You are writing a report card comment for {{student_name}}, subject: {{subject}}. '
        'Base it only on the teacher''s notes below — do not invent achievements, grades, or '
        'incidents that are not supported by the notes. Keep it warm, specific, and factual, '
        'under 80 words, written for a parent audience.'
        '\n\nTeacher notes:\n{{teacher_notes}}',
        'claude-haiku',
        jsonb_build_object('max_words', 80, 'audience', 'parent'),
        null,
        true
    ),
    (
        'parent_message.draft',
        1,
        'Draft a short, professional message to the guardians of {{student_name}} about the '
        'following: {{topic}}. Keep it under 120 words, use a warm but concise tone, and end '
        'with an invitation to reply with questions. This is a DRAFT for a staff member to '
        'review and edit before it is approved — do not claim any action has already been '
        'taken on the school''s behalf.',
        'claude-haiku',
        jsonb_build_object('max_words', 120, 'audience', 'guardian'),
        null,
        true
    )
on conflict (key, version) where school_id is null do nothing;
