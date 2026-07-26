import type { ReactNode } from "react";
import Image from "next/image";

import { Reveal } from "@/components/landing/reveal";
import { LandingNav } from "@/components/landing/nav";
import { APP_GUTTER } from "@/lib/layout";
import { CARD_SURFACE } from "@/lib/styles";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <LandingNav />
      <main className="flex-1">
        <Hero />
        <Stats />
        <Features />
        <HowItWorks />
        <WhyDifferent />
        <Pricing />
        <Trust />
        <FounderNote />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}

/* ══════════════════════════════════════════════════════════ HERO ══ */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 -z-10 h-[520px] w-[820px] -translate-x-1/2 rounded-full opacity-[0.14] blur-2xl"
        style={{ background: "radial-gradient(closest-side, var(--accent-fill), transparent)" }}
      />
      <div
        className={`${APP_GUTTER} grid items-center gap-12 py-16 lg:grid-cols-2 lg:gap-16 lg:py-28`}
      >
        <Reveal className="order-last lg:order-first">
          <DashboardMockup />
        </Reveal>

        <div className="flex flex-col gap-6">
          <Reveal>
            <span className="border-border bg-surface text-muted inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xs">
              <span
                className="size-1.5 rounded-full"
                style={{ background: "var(--accent-fill)" }}
              />
              Now building — live in schools January 2027
            </span>
          </Reveal>

          <Reveal delay={80}>
            <h1 className="text-foreground text-4xl font-semibold tracking-tight sm:text-5xl xl:text-6xl">
              Your school runs eight tools.
              <br />
              <span className="text-accent">Time to run one.</span>
            </h1>
          </Reveal>

          <Reveal delay={160}>
            <p className="text-muted max-w-xl text-base leading-7">
              Escolent is the{" "}
              <span className="text-foreground">all-in-one School OS</span> —
              student records, AI-drafted reports, attendance, gradebook, lessons
              and LMS, fees, and the parent app, in{" "}
              <span className="text-foreground">one system, one login.</span>{" "}
              Built for every school, wherever you are.
            </p>
          </Reveal>

          <Reveal delay={240}>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="https://calendar.app.google/8e96tgVq7hP3Utw97"
            target="_blank"
            rel="noopener noreferrer"
                className="bg-primary text-primary-foreground hover:bg-primary-hover inline-flex h-11 items-center justify-center rounded-md px-6 text-sm font-medium btn-glow"
              >
                Book a demo
              </a>
              <a
                href="#how"
                className="border-border-strong inline-flex h-11 items-center justify-center rounded-md border bg-transparent px-6 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised"
              >
                See how it works
              </a>
            </div>
          </Reveal>

          <Reveal delay={320}>
            <p className="text-subtle text-xs">
              POPIA &amp; GDPR compliant · We never train on your data
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────── DASHBOARD MOCKUP ── */

