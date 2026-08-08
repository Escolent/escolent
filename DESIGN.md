# Escolent — Design Document: Understanding Engine

**Status:** v1.0 — active design reference
**Last updated:** 7 August 2026
**Owner:** technical co-founder
**Maintained by:** product-designer
**Primary audience:** product-designer (screens), fullstack-ai-engineer (builds against this)

---

## How to read this document

This document translates the Understanding Engine requirements (R6) and the LTI embed requirements (R7) into concrete UI/UX design specifications. It is the handoff between REQUIREMENTS.md and the engineering build.

**Scope of this document:**
- **In scope:** Understanding Engine web/app flow — confirmed scope, build authorised.
- **Pending spike:** LTI embed design — documented as structural placeholders only. No LTI screen may be finalised until R7-00's spike returns a positive result. The spike must answer: "Does a generic LTI 1.3 launch carry enough to retrieve real submission text?" The team's own expectation is that it probably does not. Design placeholder sections are marked **⚠ SPIKE PENDING** throughout.

**Key constraint carried from REQUIREMENTS.md §1.5:** The Add-on is a standalone product. Its tables work without Escolent's own `students`/`grades` tables being populated. Every screen in this document must function correctly for both:
- **Full School-OS** schools — where identity resolves via `submissions.student_id` → `students`
- **Add-on-standalone** schools — where identity resolves via `submissions.lti_submission_context_id` → `lti_submission_contexts`

Both paths are detailed wherever they diverge.

---

## Table of contents

