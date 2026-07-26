// Shared style constants — design/DESIGN-SYSTEM.md §6. Centralizes what was
// previously duplicated inline across every screen, and is what `cn()`
// (lib/utils.ts) is actually for.

// Shared by every button variant (design/DESIGN-SYSTEM.md v1.1 §2.1): a
// keyboard-only focus ring (never on mouse click — that's what
// focus-visible, not focus, buys here) and a real disabled treatment. Every
// button in the product was missing both until this pass — see
// components/ui/submit-button.tsx for the loading/pending state these
// disabled styles also drive during a Server Action in flight.
const BTN_BASE =
  "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium " +
  "transition-colors duration-150 ease-out " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:opacity-55 disabled:cursor-not-allowed disabled:pointer-events-none";

export const BUTTON_PRIMARY =
  `${BTN_BASE} bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active`;

export const BUTTON_SECONDARY =
  `${BTN_BASE} border border-border text-foreground hover:bg-surface-raised active:bg-border/40`;

export const BUTTON_DESTRUCTIVE =
  `${BTN_BASE} border border-danger/40 text-danger hover:bg-danger/5 active:bg-danger/10`;

export const BUTTON_SUCCESS =
  `${BTN_BASE} bg-success text-white hover:opacity-90 active:opacity-100`;

// Text inputs (design/DESIGN-SYSTEM.md v1.1 §2.3). `focus:` — NOT
// `focus-visible:` — is deliberate here: a text field showing a ring on
// mouse click is expected, helpful behaviour (you're about to type there),
// not noise. This is the one place `focus` beats `focus-visible`; don't
// "fix" it into false uniformity with the button/select convention.
// Error state is driven by `aria-invalid="true"` so the visual signal and
// the accessibility signal are the same attribute, never one without the
// other — see components/ui/field.tsx.
export const INPUT_BASE =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground " +
  "placeholder:text-subtle outline-none transition-colors duration-150 " +
  "focus:border-primary focus:ring-1 focus:ring-ring " +
  "disabled:opacity-55 disabled:cursor-not-allowed " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-danger";

// Same base, plus leading-relaxed — textareas in this product hold prose
// that's actually read carefully (report comment body, teacher notes), not
// dense UI copy, so the default tight line-height is wrong here.
export const TEXTAREA_BASE = `${INPUT_BASE} leading-relaxed`;

// Selects (design/DESIGN-SYSTEM.md v1.1 §2.4). `focus-visible:`, not
// `focus:`, here — a select is actuated like a button (open a list, pick
// one), not typed into, so the button convention applies, not the input one.
export const SELECT_BASE =
  "rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground " +
  "outline-none transition-colors duration-150 " +
  "focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-ring " +
  "disabled:opacity-55 disabled:cursor-not-allowed";

// The file input's existing `file:` pseudo-element treatment (import page),
// graduated into a shared constant verbatim plus the focus-visible ring and
// disabled state it was missing, same as every other unstyled control found
// in the design audit.
export const FILE_INPUT_BASE =
  "w-full rounded-md border border-border bg-surface text-sm text-foreground outline-none " +
  "transition-colors duration-150 " +
  "focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-ring " +
  "disabled:opacity-55 disabled:cursor-not-allowed " +
  "file:mr-3 file:rounded-md file:border-0 file:bg-surface-raised file:px-3 file:py-1.5 " +
  "file:text-sm file:font-medium file:text-foreground hover:file:bg-border/40";

// The default product card — holds content, possibly clickable children, but
// is not itself one clickable target. No hover treatment (design doc §6.2):
// applying a whole-card hover to a container that only holds clickable
// children is a false affordance.
export const CARD_STATIC = "rounded-2xl border border-border bg-surface p-6";

/**
 * Reserved for a future FULLY clickable card (the whole surface is one
 * <Link>/<button>, not a container holding separate clickable children) —
 * ported from landing/lib/styles.ts, ­not used anywhere in the product yet.
 * Hover shadow uses --accent-fill (#3b82f6), the vivid brand blue, so the
 * glow is visible on the light page background — --accent (#1d4ed8) at this
 * spread would be nearly invisible.
 */
export const CARD_SURFACE =
  "border-border bg-surface border transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-[0_0_40px_-18px_var(--accent-fill)]";
