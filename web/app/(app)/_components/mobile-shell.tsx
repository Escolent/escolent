"use client";

// design/DESIGN-SYSTEM.md v1.1 §3.2 — the single biggest gap the design
// pass closes. Before this, the shell rendered a fixed, non-collapsing
// w-60 (240px) sidebar at EVERY viewport width, leaving ~71px of usable
// content on a 375px phone. Below `md` this renders a sticky top bar
// (hamburger + wordmark) and, when opened, an off-canvas drawer that
// reuses the exact same --chrome tokens and the exact same <SidebarNav>
// the persistent rail uses (layout.tsx) — same navy surface, same nav
// items, just re-parented behind a scrim. NOT a bottom nav — the nav is
// admin-weighted (Import, Invite a colleague), and the mobile-primary
// personas are the separate Expo apps (CLAUDE.md's technical spine); a
// hamburger drawer is the zero-training fallback for a desktop-primary web
// shell.
//
// This is the one genuinely new interactive widget in the product, so it's
// keyboard-complete from day one: focus trapped while open, Esc closes,
// focus returns to the hamburger on close, the hamburger carries
// aria-expanded/aria-controls, body scroll is locked while open.
import { useEffect, useId, useRef, useState } from "react";
import { logout } from "@/app/(auth)/logout/actions";
import { Logo } from "@/components/ui/logo";
import { SidebarNav } from "./sidebar-nav";

interface MobileShellProps {
  schoolName: string;
  email: string | null;
  role: string;
  canInvite: boolean;
}

export function MobileShell({ schoolName, email, role, canInvite }: MobileShellProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    // Captured now, not read from the ref in the cleanup — the ref's
    // current node could change by the time this runs.
    const trigger = triggerRef.current;
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      (previouslyFocused ?? trigger)?.focus();
    };
  }, [open]);

  return (
    <>
      <div className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--chrome-border)] bg-[var(--chrome)] px-4 shadow-sm md:hidden">
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
          className="flex size-8 shrink-0 flex-col items-center justify-center gap-[3px] rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chrome-ring)]"
        >
          <span className="h-[1.5px] w-4 rounded-full bg-white" />
          <span className="h-[1.5px] w-4 rounded-full bg-white" />
          <span className="h-[1.5px] w-4 rounded-full bg-white" />
        </button>
        <Logo variant="mark" tone="mono" size={24} />
      </div>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          {/* Scrim — click closes. Appears instantly (no fade needed for a
              full-bleed overlay); the panel itself carries the motion. */}
          <div
            className="absolute inset-0 bg-[var(--overlay)]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            id={panelId}
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            tabIndex={-1}
            className="animate-fade-in absolute inset-y-0 left-0 flex w-72 flex-col justify-between bg-[var(--chrome)] px-4 py-6 shadow-overlay outline-none"
          >
            <div>
              <div className="mb-8 px-2">
                <div className="flex items-center gap-2">
                  <Logo variant="mark" tone="mono" size={22} decorative />
                  <p className="text-lg font-semibold text-[color:var(--chrome-text-active)]">
                    Escolent
                  </p>
                </div>
                <p className="mt-0.5 text-sm text-[color:var(--chrome-text-inactive)]">{schoolName}</p>
              </div>
              <SidebarNav canInvite={canInvite} onNavigate={() => setOpen(false)} />
            </div>
            <div className="flex flex-col gap-2 border-t border-[var(--chrome-border)] px-2 pt-4 text-sm">
              <p className="truncate text-[color:var(--chrome-text-inactive)]">{email}</p>
              <p className="text-xs font-medium uppercase tracking-wide text-[color:var(--chrome-text-inactive)]">
                {role}
              </p>
              <form action={logout}>
                <button type="submit" className="text-left text-[color:var(--chrome-danger)] hover:underline">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
