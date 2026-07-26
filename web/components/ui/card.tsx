// design/DESIGN-SYSTEM.md v1.1 §2.2/§1.4 — thin wrapper over the existing
// CARD_STATIC/CARD_SURFACE class strings. Exists to structurally end the
// `rounded-lg` drift found in classes/students/invites (all three still
// rendered forms/lists as ad hoc `rounded-lg border ...` instead of the
// `rounded-2xl` this scale mandates) — routing a screen through `<Card>`
// makes that drift impossible to reintroduce by accident.
//
// The interactive/static split is enforced in THIS component's prop shape,
// not just left as a style convention: an `interactive` card requires an
// `href`, a `static` one (the default) cannot take one. This is the actual
// fix for the "false affordance" rule (§6.2) — a container that merely
// holds clickable children must never get the whole-card hover treatment.
import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CARD_STATIC, CARD_SURFACE } from "@/lib/styles";

type CardProps =
  | { variant?: "static"; className?: string; children: ReactNode }
  | { variant: "interactive"; href: string; className?: string; children: ReactNode };

export function Card(props: CardProps) {
  if (props.variant === "interactive") {
    return (
      <Link href={props.href} className={cn(CARD_SURFACE, props.className)}>
        {props.children}
      </Link>
    );
  }
  return <div className={cn(CARD_STATIC, props.className)}>{props.children}</div>;
}
