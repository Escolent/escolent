# Eval run results

`npm run eval` (inside `lib/ai/`) writes its output here, to `latest.json`, overwriting
the previous run — see `../cli.ts`. Shape is `EvalRunResult` from `../run.ts`. `latest.json`
in git always reflects the MOST RECENT run only — this file is the running history/analysis.

**Run 1 (prompt v1), 2026-07-25:** 2/21 passed (9.5%), well below the 0.8 placeholder
threshold in `../run.ts`. All 21 clear Tier 1 (deterministic) checks; the Sonnet judge
failed most on two axes — `specificity` (3/5 on nearly every example) and `groundedness`
(the model adding unrequested advice/embellishment the teacher's notes never gave).

**Run 2 (prompt v2), 2026-07-25:** 4/21 passed (19%). v2 explicitly forbade inventing
advice/explanations and required anchoring to a concrete detail. Real improvement, but a
harness bug was ALSO discovered here: `judge.ts` never showed the judge `subject`/
`student_name`, so it wrongly penalized legitimate context (e.g. "homeroom," the real
`subject` value) as an invented detail — inflating the apparent failure count.

**Harness fixes (no prompt change), re-run of v2:** 7/21 passed (33%), up from 4/21 with
zero prompt changes — confirming the judge-context bug was real. Also fixed: the
deterministic name-presence check's exact-substring fragility (a spelling variant like
"Kimberley" for "Kimberly" failed it outright) — now tolerates a single-character edit
via `mentionsName()`, guarded to names ≥5 characters. With the harness corrected,
groundedness was essentially solved (20/21 ≥4); specificity was the real remaining
blocker (12/21 stuck at exactly 3/5) — NOT causal/motivational framing, which is what
had originally been planned as the next prompt fix. Retargeted accordingly.

**Run 3 (prompt v3), 2026-07-25:** 7/21 passed (33%) — same aggregate as the
harness-fixed v2 re-run, but a DIFFERENT set of examples pass/fail. v3 explicitly forbade
generic evaluative filler phrases and permitted a shorter comment over padding.
Specificity did not move in aggregate (still 9/21 ≥4) — removing the generic filler
phrases traded genericness for a NEW warmth regression in several examples (the judge
started calling outputs "formulaic," "functional rather than personally warm"), netting
to the same pass rate. Kept live (prompt v3 is the active row in `prompts`) since it's
not worse and does fix two genuine cases — but this shows single-instruction wordsmithing
has likely hit a ceiling here; a structurally different approach (e.g. few-shot examples
in the template) is the more promising next lever, not another instruction sentence.

The 0.8 placeholder threshold has NOT been changed at any point — that remains a
deliberate Architect call, not made here.
