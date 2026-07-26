"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

import { APP_GUTTER } from "@/lib/layout";

const LINKS = [
  { href: "/#features", label: "What you get" },
  { href: "/#how", label: "How it works" },
  { href: "/#why", label: "Why it's different" },
  { href: "/#pricing", label: "Pricing" },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`border-border/60 sticky top-0 z-50 border-b backdrop-blur-md transition-[background-color,box-shadow] duration-300 ${
        scrolled ? "bg-background/95 shadow-sm" : "bg-background/70"
      }`}
    >
      <div className={`${APP_GUTTER} flex h-16 items-center justify-between gap-4`}>
        <Link
          href="/"
          onClick={close}
          className="flex items-center transition-opacity hover:opacity-80"
        >
          <Image
            src="/Escolent_Logo.svg"
            alt="Escolent"
            width={1540}
            height={516}
            className="h-8 w-auto"
            unoptimized
          />
        </Link>

        <nav
          aria-label="Primary"
          className="text-muted hidden items-center gap-8 text-sm md:flex"
        >
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="link-slide hover:text-foreground transition-colors"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <a
            href="https://app.escolent.com/login"
            className="text-muted hover:text-foreground text-sm font-medium transition-colors"
          >
            Log in
          </a>
          <a
            href="https://app.escolent.com/signup"
            className="border-border inline-flex h-9 items-center justify-center rounded-md border bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised"
          >
            Sign up
          </a>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="border-border text-foreground hover:bg-surface-raised inline-flex size-11 items-center justify-center rounded-md border transition-colors md:hidden"
        >
          <HamburgerIcon open={open} />
        </button>
      </div>

      {open ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          className="border-border/60 bg-background/95 border-t backdrop-blur-md md:hidden"
        >
          <div className={`${APP_GUTTER} flex flex-col gap-1 py-4`}>
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={close}
                className="text-muted hover:text-foreground hover:bg-surface-raised rounded-md px-2 py-2.5 text-sm transition-colors"
              >
                {l.label}
              </a>
            ))}
            <div className="mt-3 flex flex-col gap-2">
              <a
                href="https://app.escolent.com/login"
                onClick={close}
                className="text-muted hover:text-foreground hover:bg-surface-raised rounded-md px-2 py-2.5 text-center text-sm font-medium transition-colors"
              >
                Log in
              </a>
              <a
                href="https://app.escolent.com/signup"
                onClick={close}
                className="border-border flex w-full items-center justify-center rounded-md border bg-transparent px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised"
              >
                Sign up
              </a>
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
      {open ? (
        <path
          d="M6 6l12 12M18 6L6 18"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M4 7h16M4 12h16M4 17h16"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
