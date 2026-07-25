# Eval run results

`npm run eval` (inside `lib/ai/`) writes its output here, to `latest.json`, overwriting
the previous run — see `../cli.ts`. Shape is `EvalRunResult` from `../run.ts`.

**First real run: 2026-07-25, against the live Anthropic API.** 2/21 passed (9.5%) —
well below the 0.8 placeholder threshold in `../run.ts`. All 21 examples clear Tier 1
(deterministic) checks; the Sonnet judge is where most fail, concentrated on two axes:
`specificity` scores 3/5 on nearly every example (needs ≥4 — the judge consistently
calls the output "somewhat generic"), and `groundedness` is frequently docked for the
model adding plausible but non-requested embellishment/advice not present in the
teacher's notes. This is a real prompt-quality signal, not a threshold-calibration
nitpick — `PROMPT_UNDER_TEST` (`../prompt-under-test.ts`) likely needs tightening
(explicitly forbid adding unrequested advice/recommendations; push for concrete,
particular detail) before the threshold means anything. The 0.8 placeholder has
NOT been changed — that's a deliberate Architect call, not made here.
