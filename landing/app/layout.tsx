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
  metadataBase: new URL("https://escolent.com"),

  title: {
    default: "Escolent — One System for Everything Your School Runs",
    template: "%s | Escolent",
  },
  description:
    "Student records, AI-drafted reports (teacher-approved, always), attendance, gradebook, lessons, fees, and the parent app — one system. POPIA & GDPR compliant. Live in 72 hours.",

  openGraph: {
    type: "website",
    locale: "en_GB",
    url: "https://escolent.com",
    siteName: "Escolent",
    title: "Escolent — One System for Everything Your School Runs",
    description:
      "Stop running 8 tools. One system for records, reports, attendance, fees, lessons and the parent app — every AI report needs a teacher's approval first. POPIA & GDPR compliant. Live in 72 hours.",
    images: [
      {
        url: "/og-image.svg",
        width: 1200,
        height: 630,
        alt: "Escolent — One System for Everything Your School Runs",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "Escolent — One System for Everything Your School Runs",
    description:
      "Stop running 8 tools. One system for records, reports, attendance, fees, lessons and the parent app — every AI report needs a teacher's approval first. POPIA & GDPR compliant. Live in 72 hours.",
    images: ["/og-image.svg"],
  },

  icons: [
    { rel: "icon", url: "/Escolent_Favicon.svg", type: "image/svg+xml" },
    { rel: "apple-touch-icon", url: "/Escolent_Favicon.svg" },
  ],

  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased scroll-smooth`}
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
