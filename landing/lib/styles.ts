/**
 * Canonical card surface + hover used by every landing card.
 * Hover shadow uses --accent-fill (#3b82f6) — the vivid brand blue — so the
 * glow is visible on the light page background. --accent (#1d4ed8) at this
 * spread would be nearly invisible.
 */
export const CARD_SURFACE =
  "border-border bg-surface border transition-all duration-300 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-[0_0_40px_-18px_var(--accent-fill)]";
