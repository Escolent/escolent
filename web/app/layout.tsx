import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Escolent",
    template: "%s | Escolent",
  },
  description: "Escolent — the School OS.",
  // The product had zero brand assets of its own until now (design/DESIGN-SYSTEM.md
  // §2.5) — mirrors landing/app/layout.tsx's own icons shape exactly.
  icons: [
    { rel: "icon", url: "/favicon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", url: "/favicon.svg" },
  ],
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  colorScheme: "light",
};

// Every route in this app reads the caller's session (cookies) per request —
// there is no page that makes sense to statically prerender. Set explicitly
// on the root layout so it cascades everywhere, rather than relying on
// Next's own dynamic-API auto-detection during the build's static-generation
// attempt: that detection depends on actually reaching a call to cookies()
// during prerendering, and lib/supabase/server.ts's createClient() throws
// its own "SUPABASE_URL/SUPABASE_ANON_KEY must both be set" guard BEFORE
// calling cookies() -- which only surfaces when those env vars are genuinely
// unset (e.g. a CI runner with no .env.local), short-circuiting Next's
// detection and turning what should be "this route is dynamic" into a hard
// build failure instead. Confirmed against the vendored Next 16 docs
// (`dynamic`/`force-dynamic` is still valid in this project's caching model
// -- Cache Components is not enabled in next.config.ts).
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased scroll-smooth`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body
        className="bg-background text-foreground flex min-h-full flex-col"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