1. [Design principles for this feature](#1-design-principles-for-this-feature)
2. [User journeys](#2-user-journeys)
3. [Screen inventory](#3-screen-inventory)
4. [Screen specifications](#4-screen-specifications)
   - 4.1 [Grading view — suggestion panel (Full School-OS)](#41-grading-view--suggestion-panel-full-school-os)
   - 4.2 [Report-writing view — suggestion panel (Full School-OS)](#42-report-writing-view--suggestion-panel-full-school-os)
   - 4.3 [Suggestion detail — three-state teacher action](#43-suggestion-detail--three-state-teacher-action)
   - 4.4 [Evidence verification failure state](#44-evidence-verification-failure-state)
   - 4.5 [Not-applicable states (wrong work_kind, empty text)](#45-not-applicable-states-wrong-work_kind-empty-text)
   - 4.6 [LTI embed — staff view ⚠ SPIKE PENDING](#46-lti-embed--staff-view--spike-pending)
   - 4.7 [LTI identity binding flow](#47-lti-identity-binding-flow)
   - 4.8 [Free-tier upgrade prompt](#48-free-tier-upgrade-prompt)
5. [State machines](#5-state-machines)
6. [Component library notes](#6-component-library-notes)
7. [Accessibility requirements](#7-accessibility-requirements)
8. [Design open questions](#8-design-open-questions)

---

## 1. Design principles for this feature

These are not general product design principles — they are constraints specific to the Understanding Engine, derived directly from REQUIREMENTS.md.

**1. The suggestion is always a draft, never a delivered word.**
Every screen that shows an Understanding Engine suggestion must make its draft status visually unambiguous before a teacher can act on it. A teacher who mistakes a suggestion for already-approved content and publishes it untouched violates the non-negotiable teacher-in-the-loop rule (NFR-AI-01). The visual design must prevent that mistake, not just technically enforce it at the database layer.

**2. Evidence is shown, not implied.**
The quoted span from the student's own work is the whole point of this feature — it is what makes a suggestion different from the teacher's memory alone. Every suggestion view must display the quoted evidence prominently, adjacent to the judgement, not buried in a details section. If there is no verifiable evidence, there is no suggestion (R6-09/R6-10) — the error state is the honest design, not a suggestion without a quote.

**3. Three choices, always explicit.**
A suggestion must always present exactly three actions: accept as-is, edit, or discard (R6-06). There is no implicit default. A teacher should never be able to accidentally accept a suggestion by closing a panel or clicking somewhere else.

**4. Parent-facing surfaces see only the teacher's words.**
The design must ensure that internal classification labels (`genuine_understanding`, `surface_pattern_matching`, confidence scores) never appear in any parent-facing view (R6-18, NFR-AI-06). This is a design constraint, not just a backend one — these labels must not exist anywhere in the DOM of a parent-facing screen even as hidden attributes.

**5. The feature must work offline-first for the teacher.**
Attendance is the reference bar — if grading on a poor connection produces a spinner that never resolves, teachers will stop using it. The suggestion request is an AI call and cannot be made offline, but the submission text and any previously-cached suggestion MUST be available offline. The UI must distinguish clearly between "no suggestion yet" (teacher hasn't requested one) and "request failed" (connectivity issue).

**6. Add-on-standalone and Full School-OS must be visually indistinguishable for the teacher.**
A teacher at an Add-on school should experience the same interface as a teacher at a Full School-OS school. The two identity paths (local student record vs. LTI context) are a backend distinction — the design must not expose it as a UI difference.

---

## 2. User journeys

### 2.1 Full School-OS — teacher grading a submission

1. Teacher opens the gradebook for a class and selects an assignment.
2. Teacher opens a specific student's submission to grade it.
3. Submission text is visible in the grading panel.
4. A clearly-labelled **"Ask Understanding Engine"** action appears if `work_kind` is `open_prose` and `submission_text` is non-empty.
5. Teacher taps/clicks the action. A loading state appears.
6. Suggestion returns: a plain-language judgement ("This student appears to have understood the core concept, with one specific gap"), a confidence level, and a quoted span from the submission as evidence.
7. Teacher reads the suggestion and the quote. Three buttons: **Accept**, **Edit**, **Discard**.
8. If **Accept**: suggestion moves to `approved` state. Teacher sees it as a confirmed input available alongside their own notes when generating the report-card comment.
9. If **Edit**: suggestion body becomes editable inline. Teacher edits. Saving the edit triggers the same approval flow as Accept.
10. If **Discard**: suggestion is removed from view. No trace reaches any parent surface.
11. Teacher returns to grading or continues to the report-writing screen.

### 2.2 Full School-OS — teacher writing a report comment, consulting an existing suggestion

1. Teacher opens the report-writing screen for a student.
2. If a suggestion for this student's open-prose submissions exists in `approved` state, it is shown as an optional input panel alongside the teacher's own notes field.
3. Teacher can read the suggestion and quote, and draw on them when composing their own notes.
4. Teacher writes their own free-text notes, generates the AI-drafted comment (R5), reviews, and approves the comment.
5. The suggestion itself never auto-fills the comment and never reaches the parent — only the teacher's own approved comment does.

### 2.3 Full School-OS — no suggestion available yet during report writing

1. Teacher opens report-writing screen for a student.
2. No approved suggestion exists for this student's submissions yet.
3. The panel shows a "No suggestion yet" empty state with an option to navigate to the gradebook to request one — or to proceed without it.
4. This is an explicit, honest empty state — not a loading spinner.

### 2.4 Add-on-standalone — teacher receiving an LTI launch ⚠ SPIKE PENDING

> This journey cannot be finalised until R7-00's spike confirms that a generic LTI 1.3 launch can carry submission text. The structural shape is documented below as a placeholder; every step involving submission context retrieval is provisional.

1. Teacher opens a student's submission in their host learning platform (Canvas, Moodle, Google Classroom, etc.).
2. If Escolent is registered as an LTI tool for that school, an **"Open in Escolent"** button or embedded frame appears within the host platform's UI.
3. Teacher triggers the launch. The host platform sends a signed LTI 1.3 JWT to Escolent.
4. Escolent verifies the JWT, resolves the teacher's identity via `lti_identity_bindings`, retrieves/constructs the submission context (⚠ SPIKE PENDING — exact retrieval mechanism unknown until spike), and performs the two-UPSERT transaction (R7-08).
5. The embed displays the Understanding Engine suggestion panel for the resolved submission.
6. Teacher actions (accept/edit/discard) follow the same flow as §2.1 steps 7–10.
7. Approval requires leaving the embed and completing in a full Escolent web session via deep link (R7-09) — a WhatsApp-style "tap to open full app" pattern.

---

## 3. Screen inventory

| Screen ID | Name | Surface | Tier | Status |
|---|---|---|---|---|
| UE-01 | Grading view — submission with suggestion panel | Web (Next.js) | Full School-OS only | Design this document |
| UE-02 | Report-writing view — suggestion input panel | Web (Next.js) | Full School-OS only | Design this document |
| UE-03 | Suggestion detail — three-action panel | Web (Next.js) | Full School-OS only (embedded in UE-01/02); Add-on via UE-07 | Design this document |
| UE-04 | Evidence failure state | Web (Next.js) | Full School-OS only (embedded in UE-01); Add-on via UE-07 | Design this document |
| UE-05 | Not-applicable state (wrong work_kind) | Web (Next.js) | Full School-OS only (embedded in UE-01); Add-on via UE-07 | Design this document |
| UE-06 | Not-applicable state (empty submission) | Web (Next.js) | Full School-OS only (embedded in UE-01); Add-on via UE-07 | Design this document |
| UE-07 | LTI embed — staff suggestion view | Web (embedded iframe) | Add-on, Full School-OS | ⚠ SPIKE PENDING — placeholder only |
| UE-08 | LTI identity binding flow | Web (Next.js) | Add-on, Full School-OS | Design this document |
| UE-09 | Free-tier upgrade prompt | Web (Next.js) | Free | Design this document |

---

## 4. Screen specifications

Each screen specification covers: purpose, all four required states (empty, loading, error, full), all interactive elements, all visible labels, and the data that drives each state. Internal implementation detail is noted where it affects design choices but is not duplicated from REQUIREMENTS.md.

---

### 4.1 Grading view — suggestion panel (Full School-OS)

**Screen ID:** UE-01
**Route:** `/gradebook/[classId]/assignments/[assignmentId]/submissions/[submissionId]`
**Who sees it:** Teacher, grading a specific student submission
**Tier gate:** Full School-OS only (this route presupposes a local gradebook/assignments hierarchy — Add-on-standalone teachers access the Understanding Engine via LTI launch into UE-07, not this route)

#### Layout

The grading view has two primary areas side by side (desktop) or stacked (mobile):
- **Left / top:** Student's submission text (read-only, scrollable)
- **Right / bottom:** Grading panel — score entry, grade label, and the Understanding Engine suggestion panel

The Understanding Engine suggestion panel sits within the grading panel. It is not a separate screen — it is a panel that expands/collapses within the grading view.

#### Trigger condition

The **"Ask Understanding Engine"** action is shown if and only if:
- `submission.work_kind` = `open_prose`, AND
- `submission.submission_text` is non-empty

If either condition is false, a non-actionable indicator is shown instead (see §4.5).

#### Four required states

**Empty — teacher has not yet requested a suggestion:**

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  See what this student's own        │
│  writing tells you about their      │
│  understanding.                     │
│                                     │
│  [Ask Understanding Engine]         │
└─────────────────────────────────────┘
```

- Label on button: "Ask Understanding Engine" — not "Generate", not "Analyse". The name is the product.
- No spinner, no progress bar in this state. The button is the entire affordance.
- Tooltip on hover: "Escolent will find a quoted passage from this student's work and tell you whether it shows genuine understanding or surface pattern-matching. You review it before anything changes."

**Loading — AI call in flight:**

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  Reading [Student name]'s work...   │
│  ○ ○ ○                              │
│                                     │
│  [Cancel]                           │
└─────────────────────────────────────┘
```

- Student's name (display label, not their full personal record) is shown to confirm it's the right student.
- Animated three-dot indicator. Not a progress bar (no duration estimate is possible).
- A Cancel button is always present during loading. Cancelling returns to Empty state.
- Loading must time out after 30 seconds maximum. If no response, transition to Error state automatically.

**Error — AI call failed or evidence check failed:**

Two distinct error cases with different messages:

*Network / generation failure:*

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  ⚠ Couldn't reach Escolent.         │
│  Check your connection and try      │
│  again.                             │
│                                     │
│  [Try again]  [Continue without]    │
└─────────────────────────────────────┘
```

*Evidence verification failure (R6-09/R6-10) — quoted span not found in submission:*

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  ⚠ Couldn't produce a verifiable    │
│  suggestion for this submission.    │
│  The engine couldn't find a         │
│  supporting passage in the text.    │
│                                     │
│  [Try again]  [Continue without]    │
└─────────────────────────────────────┘
```

Design note: these two error states look identical in structure but carry different copy. The evidence failure message must not say "AI error" — it says what actually happened. "Continue without" always returns to Empty state, not a previous step.

**Full — suggestion returned and shown:**

See §4.3 for the full suggestion detail design. The panel in UE-01 shows the compact version of UE-03 inline.

---

### 4.2 Report-writing view — suggestion input panel (Full School-OS)

**Screen ID:** UE-02
**Route:** `/report-cards/[termId]/[classId]/[studentId]`
**Who sees it:** Teacher, writing or reviewing a report comment for a specific student
**Tier gate:** Full School-OS only (report cards are a Full School-OS feature — R5's tier gate is Full School-OS; Add-on-standalone schools have no report-card feature)

#### Purpose

The report-writing view is where a teacher writes free-text notes and generates/reviews a report-card comment (R5). The Understanding Engine suggestion is an optional input alongside the teacher's own notes — it does not replace them and does not auto-populate the comment.

#### Layout

```
┌──────────────────────────────────────────────────────┐
│  Report comment — [Student name], [Subject], [Term]  │
├────────────────────────┬─────────────────────────────┤
│  Your notes            │  Understanding Engine        │
│  ─────────────────     │  ──────────────────────────  │
│  [Free text area]      │  [Suggestion panel — UE-03   │
│                        │   compact variant, if one    │
│                        │   exists in approved state]  │
│                        │                              │
│                        │  If no approved suggestion:  │
│                        │  "No suggestion yet.         │
│                        │   Go to gradebook to         │
│                        │   request one — or write     │
│                        │   your notes without it."    │
│                        │  [Open gradebook]            │
├────────────────────────┴─────────────────────────────┤
│  [Generate comment draft]    [Save notes]             │
└──────────────────────────────────────────────────────┘
```

#### Empty state — no approved suggestion exists

- Shows the "No suggestion yet" message with a link to the gradebook for that student.
- Does not show a spinner. Does not imply a suggestion is coming — that is a teacher-initiated action.
- Crucially: the absence of a suggestion must not block the teacher from writing their comment. The Understanding Engine is always optional.

#### Full state — an approved suggestion exists

- The compact suggestion panel (UE-03 compact) shows the judgement, confidence level, and the quoted span.
- The teacher can read it and draw on it when writing their notes.
- No "Accept/Edit/Discard" buttons here — those actions happen in the grading view (UE-01). In the report-writing view, the suggestion is read-only context.
- If the teacher wants to change the suggestion, a "Review in gradebook" link goes to UE-01.

#### Staleness warning

If the underlying submission text changed after the suggestion was approved (R6-14), the suggestion panel shows:

```
⚠ This suggestion may be outdated — the submission was edited after it was approved.
[Review in gradebook]
```

The suggestion remains visible but the warning is persistent and cannot be dismissed without visiting the gradebook.

---

### 4.3 Suggestion detail — three-state teacher action

**Screen ID:** UE-03
**Appears as:** Expanded panel within UE-01 (grading) or read-only compact panel within UE-02 (report-writing)

#### Full (expanded) variant — shown in UE-01

```
┌─────────────────────────────────────────────────────┐
│  Understanding Engine  ·  DRAFT                     │
│  ─────────────────────────────────────────────────  │
│                                                     │
│  Judgement                                          │
│  ┌───────────────────────────────────────────────┐  │
│  │ This student appears to understand the core   │  │
│  │ concept. Their explanation of [topic] is      │  │
│  │ accurate, though their reasoning about [X]    │  │
│  │ shows a gap worth addressing.                 │  │
│  └───────────────────────────────────────────────┘  │
│                                                     │
│  Evidence from their work                           │
│  ┌───────────────────────────────────────────────┐  │
│  │ "…[verbatim quoted span from submission]…"    │  │
│  └───────────────────────────────────────────────┘  │
│                                                     │
│  Confidence: Medium                                 │
│                                                     │
│  ─────────────────────────────────────────────────  │
│  [Accept]    [Edit]    [Discard]                    │
└─────────────────────────────────────────────────────┘
```

**"DRAFT" badge:** Always visible when the suggestion is in `draft` state. Removed when in `approved` state. This is the primary visual signal that the teacher's action is still required.

**Judgement copy:** Written in plain language. Never exposes the internal label (`genuine_understanding` / `surface_pattern_matching`). The copy must read as a colleague's observation, not a model output. The engineer writing the prompt should produce this language directly in the prompt; the design specifies the container, not the exact wording.

**Evidence block:** The quoted span is always shown in quotation marks, indented, in a visually distinct container. The source is implicit (it is always from this student's submission) — no "Source:" label needed. The quote must be verbatim (R6-09); the backend verifies this before showing it.

**Confidence level:** Shown as a plain label — Low / Medium / High. Not a percentage, not a progress bar. The label is the full content. No tooltip or explanation needed in v1.

**Three-action bar:**
- **Accept** — moves suggestion to `approved` state. Button is primary (filled). Label: "Accept".
- **Edit** — opens an inline edit mode (see below). Button is secondary (outlined). Label: "Edit".
- **Discard** — removes the suggestion. Button is tertiary (text-only, destructive color). Label: "Discard". Requires a single confirmation click ("Discard this suggestion?") before executing.

#### Edit mode

When a teacher clicks Edit, the judgement text becomes an editable textarea in place. The evidence block and confidence label remain visible but non-editable — the teacher edits their interpretation of the evidence, not the evidence itself.

```
┌─────────────────────────────────────────────────────┐
│  Understanding Engine  ·  DRAFT  ·  Editing         │
│  ─────────────────────────────────────────────────  │
│                                                     │
│  Your edited judgement                              │
│  ┌───────────────────────────────────────────────┐  │
│  │ [Editable textarea — pre-filled with          │  │
│  │  original judgement text]                     │  │
│  └───────────────────────────────────────────────┘  │
│                                                     │
│  Evidence from their work (read-only)               │
│  ┌───────────────────────────────────────────────┐  │
│  │ "…[verbatim quoted span]…"                    │  │
│  └───────────────────────────────────────────────┘  │
│                                                     │
│  ─────────────────────────────────────────────────  │
│  [Save edit & accept]    [Cancel edit]              │
└─────────────────────────────────────────────────────┘
```

"Save edit & accept" applies the edited text and moves the suggestion to `approved` state in one action. "Cancel edit" returns to the three-action view without changes.

#### Compact (read-only) variant — shown in UE-02

```
┌─────────────────────────────────────────────────────┐
│  Understanding Engine  ·  APPROVED                  │
│  "…[quoted span]…"                                  │
│  [Student's grasp of the topic appears solid —      │
│   one gap noted around X.]                          │
│  [Review in gradebook →]                            │
└─────────────────────────────────────────────────────┘
```

The compact variant shows: badge (`APPROVED`), the quoted span, a one-line summary of the judgement (truncated at ~120 characters with "…" if longer), and a link to the full view in the gradebook.

---

### 4.4 Evidence verification failure state

**Screen ID:** UE-04
**Appears:** In place of the suggestion panel when R6-09/R6-10's evidence check fails

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  ⚠ Couldn't produce a verifiable    │
│  suggestion.                        │
│                                     │
│  Escolent found a judgement but     │
│  couldn't locate the supporting     │
│  passage in this student's work.    │
│  This can happen with very short    │
│  submissions.                       │
│                                     │
│  [Try again]  [Continue without]    │
└─────────────────────────────────────┘
```

Design note: "Try again" makes a fresh AI call. "Continue without" collapses the panel to Empty state. The error copy must be honest without being technical — "couldn't locate the supporting passage" is accurate (the verbatim-span check failed) without mentioning model internals.

---

### 4.5 Not-applicable states (wrong work_kind, empty text)

**Screen ID:** UE-05 (wrong work_kind) / UE-06 (empty submission)

These states replace the "Ask Understanding Engine" action entirely. They are not errors — they are honest representations of what the feature can and cannot do.

**Wrong work_kind (UE-05):**

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  Not available for this             │
│  submission type.                   │
│                                     │
│  Understanding Engine works with    │
│  written text responses. This       │
│  submission is [work_kind label].   │
└─────────────────────────────────────┘
```

`work_kind` label mapping (shown to teacher):
- `multiple_choice` → "a multiple-choice question"
- `code` → "a code submission"
- `image` → "an image submission"
- `other` → "a type Escolent can't analyse yet"

**Empty submission (UE-06):**

```
┌─────────────────────────────────────┐
│  Understanding Engine               │
│  ─────────────────────────────────  │
│  Nothing to analyse yet.            │
│                                     │
│  The student hasn't submitted a     │
│  written answer for this            │
│  assignment.                        │
└─────────────────────────────────────┘
```

Neither state shows a spinner, a retry button, or any implication that the feature will become available if the teacher waits.

---

### 4.6 LTI embed — staff view ⚠ SPIKE PENDING

**Screen ID:** UE-07
**Status: PLACEHOLDER ONLY — do not design or build until R7-00's spike returns a positive result.**

The spike must confirm: "Does a generic LTI 1.3 launch from Canvas / Google Classroom / Moodle carry enough context to retrieve the actual text of a student's submission without bespoke per-platform API work?"

**If the spike returns positive:** The embed is a minimal, iframe-renderable version of UE-03 (suggestion detail), with:
- The same four states (empty, loading, error, full)
- No approval action within the iframe — approval always deep-links to the full Escolent web session (R7-09)
- An explicit "Approve in Escolent →" button replacing the three-action bar, linking to the full grading view
- The same "DRAFT" / "APPROVED" badge
- No navigation, no header, no Escolent branding beyond the suggestion panel itself — the host platform provides the chrome

**If the spike returns negative:** The LTI surface is not built. This section is removed from the design document and R7 requirements are paused pending re-scoping.

**Structural placeholder for the embed layout (do not implement):**

```
┌─────────────────────────────────────┐  ← iframe boundary
│  [DRAFT]                            │
│                                     │
│  [Judgement text]                   │
│                                     │
│  "[Quoted evidence]"                │
│                                     │
│  Confidence: [level]                │
│                                     │
│  [Approve in Escolent →]            │
└─────────────────────────────────────┘
```

---

### 4.7 LTI identity binding flow

**Screen ID:** UE-08
**Route:** `/settings/integrations/lti/bind`
**Who sees it:** A staff member who has an Escolent account and wants to connect their host-platform identity to it
**Tier gate:** Add-on and above; also Full School-OS

This flow is initiated from within Escolent's own authenticated web session — never from an LTI launch itself (R7-12).

#### Steps

**Step 1 — Entry point**

In the user's account settings under "Integrations":

```
┌─────────────────────────────────────────────────────┐
│  Connect your learning platform account             │
│  ─────────────────────────────────────────────────  │
│  Link your [Platform name] identity so Escolent     │
│  can recognise you when you launch it from inside   │
│  [Platform name].                                   │
│                                                     │
│  Your school's IT administrator must have           │
│  registered Escolent as a tool in [Platform name]   │
│  before this will work.                             │
│                                                     │
│  [Connect →]                                        │
└─────────────────────────────────────────────────────┘
```

**Step 2 — Instruction screen**

```
┌─────────────────────────────────────────────────────┐
│  How to connect                                     │
│  ─────────────────────────────────────────────────  │
│  1. Go to [Platform name] and open any assignment.  │
│  2. Click the "Open in Escolent" button.            │
│  3. You'll be brought back here automatically       │
│     to confirm the connection.                      │
│                                                     │
│  Waiting for a launch from [Platform name]...       │
│  ○ ○ ○                                              │
│                                                     │
│  [Cancel]                                           │
└─────────────────────────────────────────────────────┘
```

The session waits for an inbound LTI launch carrying the user's `sub` claim. Once received and verified, the binding is created (R7-13) and the user is shown Step 3.

**Step 3 — Confirmation**

```
┌─────────────────────────────────────────────────────┐
│  ✓ Connected                                        │
│  ─────────────────────────────────────────────────  │
│  Your [Platform name] account is now linked to      │
│  your Escolent account.                             │
│                                                     │
│  From now on, launching Escolent from inside        │
│  [Platform name] will open directly — no            │
│  separate login needed.                             │
│                                                     │
│  [Done]                                             │
└─────────────────────────────────────────────────────┘
```

**Error state — binding already exists (R7-14):**

```
┌─────────────────────────────────────────────────────┐
│  Already connected                                  │
│  ─────────────────────────────────────────────────  │
│  This [Platform name] account is already linked     │
│  to an Escolent account.                            │
│                                                     │
│  If you need to change which account it's           │
│  linked to, contact your school's administrator.    │
│                                                     │
│  [Done]                                             │
└─────────────────────────────────────────────────────┘
```

---

### 4.8 Free-tier upgrade prompt

**Screen ID:** UE-09
**Who sees it:** A user signed up on the Free tier who attempts to access any Understanding Engine feature (or any Full School-OS feature)
**Trigger:** Any attempt to navigate to UE-01 through UE-08 without an active Add-on or Full School-OS subscription

```
┌─────────────────────────────────────────────────────┐
│  This feature needs a subscription                  │
│  ─────────────────────────────────────────────────  │
│  Understanding Engine is part of Escolent's         │
│  Add-on and Full School-OS tiers.                   │
│                                                     │
│  [Feature name] helps teachers see what a           │
│  student's own written work reveals about their     │
│  understanding — backed by a quoted passage         │
│  from their submission, not just a grade.           │
│                                                     │
│  ┌─────────────────┐  ┌─────────────────────────┐  │
│  │  Add-on          │  │  Full School-OS          │  │
│  │  ~$8–10/student  │  │  ~$15–20/student/yr      │  │
│  │  /year           │  │                          │  │
│  │                  │  │  Everything in Add-on,   │  │
│  │  Understanding   │  │  plus SIS, Attendance,   │  │
│  │  Engine + LTI +  │  │  Gradebook, Report       │  │
│  │  WhatsApp        │  │  Cards, and more.        │  │
│  │                  │  │                          │  │
│  │  [Learn more]    │  │  [Learn more]            │  │
│  └─────────────────┘  └─────────────────────────┘  │
│                                                     │
│  [Contact us about a subscription]                  │
│                                                     │
│  [← Go back]                                        │
└─────────────────────────────────────────────────────┘
```

Design notes:
- This is a wall, not a teaser. There is no partial-feature preview, no demo mode. The Free tier is a sign-up wedge, not a product experience.
- The copy for each tier is short and honest. No feature lists beyond what's needed to distinguish the two tiers.
- "Contact us" links to a form or email — no in-app purchase flow in v1.
- "Go back" returns the user to wherever they came from (never drops them on a dead end).

---

## 5. State machines

### 5.1 Understanding Engine suggestion lifecycle

```
not_requested
    │
    │  Teacher clicks "Ask Understanding Engine"
    ▼
loading
    │                       │
    │  Success              │  Failure (network / evidence check)
    ▼                       ▼
draft ─────────────────► error
    │         Teacher        │
    │         retries        │  Teacher clicks "Continue without"
    │         ◄──────────────┘
    │
    │  Teacher clicks Accept or Save edit
    ▼
approved
    │
    │  Submission text changes (R6-14)
    ▼
draft (stale flag set — shows staleness warning in UE-02)

approved
    │
    │  Teacher discards
    ▼
discarded (not shown in any UI, not sent to any parent surface)
```

**Approval race guard (R5-06/R5-07 applied to R6):**
When a teacher clicks Accept, the request includes a hash of the suggestion body they were viewing. If the body has changed since the screen was opened, the approval is rejected with:

```
This suggestion changed while you were reviewing it. Please review the updated version before accepting.
```

The screen refreshes to show the current version.

---

### 5.2 LTI session lifecycle ⚠ SPIKE PENDING

```
launch_received
    │
    │  JWT verification (R7-01)
    ├── fail → 401, show "Your school's LTI registration may be misconfigured"
    │
    │  Staff identity resolution (R7-02)
    ├── no binding → show UE-08 binding prompt
    │
    │  Submission context retrieval (R7-08) — MECHANISM PENDING SPIKE
    ├── context unavailable → UE-07 "submission context unavailable" state
    │
    ▼
session_active → display UE-07 with suggestion panel
    │
    │  Teacher clicks "Approve in Escolent →"
    ▼
deep_link → full Escolent web session at UE-01/UE-03
```

---

## 6. Component library notes

These are implementation notes for the engineer, not design decisions.

**SuggestionPanel component** — reusable across UE-01 (expanded) and UE-02 (compact). Props: `suggestion: AISuggestion | null`, `mode: 'expanded' | 'compact'`, `onAccept`, `onEdit`, `onDiscard`, `isStale: boolean`. The component is responsible for rendering all four states (empty, loading, error, full) based on `suggestion` being null vs. populated vs. a loading sentinel.

**DraftBadge component** — the "DRAFT" / "APPROVED" / "STALE" badge. Never absent from a suggestion view — if the state is unclear, default to DRAFT. Color: DRAFT = amber, APPROVED = green, STALE = amber with warning icon.

**EvidenceQuote component** — renders the verbatim quoted span. Receives the span and the full submission text. Verifies client-side that the span appears in the text (belt-and-suspenders alongside the backend check at R6-09). If not found, renders an error state rather than the quote. Must never render if `span` is null or empty.

**ThreeActionBar component** — the Accept / Edit / Discard row. Always renders all three actions. Never renders a subset. Discard requires a single confirmation step inline (not a modal) before executing.

---

## 7. Accessibility requirements

- All four states of every panel (empty, loading, error, full) must have appropriate ARIA live region announcements so screen reader users know when the state changes — particularly the loading → full transition.
- The three-action bar buttons (Accept, Edit, Discard) must be keyboard navigable in tab order: Accept first, Edit second, Discard last.
- The "DRAFT" / "APPROVED" / "STALE" badge must not rely on color alone to convey status — the label text is always present.
- Evidence quotes must be marked with `<blockquote>` or equivalent semantic element, not just visually styled as quotes.
- The edit textarea in edit mode must receive focus automatically when edit mode is entered.
- The LTI embed (UE-07) must be operable by keyboard alone within the iframe — a teacher who uses keyboard navigation in their host platform must be able to reach the "Approve in Escolent →" button without a mouse.
- Full WCAG 2.1 AA validation requires manual testing with assistive technologies — these specifications describe the design intent; compliance is confirmed only through real testing.

---

## 8. Design open questions

These are questions this document cannot answer from design judgment alone. They require either a product decision or a real user conversation before the relevant screen is finalised.

| # | Question | Affects | Who resolves |
|---|---|---|---|
| 1 | What is the exact copy for the judgement in the suggestion panel? The design specifies the container and the constraint (plain language, no internal labels, backed by evidence). The engineer writing the prompt produces the actual text — but a designer should review at least 10 real examples before the eval harness is locked (R6-20). | UE-03 judgement copy | product-designer + fullstack-ai-engineer joint review |
| 2 | ~~What is the "Platform name" placeholder in UE-08? In v1 LTI registration is manual and per-school, so the platform name is known at registration time. The binding flow needs to pull this from `lti_registrations.platform_name` — does that field exist, and if not, needs adding.~~ **RESOLVED:** `platform_name text` added to `lti_registrations` in REQUIREMENTS.md §16.2 Area 7. UE-08 reads this field for its copy. | ~~fullstack-ai-engineer confirms schema~~ | Closed |
| 3 | Does the suggestion panel appear in the teacher mobile app (React Native / Expo) in v1, or web only? The gradebook is currently web. If teachers grade on mobile, the panel needs a mobile-first layout. | UE-01 layout | Architect decides |
| 4 | ~~What happens if a teacher requests a suggestion for a student with multiple open-prose submissions for the same assignment (e.g. a resubmission)? Does the engine analyse the most recent, or does it show a picker?~~ **RESOLVED — no gap:** `submissions` is one row per student+assignment pairing (REQUIREMENTS.md §16.2 Area 3). A resubmission overwrites `submission_text` on that same row, triggering R6-13's cache invalidation. The engine always works against the current content of the single row. No picker needed, no R6 addendum needed. | N/A | Closed |
| 5 | ⚠ SPIKE PENDING: If the LTI spike returns negative, what replaces the Add-on's primary value proposition? The Understanding Engine web/app flow (this document) still ships, but the "live inside your existing LMS" hook is gone. This is a product question, not a design one. | Entire LTI section | Architect after spike result |

---

*End of document — Escolent DESIGN.md v1.0 — 7 August 2026*
*Understanding Engine web/app flow: design authorised. LTI embed (UE-07): spike pending, placeholders only.*
