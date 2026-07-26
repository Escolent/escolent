// design/DESIGN-SYSTEM.md §2.5 — the Direction B "Deep Field" auth shell: a
// symmetric 50/50 split (corrected from an initial 42/58 proposal after visual
// comparison in Claude Design), navy brand panel + white form panel.
//
// Deliberately a plain presentational component, not a route `layout.tsx`: the
// left panel's copy genuinely differs by page and by signup mode (generic
// tagline on login/signup-founder, a resolved school name on signup-invited),
// which a shared layout.tsx can't parametrize without real complexity. Just as
// important: a shared (auth)/layout.tsx would sit ABOVE (auth)/error.tsx in the
// route tree and force that boundary's own full-screen centering into a grid
// cell it wasn't built for — error.tsx's own comment already documents that it
// is self-contained BECAUSE no (auth) layout exists. Keeping this as a
// component leaves that guarantee untouched.
import type { ReactNode } from "react";

export function AuthSplit({
  brand,
  copy,
  children,
}: {
  /** Always visible, even in the collapsed mobile band — the Logo. */
  brand: ReactNode;
  /** Tagline/body + trust line. Hidden below `md` (mobile collapses to a
   *  compact navy band showing only `brand`, per the approved mockup). */
  copy: ReactNode;
  /** The actual form content, rendered in the right (white) panel. */
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="bg-auth-navy relative flex min-h-40 flex-col overflow-hidden px-8 py-8 md:min-h-screen md:justify-between md:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 size-[640px] bg-[image:var(--auth-radial)]"
        />
        <div className="relative z-10">{brand}</div>
        <div className="relative z-10 hidden flex-1 flex-col justify-between gap-6 md:flex">
          {copy}
        </div>
      </div>
      <div className="bg-surface flex items-center justify-center px-6 py-12 md:px-12">
        <div className="animate-fade-in flex w-full max-w-sm flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}

export function AuthTagline({ heading, body }: { heading: ReactNode; body: ReactNode }) {
  return (
    <div className="max-w-xs">
      <h2 className="text-[15px] font-semibold text-white/90">{heading}</h2>
      <p className="mt-2.5 text-sm leading-relaxed text-white/78">{body}</p>
    </div>
  );
}

export function AuthTrustLine() {
  return (
    <p className="font-mono text-[11.5px] text-white/65">
      POPIA &amp; GDPR compliant · We never train on your data
    </p>
  );
}