function Row({ children, delay }: { children: React.ReactNode; delay: number }) {
  return (
    <div className="animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function DashboardMockup() {
  return (
    <div className="relative w-full min-w-0">
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] blur-3xl"
        style={{ background: "var(--accent-fill)", opacity: 0.15 }}
      />

      <div className="animate-float border-border bg-surface w-full overflow-hidden rounded-2xl border shadow-2xl">
        {/* Browser chrome */}
        <div className="border-border/70 flex items-center gap-2 border-b px-4 py-3">
          <span className="size-3 rounded-full" style={{ background: "var(--danger)", opacity: 0.7 }} />
          <span className="size-3 rounded-full" style={{ background: "var(--warning)", opacity: 0.7 }} />
          <span className="size-3 rounded-full" style={{ background: "#22c55e", opacity: 0.8 }} />
          <span className="text-subtle ml-2 font-mono text-xs">app.escolent.com</span>
        </div>

        {/* App top bar */}
        <div className="border-border/60 flex h-10 items-center justify-between border-b px-4">
          <Image
            src="/Escolent_Favicon.svg"
            alt="Escolent"
            width={24}
            height={24}
            className="rounded"
            unoptimized
          />
          <div
            className="flex size-7 items-center justify-center rounded-full text-[10px] font-bold text-white"
            style={{ background: "#0C1B3B" }}
          >
            TN
          </div>
        </div>

        {/* Two-pane body */}
        <div className="flex h-auto sm:h-[420px]">
          {/* Sidebar — narrows on small screens */}
          <div
            className="flex w-24 shrink-0 flex-col gap-0.5 px-1.5 py-4 sm:w-36 sm:px-2 lg:w-40 lg:px-2.5"
            style={{ background: "#0C1B3B" }}
          >
            {[
              { label: "Dashboard", active: true },
              { label: "Students", active: false },
              { label: "Attendance", active: false },
              { label: "Lessons", active: false },
              { label: "Reports", active: false },
              { label: "Fees", active: false },
            ].map((item) => (
              <SidebarItem key={item.label} label={item.label} active={item.active} />
            ))}
            <div
              className="mt-auto pt-3"
              style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}
            >
              <SidebarItem label="Settings" active={false} />
            </div>
          </div>

          {/* Content pane */}
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto bg-surface-raised p-3 sm:p-4">
            <Row delay={80}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">Dashboard</span>
                <span className="font-mono text-[10px] text-subtle">Term 3 · July 2026</span>
              </div>
            </Row>

            <Row delay={200}>
              <div className="grid grid-cols-2 gap-2">
                <KpiCard label="Total Students" value="348" sub="+12 this term" subAccent />
                <KpiCard label="Attendance" value="96.4%" sub="Today · all years" />
                <ReportProgressCard />
                <KpiCard label="Support flags" value="6" sub="Early-warning · act" subAccent />
              </div>
            </Row>

            <Row delay={320}>
              <div className="border-border bg-surface rounded-xl border p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between">
                  <span className="min-w-0 truncate text-[10px] font-semibold text-foreground">
                    Understanding — Year 8 Maths
                  </span>
                  <span className="shrink-0 text-[10px] text-accent">View all</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
                    <div
                      className="animate-bar-fill h-full rounded-full"
                      style={{ width: "82%", background: "var(--accent-fill)" }}
                    />
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-foreground">82% mastered</span>
                </div>
                <div className="mt-2">
                  <span
                    className="inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold"
                    style={{
                      background: "color-mix(in srgb, var(--warning) 12%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--warning) 25%, transparent)",
                      color: "var(--warning)",
                    }}
                  >
                    4 flagged for follow-up →
                  </span>
                </div>
              </div>
            </Row>

            <Row delay={460}>
              <div className="border-border bg-surface rounded-xl border p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-foreground">Recent activity</span>
                  <span className="text-[10px] text-accent">View all</span>
                </div>
                {[
                  { text: "Year 8 attendance submitted — 28 of 28", time: "2m ago" },
                  { text: "Report approved — J. Bennett, Gr. 10", time: "14m ago" },
                  { text: "Report shared with parent — Bennett family", time: "1h ago" },
                ].map((row) => (
                  <div
                    key={row.text}
                    className="border-border/60 flex items-center gap-2 border-b py-1.5 last:border-0"
                  >
                    <div className="size-5 shrink-0 rounded-full bg-surface-raised" />
                    <span className="min-w-0 flex-1 truncate text-[10px] leading-tight text-muted">
                      {row.text}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-subtle">{row.time}</span>
                  </div>
                ))}
              </div>
            </Row>

            <Row delay={660}>
              <div className="flex items-center gap-2 px-1 text-xs text-muted">
                <span
                  className="size-2 shrink-0 animate-pulse rounded-full"
                  style={{ background: "var(--accent-fill)" }}
                />
                <span className="min-w-0 truncate text-[10px]">
                  37 of 40 reports approved · 3 pending · deadline 18 July
                </span>
              </div>
            </Row>
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarItem({ label, active }: { label: string; active: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-medium transition-colors sm:gap-2 sm:px-3 sm:text-[11px] ${
        active ? "text-white" : "text-white/50"
      }`}
      style={active ? { background: "rgba(255,255,255,0.1)" } : undefined}
    >
      <div className={`size-3 shrink-0 rounded sm:size-3.5 ${active ? "bg-white/70" : "bg-white/20"}`} />
      <span className="min-w-0 truncate">{label}</span>
    </div>
  );
}

function KpiCard({ label, value, sub, subAccent }: {
  label: string;
  value: string;
  sub: string;
  subAccent?: boolean;
}) {
  return (
    <div className="border-border bg-surface rounded-xl border p-2.5 shadow-sm sm:p-3">
      <p className="font-mono text-[9px] text-subtle sm:text-[10px]">{label}</p>
      <p className="mt-1 text-xl font-extrabold leading-none text-foreground sm:text-2xl">{value}</p>
      <p className={`mt-1 text-[9px] font-medium sm:text-[10px] ${subAccent ? "text-accent" : "text-subtle"}`}>
        {sub}
      </p>
    </div>
  );
}

function ReportProgressCard() {
  return (
    <div className="border-border bg-surface rounded-xl border p-2.5 shadow-sm sm:p-3">
      <p className="font-mono text-[9px] text-subtle sm:text-[10px]">Reports — Term 3</p>
      <p className="mt-1 text-xl font-extrabold leading-none text-foreground sm:text-2xl">37 of 40</p>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
        <div
          className="animate-bar-fill h-full rounded-full"
          style={{ width: "92.5%", background: "var(--accent-fill)" }}
        />
      </div>
      <p className="mt-1 text-[9px] text-subtle sm:text-[10px]">approved · 3 pending</p>
      <div className="mt-2">
        <span
          className="inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-semibold"
          style={{
            background: "color-mix(in srgb, var(--accent-fill) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--accent-fill) 25%, transparent)",
            color: "var(--accent)",
          }}
        >
          3 to approve →
        </span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════ STATS ══ */

const STATS = [
  {
    value: "9 → 1",
    caption: "Systems the average independent school runs today — consolidated into one",
  },
  {
    value: "72h",
    caption: "From first conversation to a live school in Escolent — migration included, free",
  },
  { value: "0", caption: "Student records ever typed twice" },
];

function Stats() {
  return (
    <section className={`${APP_GUTTER} py-20 sm:py-24`}>
      <div className="grid gap-10 sm:grid-cols-3">
        {STATS.map((s, i) => (
          <Reveal key={s.value} delay={i * 100} className="text-center">
            <p className="text-accent text-5xl font-semibold tracking-tight sm:text-6xl">{s.value}</p>
            <p className="text-muted mx-auto mt-3 max-w-[15rem] text-sm leading-6">{s.caption}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════════════ FEATURES ══ */

const FEATURES = [
  {
    title: "Student Records",
    body: "Every student's record — enrolment, contacts, guardians, documents — lives in one place from first enquiry to alumni. Twelve years of history. Full audit trail. Nothing is ever deleted.",
    icon: <PathIcon d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />,
  },
  {
    title: "Gradebook",
    body: "Marks entered once — they flow to reports, progress summaries, and the parent view automatically. No separate gradebook tab, no export, no copy-paste. Supports any grading framework your school uses.",
    icon: <PathIcon d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />,
  },
  {
    title: "AI Report Cards",
    body: "Write one exemplar. The system drafts the rest in the teacher's own voice and your house style — IEB, Cambridge, Pearson, or your own framework. Every report requires teacher sign-off before a parent ever sees it. That is a product constraint, not a setting.",
    icon: <PathIcon d="M9 12l2 2 4-4M7 3h7l4 4v14H7V3zm7 0v4h4" />,
  },
  {
    title: "Attendance",
    body: "Full class register from any device in under 10 seconds. Live absences surface immediately to the right staff — no chasing, no paper, no chase-up emails. Works on bad internet.",
    icon: <PathIcon d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />,
  },
  {
    title: "Lessons & LMS",
    body: "Most school LMS platforms track whether work got submitted. Escolent's tracks whether a student actually understood it — the same teacher-approval trust your staff already rely on for report cards, built into every lesson and assessment. Already on Google Classroom? Assignments, rosters, and grades sync both ways — one fewer tab open, not a migration.",
    icon: <PathIcon d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />,
  },
  {
    title: "Fee Tracking",
    body: "Generate invoices, log payments, send reminders — the Bursar sees one clean dashboard, not three spreadsheets. Every line is auditable. Every query has an answer. Want Escolent to collect the tuition too? See the optional Payments tier below.",
    icon: <PathIcon d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />,
  },
  {
    title: "Parent App",
    body: "Parents see what they need: approved reports, attendance, invoices, and messages. On a phone. In one place. Nothing more, nothing unnecessary. Every parent at the school — and your most powerful word-of-mouth channel.",
    icon: <PathIcon d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />,
  },
  {
    title: "Migration Agent",
    body: "We move your data from wherever it lives — MIS exports, spreadsheets, PDFs, photographed registers — in under 72 hours. Free. You get a data-problem report and a full rollback guarantee. We have done the mess before.",
    icon: <PathIcon d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />,
  },
];

function Features() {
  return (
    <section id="features" className={`${APP_GUTTER} scroll-mt-20 py-20 sm:py-24`}>
      <Reveal>
        <SectionHeading
          eyebrow="What you get"
          title="Every tool your school needs. One system. One login."
          subtitle="Student records, AI-drafted reports, attendance, gradebook, fees, parent app, lessons and LMS with Google Classroom sync — free migration included on every plan."
        />
      </Reveal>
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <Reveal key={f.title} delay={(i % 4) * 80}>
            <div className={`${CARD_SURFACE} group h-full rounded-2xl p-6`}>
              <IconTile>{f.icon}</IconTile>
              <h3 className="text-foreground mt-5 text-lg font-medium">{f.title}</h3>
              <p className="text-muted mt-2 text-sm leading-6">{f.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════ HOW IT WORKS ══ */

const STEPS = [
  {
    n: "1",
    title: "We migrate your data — free",
    body: "Tell us where your records live today. We extract, clean, and load them into Escolent — spreadsheets, MIS exports, PDFs, photographed registers. You receive a data-problem report that shows every record we could not map automatically. Nothing is guessed.",
  },
  {
    n: "2",
    title: "Your team reviews and signs off",
    body: "Staff check every record in a staging environment. Nothing goes live until your school's decision-maker approves. Every mapping is visible and explainable. The migration is fully reversible at any point.",
  },
  {
    n: "3",
    title: "Go live in 72 hours",
    body: "From first conversation to a live school system in three days. We stay on call through your first full term. Your data is there. Your staff log in. You open the door.",
  },
];

function HowItWorks() {
  return (
    <section id="how" className="border-border/60 scroll-mt-20 border-y">
      <div className={`${APP_GUTTER} py-20 sm:py-24`}>
        <Reveal>
          <SectionHeading
            eyebrow="How it works"
            title="You are live in 72 hours."
            subtitle="We handle the migration. Your team handles the approval. You open the door."
          />
        </Reveal>
        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={i * 110}>
              <div className={`${CARD_SURFACE} h-full rounded-2xl p-7`}>
                <span
                  className="flex size-10 items-center justify-center rounded-full border font-mono text-sm font-semibold text-accent"
                  style={{
                    borderColor: "var(--accent-fill)",
                    background: "color-mix(in srgb, var(--accent-fill) 10%, transparent)",
                  }}
                >
                  {s.n}
                </span>
                <h3 className="text-foreground mt-5 text-lg font-medium">{s.title}</h3>
                <p className="text-muted mt-2 text-sm leading-6">{s.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════ WHY IT'S DIFFERENT ══ */

function WhyDifferent() {
  return (
    <section id="why" className={`${APP_GUTTER} scroll-mt-20 py-20 sm:py-24`}>
      <Reveal>
        <div className={`${CARD_SURFACE} relative overflow-hidden rounded-3xl p-8 sm:p-14`}>
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-[0.12] blur-2xl"
            style={{ background: "radial-gradient(closest-side, var(--accent-fill), transparent)" }}
          />

          <p className="text-accent text-xs tracking-widest uppercase">Why it&rsquo;s different</p>
          <h2 className="text-foreground mt-4 max-w-3xl text-2xl font-semibold tracking-tight sm:text-3xl">
            Eight systems that don&rsquo;t talk to each other.
            <br className="hidden sm:block" />
            Or one spine everything runs on.
          </h2>

          <p className="text-muted mt-5 max-w-3xl text-base leading-7">
            A typical independent school runs eight to twelve separate software systems. They were sold
            by eight different vendors, on eight different data models, with eight different logins. A
            grade a teacher enters in one system gets{" "}
            <span className="text-foreground">re-typed into three others</span> before it reaches a
            report card. The deputy head spends a week chasing comments. The bursar cannot tell you
            what the school&rsquo;s total software bill is. No one built the data spine — and{" "}
            <span className="text-foreground">every school in the world is paying for that gap.</span>
          </p>

          <p className="text-muted mt-4 max-w-3xl text-base leading-7">
            Escolent is the spine.{" "}
            <span className="text-foreground">
              Records, reports, fees, attendance, and the parent app share one database.
            </span>{" "}
            Enter a mark once — it flows to the gradebook, the report draft, the parent view, and the
            compliance return without being touched again. The incumbents cannot retrofit this. Their
            data models are twenty years old and their roadmaps are owned by private equity.{" "}
            <span className="text-foreground">
              Migration to Escolent is free and takes 72 hours — not six months and a five-figure
              services fee.
            </span>
          </p>

          <p className="text-muted mt-4 max-w-3xl text-base leading-7">
            And when you want to leave — your data is yours. Structured export, any time, no charge,
            no notice period. Written into your contract on day one. We build trust by making it easy
            to leave. That is what makes schools feel safe to join.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            {[
              "AI-native — not bolted onto a 2000s UI",
              "One data spine — not eight silos",
              "Live in 72 hours — not six months",
              "Data export in every contract",
            ].map((t) => (
              <span
                key={t}
                className="border-border bg-surface-raised text-muted rounded-full border px-3 py-1.5 text-xs"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* ══════════════════════════════════════════════════ PRICING ══ */

const PRICING_TIERS = [
  {
    name: "Core",
    price: "Free",
    period: "",
    note: "",
    statusNote: "",
    body: "Enrolment, basic attendance, and basic gradebook. No LMS. A real starting point, not a trial.",
  },
  {
    name: "Standard",
    price: "$1",
    period: "/ student / month",
    note: "$12/year",
    statusNote: "",
    body: "Everything in Core, plus the full School OS: LMS, AI-drafted reports (teacher-approved, always), attendance, gradebook, and parent/family communications.",
  },
  {
    name: "Advanced",
    price: "$1.67",
    period: "/ student / month",
    note: "$20/year",
    statusNote: "Understanding-tracking — rolling out later this year",
    body: "Everything in Standard, plus advanced analytics, admissions and enrolment management, and extensible compliance automation. Ask on your demo call for the understanding-tracking rollout timeline.",
  },
  {
    name: "Payments",
    price: "1%",
    period: "of tuition collected",
    note: "optional, any tier — rolling out later this year",
    statusNote: "",
    body: "Only if you want it. Never required. A platform fee separate from your bank's own processing costs. Ask on your demo call for the rollout timeline.",
  },
];

function Pricing() {
  return (
    <section id="pricing" className={`${APP_GUTTER} scroll-mt-20 py-20 sm:py-24`}>
      <Reveal>
        <SectionHeading
          eyebrow="Pricing"
          title="Transparent pricing. No hidden fees, ever."
          subtitle="Every tier includes free migration. No minimum monthly fee. No setup cost. Cancel any time — your data leaves with you."
        />
      </Reveal>
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {PRICING_TIERS.map((tier, i) => (
          <Reveal key={tier.name} delay={(i % 4) * 80}>
            <div className={`${CARD_SURFACE} h-full rounded-2xl p-6`}>
              <h3 className="text-foreground text-lg font-medium">{tier.name}</h3>
              <p className="text-foreground mt-3 text-3xl font-semibold tracking-tight">
                {tier.price}
                {tier.period && (
                  <span className="text-muted ml-1 text-sm font-normal">{tier.period}</span>
                )}
              </p>
              {tier.note && <p className="text-subtle mt-1 text-xs">{tier.note}</p>}
              {tier.statusNote && (
                <p className="text-subtle mt-1 text-xs font-medium">{tier.statusNote}</p>
              )}
              <p className="text-muted mt-4 text-sm leading-6">{tier.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════════════ TRUST ══ */

const TRUST_POINTS = [
  {
    title: "Your data stays where it should",
    body: "Your school's data is stored to meet your legal and compliance obligations — POPIA & GDPR aligned. It is never moved for AI processing or any other reason. Not even temporarily.",
    icon: <PathIcon d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />,
  },
  {
    title: "We never train on your data",
    body: "Your students' records are never used to improve any AI model — ours or anyone else's. We say this publicly, and we write it into every contract. Ask us to show you the clause.",
    icon: <PathIcon d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />,
  },
  {
    title: "Teacher-in-the-loop approval",
    body: "No AI-generated content about a child reaches a parent without a human teacher reading and approving it first. This is a hard product constraint. There is no setting that bypasses it. There is no admin override.",
    icon: <PathIcon d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />,
  },
  {
    title: "One school can never see another's data",
    body: "Every school's information is walled off at the deepest level of the system — not just in the application, but in the database itself. No bug in the software, no misconfiguration, no mistake by our team can ever let one school see another's records.",
    icon: <PathIcon d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />,
  },
  {
    title: "Your data is yours to take",
    body: "Full structured export, any time, no charge, no notice period — written into your contract on day one. The incumbents rely on the cost and terror of leaving. We don't. That difference is deliberate.",
    icon: <PathIcon d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />,
  },
  {
    title: "Nothing is ever destroyed",
    body: "Deletions in Escolent are soft — the record is hidden, not gone. Versioned backups, tested weekly, not assumed. Data loss is a design constraint we solved at the schema level, not a risk we manage with policies.",
    icon: <PathIcon d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />,
  },
];

function Trust() {
  return (
    <section className="border-border/60 border-y">
      <div className={`${APP_GUTTER} py-20 sm:py-24`}>
        <Reveal>
          <SectionHeading
            eyebrow="Built to be trusted"
            title="Data protection is architecture, not policy."
            subtitle="Every structural decision in Escolent was made with one question in mind: what happens to a child's record if something goes wrong? Here is our answer."
          />
        </Reveal>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {TRUST_POINTS.map((pt, i) => (
            <Reveal key={pt.title} delay={(i % 3) * 80}>
              <div className={`${CARD_SURFACE} group h-full rounded-2xl p-6`}>
                <IconTile>{pt.icon}</IconTile>
                <h3 className="text-foreground mt-5 text-lg font-medium">{pt.title}</h3>
                <p className="text-muted mt-2 text-sm leading-6">{pt.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════ FOUNDER NOTE ══ */

function FounderNote() {
  return (
    <section className={`${APP_GUTTER} py-20 sm:py-24`}>
      <Reveal>
        <div className="max-w-3xl">
          <p className="text-accent mb-6 text-xs uppercase tracking-widest">
            A note on why Escolent exists
          </p>
          <blockquote className="border-accent flex flex-col gap-4 border-l-2 pl-6 text-base italic leading-[1.8] text-muted sm:text-lg">
            <p>
              &ldquo;I paid my son&rsquo;s school fees through Peach Payments one afternoon — and his
              Canvas access stayed locked for hours anyway. The payment didn&rsquo;t talk to the
              access. Someone had to unlock it by hand. That&rsquo;s the moment this became personal,
              not just professional.
            </p>
            <p>
              I watched good schools drown in software. Not for lack of trying — they had MIS
              systems, gradebook tools, parent apps, fee platforms. Eight systems, and still someone
              maintaining a master spreadsheet by hand, because nothing talked to anything else.
            </p>
            <p>
              The fix isn&rsquo;t another tool. It&rsquo;s one record that everything else runs on.
              Enter a student once. Their grade flows to the report. The report flows to the parent.
              The invoice goes to the right address. Nothing is typed twice.
            </p>
            <p>
              That&rsquo;s what we built — and we treat security as an architecture, not a
              policy.&rdquo;
            </p>
          </blockquote>
          <p className="text-foreground mt-6 text-sm font-semibold">
            — Tychique N&apos;shole, Founder
          </p>
        </div>
      </Reveal>
    </section>
  );
}

/* ══════════════════════════════════════════ FINAL CTA ══ */

function FinalCta() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[420px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-[0.12] blur-2xl"
        style={{ background: "radial-gradient(closest-side, var(--accent-fill), transparent)" }}
      />
      <div className={`${APP_GUTTER} flex flex-col items-center gap-7 py-24 text-center sm:py-32`}>
        <Reveal>
          <h2 className="text-foreground max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Ready to stop re-typing?
            <br className="hidden sm:block" />
            Let&apos;s talk.
          </h2>
        </Reveal>
        <Reveal delay={100}>
          <p className="text-muted max-w-xl text-base leading-7">
            We&apos;re onboarding our very first schools now — this could be you. No sales deck on
            the first call — 20 minutes to understand your workflow and show you what Escolent does
            with it.
          </p>
        </Reveal>
        <Reveal delay={180}>
          <a
            href="https://calendar.app.google/8e96tgVq7hP3Utw97"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-primary text-primary-foreground hover:bg-primary-hover inline-flex h-11 items-center justify-center rounded-md px-6 text-sm font-medium btn-glow"
          >
            Book a demo
          </a>
        </Reveal>
        <Reveal delay={260}>
          <p className="text-subtle text-sm">
            Prefer email?{" "}
            <a href="mailto:support@escolent.com" className="text-accent hover:underline">
              support@escolent.com →
            </a>
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ══════════════════════════════════════════════ FOOTER ══ */

const FOOTER_LINKS = [
  { label: "What you get", href: "/#features" },
  { label: "How it works", href: "/#how" },
  { label: "Why it's different", href: "/#why" },
  { label: "Pricing", href: "/#pricing" },
];

function SiteFooter() {
  return (
    <footer className="border-border/60 border-t">
      <div className={`${APP_GUTTER} flex flex-col items-center gap-3 py-12 text-center`}>
        <Image
          src="/Escolent_Logo.svg"
          alt="Escolent"
          width={1540}
          height={516}
          className="h-8 w-auto"
          unoptimized
        />
        <p className="text-muted text-sm">
          The all-in-one School OS. One system, one login, transparent pricing.
        </p>
        <p className="text-subtle text-xs">
          © 2026 Escolent. All rights reserved. · POPIA &amp; GDPR compliant.
        </p>
        <div className="text-subtle -my-1.5 mt-1 flex flex-wrap items-center justify-center gap-4 text-xs">
          {FOOTER_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="link-slide hover:text-foreground py-1.5 transition-colors"
            >
              {l.label}
            </a>
          ))}
          <span aria-hidden>·</span>
          <a href="mailto:support@escolent.com" className="hover:text-foreground py-1.5 transition-colors">
            support@escolent.com
          </a>
        </div>
      </div>
    </footer>
  );
}

/* ════════════════════════════════════ SHARED HELPERS ══ */

function SectionHeading({ eyebrow, title, subtitle }: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <p className="text-accent text-xs tracking-widest uppercase">{eyebrow}</p>
      <h2 className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      <p className="text-muted text-base leading-7">{subtitle}</p>
    </div>
  );
}

function IconTile({ children }: { children: ReactNode }) {
  return (
    <span
      className="flex size-11 items-center justify-center rounded-xl border text-accent transition-colors duration-200 group-hover:bg-[color-mix(in_srgb,var(--accent-fill)_18%,transparent)]"
      style={{
        borderColor: "color-mix(in srgb, var(--accent-fill) 30%, transparent)",
        background: "color-mix(in srgb, var(--accent-fill) 10%, transparent)",
      }}
    >
      {children}
    </span>
  );
}

function PathIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" aria-hidden>
      <path d={d} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
