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

**Run 4 (prompt v4, few-shot), 2026-07-25:** 11/21 passed (52%) — the largest single
jump of any round (+19 points over v3). v4 replaced the prose specificity instruction
with 3 hand-authored few-shot examples (NOT drawn from `../examples/` — that would leak
the eval set into the prompt itself), across three different note "shapes" (single-trait,
strength/gap-contrast, temporal-arc), each grounded + specific + warm at a length
proportional to its notes. Groundedness is now PERFECT (21/21 at 5, the best of any
round). Specificity meaningfully improved (9/21 → 12/21 ≥4). The v3 warmth regression
did NOT improve and did NOT worsen — still exactly 5 examples with warmth <4, now the
co-blocker alongside residual specificity misses.

52% is real, substantial progress — but still below the 60% floor the Architect set as
"stop iterating the prompt and reconsider the threshold/rubric instead." Per that
instruction, this was NOT followed by a v5.

**Rubric fix (same v4 prompt, untouched), 2026-07-25:** 20/21 passed (95.2%) — **PASS**
against the 0.8 threshold. Two changes to `judge.ts`, no prompt change:
1. `specificity`'s criterion now explicitly grades RELATIVE TO how much concrete
   material the teacher's notes actually contain, instead of an absolute complexity
   bar — a comment fully and precisely reflecting a thin, two-fact note should score
   as well as one drawing on a richer note. This alone raised specificity scores
   across nearly every example (not just the pass/fail math), confirming a real chunk
   of prior "specificity" failures were rubric artifacts, not actual quality problems.
2. `judgePassed` now splits the criterion: `groundedness` stays a strict individual
   gate (>=4, no exceptions — fabrication is the one failure mode that matters most).
   The other three axes (`warmth`/`specificity`/`tone`) pass together: their AVERAGE
   must be >=4, with a FLOOR of >=3 on each — one soft dip no longer fails an
   otherwise-strong comment, but nothing can crater on a single axis unnoticed.

The one remaining failure (`ashcombe-004`) is a genuine, correctly-computed near-miss:
groundedness=5 clears the gate, but warmth=3/specificity=4/tone=4 average to 3.67
(<4) even though the floor (3) holds — the judge's own rationale calls it "only mild
warmth and a bit of repetition," a real (if minor) quality note, not a rubric bug.

This is the first honest baseline: same v4 prompt, corrected measurement.

**Stability check (2 more real runs, zero changes), 2026-07-25:** run against the
identical v4 prompt + fixed rubric to confirm the 95.2% wasn't a lucky roll of judge
variance, before locking any threshold number against it.

| Run | Passed | Rate | Failure(s) |
|---|---|---|---|
| 1 (the baseline above) | 20/21 | 95.2% | `ashcombe-004` |
| 2 | 21/21 | 100% | none |
| 3 | 20/21 | 95.2% | `ashcombe-004` |

Tightly clustered (95.2–100%), never dropping below 95%, and both sub-100% runs fail
the SAME example — not the judge bouncing across different examples run to run, which
is what would actually signal a judge-consistency problem. Stable, not noise.

**Threshold locked at 0.85 (2026-07-25),** replacing the 0.8 placeholder — see
`../run.ts`'s `DEFAULT_THRESHOLD`. All three stability-check runs clear it
comfortably (95.2%, 100%, 95.2%, all ≥85%).
