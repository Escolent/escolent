import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // Containment rule mirroring lib/ai/eslint.config.mjs's own "no SDK
    // import outside provider-anthropic.ts" / "no db.js import outside
    // index.ts" pattern (CLAUDE.md non-negotiable #1/#3). web/ is a
    // request-serving Next.js app with no long-running batch-job runtime, so
    // it must never reach the AI gateway's service-role path — every query
    // in web/ must stay RLS-scoped to the signed-in user's own session.
    //
    // `lib/ai/package.json` has no `exports` map restricting subpath
    // imports, so `db.ts` (the ONLY file that constructs the service-role
    // client) and `batch.ts` (submitBatch/ingestBatch, which take that
    // client) are reachable by a deep import that skips the package's public
    // `@escolent/ai-gateway` entrypoint entirely. The `no-restricted-imports`
    // patterns below close that path at the import level; `no-restricted-
    // properties` additionally blocks calling the dangerous methods on the
    // normal `ai` import, so both the import and the call site are covered.
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@escolent/ai-gateway/db*", "**/lib/ai/db*"],
              message:
                "web/ must never import the AI gateway's service-role factory (lib/ai/db.ts) directly — it bypasses RLS entirely. Only lib/ai/index.ts may construct it, and only for the Cloud Run batch-job runtime, never a web request.",
            },
            {
              group: ["@escolent/ai-gateway/batch*", "**/lib/ai/batch*"],
              message:
                "web/ must never import lib/ai/batch.ts directly — submitBatch/ingestBatch construct the service-role client and belong only to the Cloud Run batch-job runtime. Use ai.run() (or ai.scheduleBatchRun(), which stays session-scoped) from the package's public entrypoint instead.",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "ai",
          property: "submitBatch",
          message:
            "web/ must never call ai.submitBatch() — it constructs the AI gateway's service-role client (lib/ai/db.ts), which bypasses RLS. That method belongs only to the Cloud Run batch-job runtime.",
        },
        {
          object: "ai",
          property: "ingestBatch",
          message:
            "web/ must never call ai.ingestBatch() — it constructs the AI gateway's service-role client (lib/ai/db.ts), which bypasses RLS. That method belongs only to the Cloud Run batch-job runtime.",
        },
      ],
    },
  },
]);

export default eslintConfig;
