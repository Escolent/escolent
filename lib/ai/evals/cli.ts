#!/usr/bin/env node
// Escolent evals — CLI entrypoint. Uses the REAL Anthropic provider (real API spend,
// once credit exists) for both the generation call and the judge call — the only
// thing that differs between them is the `model` each is invoked with (see run.ts's
// header comment). For provably-correct-with-zero-spend testing of the harness
// itself, see run.test.ts, which exercises this exact same runEvals() against a fake
// Provider. Run via `npm run eval` inside lib/ai/.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAnthropicProvider } from '../provider-anthropic.js';
import { runEvals } from './run.js';
import type { EvalExample } from './types.js';

async function main(): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const examplesPath = path.join(here, 'examples', 'report_card.comment.json');
  const resultsPath = path.join(here, 'results', 'latest.json');

  const examples = JSON.parse(await readFile(examplesPath, 'utf8')) as EvalExample[];

  const provider = createAnthropicProvider();
  const result = await runEvals(examples, { generate: provider, judge: provider });

  await writeFile(resultsPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

  console.log(
    `${result.passed}/${result.total} passed (${(result.passRate * 100).toFixed(0)}%) — ` +
      `threshold ${(result.threshold * 100).toFixed(0)}% — ${result.overallPass ? 'PASS' : 'FAIL'}`,
  );
  for (const ex of result.examples) {
    if (!ex.passed) {
      const reason = ex.error ?? ex.deterministic.failures.join('; ') ?? ex.judge?.score?.rationale ?? 'unknown';
      console.log(`  FAIL ${ex.id}: ${reason}`);
    }
  }

  process.exitCode = result.overallPass ? 0 : 1;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
