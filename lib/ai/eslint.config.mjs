// Escolent AI gateway — ESLint containment rule (CLAUDE.md non-negotiable #3 / ADR-002,
// plan Part C5/D10). This is what turns "no file outside the gateway imports an AI SDK"
// into a CI failure instead of a code-review hope.
//
// Flat config, same *format* as landing/eslint.config.mjs but different presets —
// this isn't a Next app, so it uses typescript-eslint directly rather than
// eslint-config-next.
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/*.test.ts', 'node_modules/**'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@anthropic-ai/sdk',
              message:
                'Only provider-anthropic.ts may import the Anthropic SDK (ADR-002 / CLAUDE.md non-negotiable #3).',
            },
          ],
        },
      ],
      // NOTE (step 3, do not add yet — db.ts does not exist in this repo): add a
      // second `no-restricted-imports` entry banning './db.js' everywhere except
      // db.ts/batch.ts, plus a rule banning gateway.ts specifically from importing
      // db.ts at all (see plan Part D10).
    },
  },
  {
    // The ONE file allowed to import the Anthropic SDK.
    files: ['provider-anthropic.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
);
