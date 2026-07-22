# Eval run results

`npm run eval` (inside `lib/ai/`) writes its output here, to `latest.json`, overwriting
the previous run — see `../cli.ts`. That file is intentionally **not committed yet**:
doing so before a real run against the live Anthropic API (still blocked on credit, see
`PROGRAM.md`'s Phase 1 status) would commit fabricated results and misrepresent the
harness as having actually been exercised for real. The shape it will have, once a real
run exists, is `EvalRunResult` from `../run.ts`.

Once credit lands and the first real `npm run eval` completes, commit `latest.json` for
real and use it to calibrate `RunEvalsOptions.threshold` (currently a placeholder 0.8 —
see `../run.ts`).
