// Shared style constants — design/DESIGN-SYSTEM.md §6. Centralizes what was
// previously duplicated inline across every screen, and is what `cn()`
// (lib/utils.ts) is actually for.

export const BUTTON_PRIMARY =
  "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover";

export const BUTTON_SECONDARY =
  "rounded-md border border-border px-4 py-2 text-sm text-foreground hover:bg-surface-raised";

export const BUTTON_DESTRUCTIVE =
  "rounded-md border border-danger/40 px-4 py-2 text-sm text-danger hover:bg-danger/5";

export const BUTTON_SUCCESS =
  "rounded-md bg-success px-4 py-2 text-sm font-medium text-white hover:opacity-90";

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
