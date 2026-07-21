// Escolent AI gateway — template rendering (plan C5). One small, fail-closed pure
// function: {{placeholder}} substitution, no Handlebars/Mustache dependency
// (CLAUDE.md: "prefer boring technology"). An unfilled placeholder throws rather than
// shipping a broken prompt to Claude — a data-integrity concern given non-negotiable
// #2, not just a code-quality one.

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

export function render(template: string, input: Record<string, string>): string {
  const missing = new Set<string>();

  // Substituted values are inserted verbatim, not re-scanned — a value that itself
  // contains "{{x}}" must never trigger a spurious second pass or a false "missing".
  const out = template.replace(PLACEHOLDER, (_match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined) {
      return input[key];
    }
    missing.add(key);
    return '';
  });

  if (missing.size > 0) {
    throw new Error(`render: unfilled placeholder(s): ${[...missing].sort().join(', ')}`);
  }

  return out;
}
