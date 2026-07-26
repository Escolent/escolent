// design/DESIGN-SYSTEM.md §2.5 — the Escolent mark, in-product for the first time.
// Renders the exact mark path from landing/public/Escolent_Logo.svg /
// Escolent_Favicon.svg inline (fill="currentColor") rather than shipping separate
// blue/mono SVG files — one path, coloured via Tailwind's text-color utilities, is
// scoped to its surface the same way every other token here is: `tone="blue"` for
// light surfaces (--primary), `tone="mono"` for navy (white — the blue mark computes
// to ~2.53:1 on --chrome, documented in §2.2.2 as illegible; never render "blue" on navy).
import { cn } from "@/lib/utils";

const MARK_PATH =
  "M136.427 128.49L301.453 43L544.594 164.578V225.016L305.182 179.104L136.427 209.984V128.49ZM136.427 471.323L301.453 556.812L544.594 435.234V374.797L305.182 420.703L136.427 389.839V471.323ZM56.0364 329.865L299.766 372.385L468.844 341.255V262.651L301.49 229.974L56.0364 273.812V329.865Z";

export type LogoTone = "blue" | "mono";
export type LogoVariant = "mark" | "full";

const MARK_TONE_CLASSES: Record<LogoTone, string> = {
  blue: "text-primary",
  mono: "text-white",
};

const WORDMARK_TONE_CLASSES: Record<LogoTone, string> = {
  blue: "text-foreground",
  mono: "text-white",
};

export function Logo({
  variant = "full",
  tone = "blue",
  size = 24,
  className,
  decorative = false,
}: {
  /** "mark" = icon only. "full" = icon + wordmark text, bundled as one unit. */
  variant?: LogoVariant;
  /** "blue" (--primary) for light surfaces, "mono" (white) for --chrome navy. */
  tone?: LogoTone;
  /** Mark size in px (square). */
  size?: number;
  className?: string;
  /**
   * Set true when a separate visible "Escolent" label already sits right next to
   * this mark (e.g. the desktop sidebar rail, where the wordmark is its own <p>) —
   * the mark becomes purely decorative (aria-hidden) so a screen reader doesn't
   * announce the name twice. Leave false when the mark is the ONLY identifier at
   * this spot (e.g. the mobile top bar) — it then carries its own sr-only label.
   */
  decorative?: boolean;
}) {
  const showWordmark = variant === "full";
  const needsOwnLabel = variant === "mark" && !decorative;

  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg
        viewBox="0 0 600 600"
        width={size}
        height={size}
        fill="none"
        aria-hidden={showWordmark || decorative ? "true" : undefined}
        className={cn("shrink-0", MARK_TONE_CLASSES[tone])}
      >
        <path d={MARK_PATH} fill="currentColor" />
      </svg>
      {showWordmark ? (
        <span
          className={cn(
            "text-base font-semibold tracking-tight",
            WORDMARK_TONE_CLASSES[tone],
          )}
        >
          Escolent
        </span>
      ) : null}
      {needsOwnLabel ? <span className="sr-only">Escolent</span> : null}
    </span>
  );
}
