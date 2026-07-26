// design/DESIGN-SYSTEM.md §2.6/§6.6 — surfaces `MappingTier`, today buried
// in a free-text rationale string on the map screen (see mapping-proposer.ts).
// Colour AND label together, never colour alone (design/DESIGN-SYSTEM.md
// §10's accessibility rule) — `--tier-*` tokens map onto EXISTING status
// colours (success/primary/warning/border-strong), no new hues introduced.
import { cn } from "@/lib/utils";
import type { MappingTier } from "@/lib/import/mapping-proposer";

const TIER_LABELS: Record<MappingTier, string> = {
  exact: "Exact",
  alias: "Alias",
  fuzzy: "Fuzzy",
  "value-signal": "Signal",
};

// exact/alias/fuzzy are solid fills (highest to middling trust); value-signal
// is a dashed outline — the lowest-trust tier gets the same "unfinished,
// tentative" visual language as a draft's dashed state-accent (§2.3), not a
// fourth solid colour.
const TIER_CLASSES: Record<MappingTier, string> = {
  exact: "bg-tier-exact/10 text-tier-exact",
  alias: "bg-tier-alias/10 text-tier-alias",
  fuzzy: "bg-tier-fuzzy/10 text-tier-fuzzy",
  "value-signal": "border border-dashed border-tier-signal text-tier-signal",
};

export function TierBadge({ tier, className }: { tier: MappingTier; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
        TIER_CLASSES[tier],
        className,
      )}
    >
      {TIER_LABELS[tier]}
    </span>
  );
}
