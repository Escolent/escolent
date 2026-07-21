// Escolent AI gateway — ESLint containment rule (CLAUDE.md non-negotiable #3 / ADR-002,
// plan Part C5/D10). This is what turns "no file outside the gateway imports an AI SDK"
// — and, as of step 3, "no file outside index.ts touches the service_role factory" —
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
            {
              name: './db.js',
              message:
                'Only index.ts may import the service_role factory (plan C2/C5/D10). ' +
                'batch.ts receives an already-constructed client as a parameter instead — ' +
                'it never imports db.ts. gateway.ts (the synchronous path) must NEVER touch ' +
                'service_role at all: its entire credential model (plan C2) depends on ' +
                'always using the caller\'s own authenticated client.',
            },
          ],
        },
      ],
    },
  },
  {
    // The ONE file allowed to import the Anthropic SDK.
    files: ['provider-anthropic.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // The ONE file allowed to import the service_role factory.
    files: ['index.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@anthropic-ai/sdk',
              message: 'Only provider-anthropic.ts may import the Anthropic SDK (ADR-002 / CLAUDE.md non-negotiable #3).',
            },
          ],
        },
      ],
    },
  },
);
