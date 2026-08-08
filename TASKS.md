# Escolent — Implementation Tasks: Understanding Engine

**Status:** v1.0 — active build reference
**Last updated:** 7 August 2026
**Owner:** technical co-founder
**Primary audience:** fullstack-ai-engineer (implements), product-designer (parallel UI work)

---

## How to read this document

Tasks are sequenced by dependency, not by calendar. A task marked **BLOCKED** cannot start until its listed prerequisite is resolved. A task marked **PARALLEL** can be worked simultaneously with other parallel tasks in the same slice. Every task that produces a database change includes the migration requirement explicitly — nothing schema-altering is buried inside an application task.

Each task references the requirement IDs it satisfies from REQUIREMENTS.md and the screen IDs it enables from DESIGN.md.

**Definition of Done** for every task in this document (from REQUIREMENTS.md §17.1):
a spec stating what is OUT of scope; design covering all four UI states; tests on every path touching a grade, mark, or student record; RLS enabled+forced on every new table; every AI call through the gateway and logged with cost arithmetic stated; staff-reviewer has attacked it; Architect has used it as a real user; Architect can explain it with Claude closed; decisions worth keeping are in DECISIONS.md.

---

## Scope of this document

**In scope:** Understanding Engine (R6) — the confirmed current build.
**Spike in parallel:** LTI (R7) spike only — R7-00's time-boxed question. No LTI implementation tasks are in this document until the spike returns positive.
**Not in scope:** WhatsApp (R8), Parent portal (R9), Admissions (R10), Fee tracking (R11), LMS-lite (R12).

---

## Slices overview

| Slice | Name | Tasks | Dependency |
|---|---|---|---|
| 0 | Schema prerequisites | T-00 to T-02 | None — starts first |
| 1 | Core generation + evidence integrity + ai_content creation | T-03 to T-08 | Slice 0 complete |
| 2 | Caching and staleness | T-09 to T-11 | Slice 1 complete |
| 3 | Approval gate + teacher UI | T-12 to T-16, T-23, T-24 | Slice 1 complete (parallel with Slice 2) — **T-23/T-24 are the exception: independent of every other task in this document, ✅ already built** |
| 4 | Evaluation harness | T-17 to T-19 | Slice 1 complete (parallel with Slices 2–3) |
| 5 | Cost tracking and AI gateway integration | T-19 to T-20 | Slice 0 complete (parallel with Slice 1) |
| 6 | LTI spike (time-boxed) | T-22 | Independent — run in parallel with Slices 1–5 |

---

## Slice 0 — Schema prerequisites

These tasks must be complete before any Understanding Engine code is written. They are the gating dependencies stated in REQUIREMENTS.md §17.2.

---

### T-00: Add `submission_text` and `work_kind` to `submissions`

**Status:** Not started — first task, blocks everything in Slices 1–5
**Requirement refs:** R6 schema prerequisites (REQUIREMENTS.md §8, §6.3 gap table)
**Design refs:** UE-01 trigger condition, UE-05, UE-06

**What to build:**
Write a database migration that adds two columns to the `submissions` table:

1. `submission_text text` — nullable. The student's actual written answer to an open-ended question. Null for submissions that have no written text (file uploads, multiple-choice, synced-without-text from Classroom).

2. `work_kind text NOT NULL DEFAULT 'other'` — a discriminator indicating the type of work. Allowed values: `open_prose`, `multiple_choice`, `code`, `image`, `other`. Default is `other` so existing rows are safe without backfilling.

**Constraints:**
- Add a `CHECK` constraint on `work_kind` to enforce the allowed value set.
- RLS on `submissions` must already cover these columns — no new policy needed, but the RLS check (NFR-SEC-06) must be re-run after the migration to confirm coverage.
- The migration must be reversible: the down migration removes both columns cleanly.

**Out of scope:** populating these fields for existing rows (existing submissions remain `work_kind = 'other'`, `submission_text = NULL`); any application code that writes to these fields (that is T-03 and T-06).

**Definition of Done:** Migration applied to dev; existing submission rows unaffected; RLS coverage check passes; migration is reversible; the two columns exist and are queryable.

---

### T-01: Add `submission_text_hash` to `submissions` (computed column)

**Status:** Not started — depends on T-00
**Requirement refs:** R6-11 (cache key for Full School-OS path)
**Design refs:** UE-01 caching behaviour

**What to build:**
Add a `submission_text_hash text` column to `submissions`. This is the SHA-256 hash of `submission_text`, used as the cache key for Understanding Engine suggestions on the Full School-OS path (R6-11).

Options:
- A Postgres generated column: `submission_text_hash text GENERATED ALWAYS AS (encode(sha256(submission_text::bytea), 'hex')) STORED` — computed automatically by Postgres on every write, never set by application code.
- Or a trigger that computes and stores it on insert/update.

The generated-column approach is preferred — it eliminates the risk of the hash drifting out of sync with the text through application bugs.

**Constraint:** When `submission_text` is NULL, `submission_text_hash` MUST also be NULL — not a hash of an empty string.

**Out of scope:** the `lti_submission_contexts.submission_text_hash` column — that belongs to the LTI tables and is only needed once the LTI spike (T-22) returns positive.

**Definition of Done:** Column exists; hash is correct for a known test value; NULL input produces NULL hash; existing rows with NULL `submission_text` have NULL hash; RLS coverage check still passes.

---

### T-02: Create `lti_submission_contexts` table and add `lti_submission_context_id` FK to `submissions`

**Status:** Not started — depends on T-00. This is the schema change that enables the Add-on-standalone identity path (REQUIREMENTS.md §1.5).
**Requirement refs:** §16.2 Area 7 (`lti_submission_contexts` full specification), §16.2 Area 3 (`submissions` dual identity path), R6-15 (entity resolution), NFR-SEC-05 (nullable FK constraint)
**Design refs:** UE-07 (LTI embed — spike pending, but the schema is needed regardless of spike outcome)

**What to build:**
Two migrations (or one combined migration):

**Part A — Create `lti_submission_contexts` in full.**
The complete schema is already specified in REQUIREMENTS.md §16.2 Area 7. Build it now rather than a stub — the LTI spike gates whether any LTI *code* ever writes to this table, not what the table looks like. An unnecessary `ALTER TABLE` later is more disruptive than a complete `CREATE TABLE` now.

Required columns and constraints:
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `school_id uuid NOT NULL REFERENCES schools(id)` — RLS anchor
- `lti_registration_id uuid NOT NULL REFERENCES lti_registrations(id)`
- `lti_user_id text NOT NULL` — the student's `sub` claim from the host platform; opaque, never a name
- `lti_assignment_ref text NOT NULL` — stable scalar text identifier for the assignment (e.g. `resourceLinkId`); plain text, not JSON
- `display_label text` — nullable human-readable label for the teacher UI
- `submission_text text` — nullable; the student's written answer
- `submission_text_hash text GENERATED ALWAYS AS (encode(sha256(submission_text::bytea), 'hex')) STORED` — same generated-column pattern as T-01; NULL when `submission_text` is NULL
- `work_kind text NOT NULL DEFAULT 'other'` — same CHECK constraint as T-00
- `assignment_context jsonb` — nullable auxiliary payload; NOT part of the unique key
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- `UNIQUE (lti_registration_id, lti_user_id, lti_assignment_ref)` — the natural deduplication key (plain scalars only; no JSON in the constraint)

RLS: enable and force in the same statement. Policy: staff and admin members of the owning school may read; only the trusted backend service role may insert/update (LTI launch handler). Parent-role users: no access.

**Part B — Add `lti_submission_context_id` FK to `submissions`.**
- `lti_submission_context_id uuid REFERENCES lti_submission_contexts(id)` — nullable
- `CHECK (num_nonnulls(student_id, lti_submission_context_id) = 1)` — exactly one identity source must be non-null at all times
- The composite FK on `(student_id, school_id)` applies only when `student_id IS NOT NULL` — standard nullable-FK behaviour; document this explicitly in the migration comment

**Out of scope:** Populating any `lti_submission_contexts` rows or `lti_submission_context_id` values — that belongs to the LTI build post-spike. All existing `submissions` rows satisfy the CHECK constraint because they have `student_id` populated and `lti_submission_context_id` NULL.

**Note on `lti_registrations`:** This table must exist before Part A's FK can be added. If it does not yet exist in the codebase, create it with the columns specified in REQUIREMENTS.md §16.2 Area 7: platform issuer URL, JWKS endpoint, client_id, school_id, `platform_name text`, registered_at. It is safe to create now — the LTI spike gates whether a school ever *uses* it, not whether the table exists.

**Definition of Done:** Both tables created with correct columns and constraints; `UNIQUE (lti_registration_id, lti_user_id, lti_assignment_ref)` verified by attempting a duplicate insert (must fail); CHECK constraint on `submissions` verified (insert with both null fails, insert with both non-null fails, insert with exactly one non-null succeeds); RLS coverage check passes on both tables; migration reversible.

---

## Slice 1 — Core generation, evidence integrity, and ai_content creation

These tasks build the Understanding Engine's core: the prompt, AI call, output structure, evidence verification, and the `ai_content` row that anchors everything downstream. Slice 0 must be complete first. **T-08 (formerly T-11) is included here because T-07's integration test — and Slices 2 and 3 — all depend on `ai_content` rows existing.**

---

### T-03: Write the `understanding_engine` prompt and register it in `prompts`

**Status:** Not started — depends on Slice 0
**Requirement refs:** R6-01 to R6-05, NFR-AI-04 (prompts in database, not hardcoded), R5-12 (prompt versioning pattern)
**Design refs:** UE-03 (judgement copy guidance)

**What to build:**
Write the initial Understanding Engine prompt and insert it into the `prompts` table with a versioned key (e.g. `understanding_engine_v1`).

The prompt must instruct the model to:
1. Read the student's open-prose submission text (provided as input).
2. Produce a plain-language judgement of whether the response shows genuine understanding or surface pattern-matching.
3. Produce a confidence level: Low, Medium, or High.
4. Produce at least one verbatim quoted span from the submission as evidence — the exact text, copied character-for-character, not paraphrased.
5. Return the output in a structured format the application can parse deterministically (JSON with fields: `judgement: string`, `confidence: 'low' | 'medium' | 'high'`, `evidence_spans: string[]`).

**Constraints:**
- The prompt MUST NOT instruct the model to use the internal labels `genuine_understanding` or `surface_pattern_matching` in its output — these are the system's internal classification concepts. The judgement must read as a teacher-facing observation, not a model category label (R6-18, NFR-AI-06).
- The prompt MUST specify that the quoted span(s) must appear verbatim in the input text — the model is instructed to copy, not paraphrase.
- Prompt is stored in the `prompts` table, not hardcoded. Follows the same versioning pattern as the report-card prompt (R5-12).
- Use Haiku (or equivalent cheapest tier) by default. If quality is insufficient after evaluation (T-16), escalate to a more capable model with explicit justification.

**Cost arithmetic to state before this task is Done:**
- Estimated input tokens per call (submission text + prompt): [to be measured against real examples in T-16]
- Estimated cost per call at Haiku pricing: [to be calculated]
- Expected calls per student per year: typically 1–3 (one per graded open-prose assignment, teacher-initiated only)
- Estimated annual AI cost contribution per student: [must be stated and must fit within the $2/student/year all-in budget — NFR-COST-02]

**Out of scope:** The evaluation harness (T-16 to T-18). The prompt is considered draft until the harness runs.

**Definition of Done:** Prompt inserted in `prompts` table with a versioned key; structured output format documented; cost arithmetic stated; prompt reviewed by Architect before the harness runs.

---

### T-04: Build the `ai.run('understanding_engine', input)` gateway handler

**Status:** Not started — depends on T-03
**Requirement refs:** R6-01 to R6-05, NFR-AI-03 (gateway), NFR-COST-03 (logging), R6-22 to R6-23
**Design refs:** UE-01 loading state

**What to build:**
Add a `understanding_engine` task handler inside the AI gateway (`ai.run(task, input)`). No code outside the gateway may call the AI provider SDK directly for this feature (NFR-AI-03, enforced by lint rule).

The handler receives:

```typescript
{
  submission_id: string,         // UUID of the submissions row
  submission_text: string,       // the text to analyse
  school_id: string,             // for cost logging and RLS scoping
}
```

The handler must:
1. Look up the current `understanding_engine_v*` prompt from the `prompts` table (latest active version for this school, falling back to global default).
2. Call the model with the prompt and `submission_text`.
3. Parse the structured JSON output.
4. Log the call to `ai_generations` with: model name, input tokens, output tokens, cost USD, latency ms, school_id, task name `'understanding_engine'`, `human_corrected: false` initially.
5. **Critically — for logging only:** store a SHA-256 hash of the raw input+output, NOT the raw text itself (R6-23). The sensitive submission content must not be in the call log.
6. Return the parsed output to the caller.

**Error handling:** If the model call fails (timeout, API error, rate limit), the handler must throw a typed error that the calling layer can distinguish from an evidence-verification failure. These are two different error states with different UI copy (DESIGN.md §4.1 error states).

**Out of scope:** Evidence verification (T-05), caching (T-08), the `ai_content` row creation (T-11).

**Definition of Done:** Handler added to gateway; lint rule still passes (no direct SDK import outside gateway); call logged on every invocation; cost arithmetic confirmed against real token counts; no raw submission text in the call log.

---

### T-05: Build evidence verification — verbatim span check

**Status:** Not started — depends on T-04
**Requirement refs:** R6-09, R6-10
**Design refs:** UE-04 (evidence failure state)

**What to build:**
After the model returns `evidence_spans`, perform a deterministic, server-side check: every span in `evidence_spans` must appear verbatim (as a substring) in the actual `submission_text` from the database row — not the text that was passed to the model, but the row's current value at the moment of the check.

This distinction matters: if the submission was edited between when the gateway call was initiated and when the result comes back, the check uses the current stored value. If the stored value has changed, the check will fail — which is correct behaviour (the evidence is from a different version of the text).

**Implementation:**

```typescript
function verifyEvidence(
  spans: string[],
  submissionText: string
): { valid: boolean; failedSpans: string[] }
```

Every span must be present as a case-sensitive substring. Return `valid: false` with the list of failing spans if any fail. This result is checked before the suggestion is stored or shown.

**On failure:** throw an `EvidenceVerificationError` (distinct from a model/network error). The calling layer translates this to UE-04's copy — not a generic error.

**Out of scope:** Fuzzy matching, normalisation, case-insensitive matching. The requirement is verbatim (R6-09). If that is too strict for some prompt outputs, the fix is to improve the prompt in T-03, not to loosen the check here.

**Definition of Done:** Function exists with unit tests covering: all spans present (pass), one span missing (fail with that span listed), empty spans array (fail — no evidence is not valid evidence), null submission text (fail). Evidence failure produces the distinct error type, not a generic one.

---

### T-06: Build the submission-text write path

**Status:** Not started — depends on Slice 0 (T-00)
**Requirement refs:** R4-04 (submission lifecycle), R6-13 (cache invalidation on edit)
**Design refs:** UE-01 (submission text visible in grading view)

**What to build:**
Update the existing submission create/update API routes to:
1. Accept and store `submission_text` when provided.
2. Set `work_kind` on create, using the following rules:
   - If the submission is manually entered by a teacher in Escolent: `work_kind` MUST be explicitly set by the teacher at entry time. The create endpoint MUST accept a `work_kind` field. The default `'other'` from the schema is the database-level safety net — the application layer MUST NOT silently default to `open_prose`, because `open_prose` is the exact trigger condition for showing "Ask Understanding Engine" and an incorrect default would surface the feature on submissions that were never open-ended written work. In v1, present the teacher with a simple selector (e.g. "Written answer", "Multiple choice", "Other") when entering a submission manually. Map "Written answer" → `open_prose`.
   - If the submission is synced from Google Classroom (LMS-lite, R12, not yet built): set `work_kind` based on the Classroom submission type when that signal is available. Until R12 ships, synced submissions receive `work_kind = 'other'` — they will not trigger the Understanding Engine, which is correct and safe.
   - If `work_kind` is not provided in the request (e.g. legacy code path, migration-agent imports): default to `'other'`, not `'open_prose'`.
3. On any update to `submission_text`: if a cached Understanding Engine suggestion exists for this submission, invalidate it (R6-13). Invalidation means: if the suggestion is in `draft` state, delete the cache entry. If in `approved` state, revert it to `draft` and set a `stale` flag (R6-14).

**Constraint:** `submission_text_hash` is a generated column (T-01) — the application must not attempt to write it directly. The hash updates automatically on any `submission_text` write.

**Out of scope:** The teacher UI for entering submission text — that is T-14. This task is the API layer only.

**Definition of Done:** API accepts `submission_text`; `work_kind` set correctly; `submission_text_hash` updates automatically; updating text invalidates any existing draft suggestion; updating text reverts an approved suggestion to draft+stale; tests cover all three cases (no suggestion, draft suggestion, approved suggestion).

---

### T-07: Build the `POST /api/suggestions` endpoint

**Status:** Not started — depends on T-04, T-05. Coordinate with T-08 (now in Slice 1 — see below) for ai_content row creation; T-07 and T-08 are sequenced T-07 first, T-08 immediately after.
**Requirement refs:** R6-04 (teacher-initiated, not automatic), R6-11 (cache check first), R6-15 (entity resolution — both paths), R6-16 (resolution failure)
**Design refs:** UE-01 (empty → loading → full/error flow)

**What to build:**
A `POST /api/suggestions` endpoint (or equivalent — adapt to the existing Next.js API route pattern) that:

1. Receives `{ submission_id: string }`.
2. Resolves the submission row and verifies the calling teacher has access to it (RLS will enforce this — the query itself is the auth check).
3. Determines the identity path:
   - Full School-OS: `submission.student_id` is non-null → identity is the local student record.
   - Add-on-standalone: `submission.lti_submission_context_id` is non-null → identity is the LTI context row. (This path will not be reachable until the LTI build, but the code must not assume `student_id` is always non-null.)
4. Checks the cache (T-09 — if not yet built, skip and always call the model; T-09 is in Slice 2 which runs after Slice 1).
5. If no cache hit: calls `ai.run('understanding_engine', ...)` (T-04), runs evidence verification (T-05), stores the result as a new `ai_content` row in `draft` state (T-08 — next task in this slice), and returns it.
6. If entity resolution fails (no student_id and no lti_submission_context_id): returns a typed error — do not proceed (R6-16).

**Out of scope:** The approval action (T-13), cache storage (T-09). If T-09 is not yet built, this endpoint simply always calls the model.

**Definition of Done:** Endpoint exists; RLS check passes (a teacher from a different school cannot retrieve a suggestion for another school's submission); both identity paths handled; entity resolution failure returns a clear error; integration test covering a successful round-trip from submission text to suggestion (requires T-08 to be complete — this Definition of Done is the combined gate for T-07 + T-08).

---

---

### T-08: Create `ai_content` rows for Understanding Engine suggestions

**Status:** Not started — depends on T-04, T-05. Must be complete before T-07's integration test can pass, and before Slices 2 and 3 begin.
**Requirement refs:** R6-17, R5-01 to R5-05 (state machine applied to R6 via R6-17), NFR-AI-01, NFR-AI-02
**Design refs:** UE-03 DRAFT badge, DESIGN.md §5.1 state machine

**What to build:**
When the gateway returns a valid, evidence-verified suggestion, create a row in `ai_content` with:

- `status: 'draft'` — always, never `approved` or `published` on creation (NFR-AI-01)
- `content_body`: the judgement text
- `confidence`: low/medium/high
- `evidence_spans`: JSON array of the verified quoted spans
- `stale: false`
- `submission_id`: FK to the submissions row
- `school_id`: FK for RLS
- `prompt_version_id`: FK to the prompts row used
- `generation_id`: FK to the ai_generations log row (T-04)
- `content_hash`: SHA-256 of `content_body` (used by the race guard in T-11)

The `draft → approved → published` state machine is enforced by the same database trigger that governs report-card comments (R6-17). Verify the existing trigger covers the `ai_content` table for this new content type — if not, extend it.

**RLS:** The `ai_content` table must have an RLS policy restricting read access to staff members of the owning school. A parent-role user must never read an `ai_content` row for an Understanding Engine suggestion — even in `published` state — because internal judgement labels must not reach a parent (R6-18, NFR-AI-06). The parent portal (R9) only ever shows the teacher's own published comment, not the raw `ai_content` that informed it.

**Out of scope:** The approval action (T-13), the discard action (T-14).

**Definition of Done:** `ai_content` rows created in `draft` state; state machine trigger covers this content type; RLS policy prevents parent-role reads; `content_hash` stored correctly; FK to `generation_id` valid; test confirms a guardian cannot read an Understanding Engine suggestion through any real query path.

---

## Slice 2 — Caching and staleness

These tasks can be built in parallel with Slice 3 once Slice 1 (including T-08) is complete.

---

### T-09: Build suggestion caching keyed on `submission_text_hash`

**Status:** Not started — depends on T-07 and T-08 (the endpoint and ai_content creation must exist to integrate with)
**Requirement refs:** R6-11 to R6-13, NFR-COST-04 (serve cached result, avoid redundant AI calls)
**Design refs:** UE-01 (loading state is skipped on a cache hit)

**What to build:**
Before making an AI call in T-07, check whether a valid cached suggestion exists for the current submission content:

- **Full School-OS path:** cache key is `submissions.submission_text_hash` for the given `submission_id`. Look up any `ai_content` row linked to this `submission_id` where the stored `content_hash` matches the current `submission_text_hash`. If found and not in `discarded` state → return cached result, no model call.
- **Add-on-standalone path:** cache key is `lti_submission_contexts.submission_text_hash` on the context row linked to the submission. Same logic.

On a cache miss: proceed to the model call. Store the `submission_text_hash` value on the resulting `ai_content` row so future requests can check it.

**Staleness handling (R6-13):** When `submission_text` changes (T-06), any `draft` suggestion linked to this submission must be invalidated (deleted from cache / marked stale). This is already handled in T-06; this task integrates correctly with that behaviour by checking the hash at cache-lookup time rather than trusting a stale cached row.

**Definition of Done:** Cache hit returns the suggestion without a model call (confirm via spy/mock in tests); cache miss triggers a model call; hash mismatch is treated as a miss; discarded suggestions are not returned as cache hits; cost log shows zero AI tokens for cache hits.

---

### T-10: Handle approved-suggestion staleness on submission edit (R6-14)

**Status:** Not started — depends on T-06 (write path) and T-08 (ai_content rows must exist)
**Requirement refs:** R6-14
**Design refs:** UE-02 staleness warning

**What to build:**
When a submission's `submission_text` is updated (T-06) and the linked `ai_content` suggestion is in `approved` state:

1. Revert the suggestion to `draft` state.
2. Set a `stale: true` flag on the `ai_content` row.
3. The `stale` flag is what UE-02's staleness warning reads — it must be returned in the suggestion payload to the front end.

This is the "easy to get half-right" case REQUIREMENTS.md §8.10 calls out explicitly: watching the suggestion's own column changing is not sufficient — the trigger must also watch the submission's `submission_text` changing underneath an already-approved suggestion.

**Implementation note:** This logic belongs in the submission update path (T-06), not in a separate trigger. The update transaction must atomically: update `submission_text`, recompute `submission_text_hash` (automatic via generated column), and revert any linked `approved` suggestion to `draft` + `stale: true`.

**Out of scope:** The UI for the staleness warning (T-14).

**Definition of Done:** Tests confirm: (a) editing submission text with a linked draft suggestion → suggestion stays draft, hash updates; (b) editing submission text with a linked approved suggestion → suggestion reverts to draft + stale; (c) editing submission text with no suggestion → no error; (d) the `stale` flag is included in the GET /suggestions response payload.

---

### T-11: Build the approval race guard (server-side)

**Status:** Not started — depends on T-08 (ai_content rows must exist; `content_hash` on the row is what this guard checks)
**Requirement refs:** R5-06, R5-07 (applied to R6 via R6-17), DESIGN.md §5.1 (race guard)
**Design refs:** UE-03 action bar, DESIGN.md §5.1 state machine

**Relationship to T-12 (approval endpoint):** T-11 builds a standalone, reusable `verifyApprovalHash(suggestionId, bodyHash)` function. T-12 (the approval endpoint) calls this function. They are separated so the race-guard logic can be unit-tested independently of the full approval flow, and so it can be reused if other approval flows are added later.

**What to build:**
A server-side function (not an endpoint itself):

```typescript
async function verifyApprovalHash(
  suggestionId: string,
  bodyHash: string
): Promise<{ valid: boolean; currentBody: string }>
```

Logic:
1. Fetch the current `content_body` and `content_hash` from the `ai_content` row for `suggestionId`.
2. Compare `content_hash` from the database with the `bodyHash` from the request.
3. If they match: return `{ valid: true, currentBody }`.
4. If they differ: return `{ valid: false, currentBody }` — the caller (T-12) translates this to HTTP 409 with the message "This suggestion changed while you were reviewing it. Please review the updated version before accepting."

**Why separate from T-12:** T-12 (the approval endpoint) receives `body_hash` from the client, calls `verifyApprovalHash`, and either proceeds or rejects with 409. Keeping the check in a pure function means it can be tested with simple inputs without standing up an HTTP stack.

**Out of scope:** The approval state transition itself (T-12). The front-end handling of the 409 (T-16).

**Definition of Done:** Function exists with unit tests: matching hash returns valid; mismatched hash returns invalid with the current body; non-existent suggestion ID throws a typed not-found error; test simulates a concurrent edit between the teacher opening the panel and clicking Accept.

---

## Slice 3 — Approval gate and teacher UI

These tasks can be built in parallel with Slice 2 once Slice 1 (including T-08) is complete. T-15 and T-16 (UI tasks) depend on the API tasks T-12 to T-14 but can be designed ahead of them.

---

### T-12: Build the approval endpoint

**Status:** Not started — depends on T-11 (race guard function), T-08 (ai_content rows)
**Requirement refs:** R6-17, R5-02, R5-04, NFR-AI-02
**Design refs:** UE-03 Accept / Save edit & accept actions

**What to build:**
`POST /api/suggestions/:id/approve` — transitions a suggestion from `draft` to `approved`.

Request body: `{ body_hash: string }` — the hash of the body the teacher was shown (race guard, T-11).

Logic:
1. Verify the calling user is a currently-active staff member of the school that owns this suggestion (RLS handles the school check; the active-staff check must be explicit).
2. Run the race guard — call `verifyApprovalHash(suggestionId, bodyHash)` (T-11). If `valid: false`, reject with HTTP 409 and the message "This suggestion changed while you were reviewing it. Please review the updated version before accepting."
3. Transition `status` from `draft` → `approved`.
4. Set `approver_id` and `approved_at`.
5. The database trigger (T-08) enforces the state machine — if the application code has a bug, the trigger still blocks an invalid transition.

**Constraint:** A guardian-role user MUST NOT be able to call this endpoint, even if they somehow have a suggestion ID. The active-staff check must verify role from `memberships`, not from the JWT claim alone.

**Out of scope:** Transitioning to `published` (that is the report-card compile step — R5-21 to R5-23, a separate flow). Understanding Engine suggestions go `draft → approved`, and the teacher can draw on them when writing their report-card comment. They do not themselves become `published`.

**Definition of Done:** Successful approval transitions state; approver_id and approved_at set; guardian cannot approve; inactive staff member cannot approve; race guard rejects mismatched hash; trigger blocks any attempt to skip draft; test covers all rejection cases.

---

### T-13: Build the discard endpoint

**Status:** Not started — depends on T-08
**Requirement refs:** R6-08, R6-06
**Design refs:** UE-03 Discard action

**What to build:**
`POST /api/suggestions/:id/discard` — marks a suggestion as discarded.

Logic:
1. Verify active staff membership (same as T-12).
2. Set `status: 'discarded'`.
3. A discarded suggestion must never appear in any API response that a parent-facing surface could ever call (RLS + query filter both enforce this).

**Important:** Discarded suggestions are NOT physically deleted — they stay in the table for the audit log and cost tracking. They are simply invisible to all user-facing read paths.

**Definition of Done:** Discard sets status; discarded suggestions excluded from all GET /suggestions responses; discarded suggestions do not appear in any parent-facing API; the suggestion remains in the audit log; test confirms a discarded suggestion cannot be retrieved through any real query path.

---

### T-14: Build the teacher UI — suggestion panel (UE-01 through UE-06)

**Status:** Not started — depends on T-07 (API endpoint), T-08 (ai_content), T-12, T-13. Can be designed in parallel before API is ready.
**Requirement refs:** R6-04 to R6-06, R6-08, R6-18
**Design refs:** UE-01, UE-02, UE-03 (full + compact), UE-04, UE-05, UE-06, DESIGN.md §6 (components)

**What to build:**
Implement the `SuggestionPanel` component and integrate it into the grading view and the report-writing view, per DESIGN.md §4.1 through §4.5.

Components:
- `SuggestionPanel` — props: `suggestionId`, `submissionId`, `workKind`, `submissionText`, `mode: 'expanded' | 'compact'`, `onAccept`, `onEdit`, `onDiscard`, `isStale`
- `DraftBadge` — props: `status: 'draft' | 'approved' | 'stale'`
- `EvidenceQuote` — props: `span: string`, `submissionText: string`. Client-side verifies span is present in submissionText before rendering (belt-and-suspenders alongside T-05).
- `ThreeActionBar` — props: `onAccept`, `onEdit`, `onDiscard`. Always renders all three.

**All four states required** (REQUIREMENTS.md §17.1 gate 2):
- Empty: "Ask Understanding Engine" button
- Loading: spinner with student name, Cancel button, 30s timeout
- Error: two distinct error states (network failure vs. evidence failure) with different copy (DESIGN.md §4.1)
- Full: suggestion with DRAFT badge, judgement, evidence quote, confidence, three-action bar

**Not-applicable states** (UE-05, UE-06): shown instead of the action button when `work_kind !== 'open_prose'` or `submissionText` is empty. No spinner, no retry — just an honest static state.

**Constraint:** `EvidenceQuote` must not render if the span cannot be found in `submissionText`. Return the error state, not a missing quote.

**Out of scope:** The LTI embed (UE-07) — spike pending. The report-writing view's "generate report comment" flow — that is R5, already built.

**Definition of Done:** All four states render correctly; DraftBadge never absent from a suggestion view; EvidenceQuote refuses to render unverified spans; ThreeActionBar always shows all three actions; Discard requires confirmation inline; Architect has used it in a real grading workflow.

---

### T-15: Build the front-end race guard and staleness warning

**Status:** Not started — depends on T-14, T-11 (server-side race guard)
**Requirement refs:** R6-14 (staleness), DESIGN.md §5.1 (race guard rejection message)
**Design refs:** UE-03 (race guard rejection), UE-02 (staleness warning)

**What to build:**

**Race guard (UE-03):** When the approval request returns HTTP 409:
- Show inline (not a modal): "This suggestion changed while you were reviewing it. Please review the updated version before accepting."
- Re-fetch the current suggestion and display it. Reset the `body_hash` to the new version.

**Staleness warning (UE-02):** When the suggestion payload includes `stale: true`:
- Show the warning banner in the report-writing view's compact panel: "This suggestion may be outdated — the submission was edited after it was approved. [Review in gradebook]"
- The warning is persistent — it cannot be dismissed without visiting the gradebook.

**Definition of Done:** 409 from approval shows the correct message and re-fetches; `stale: true` in payload shows the warning banner; warning banner links to the correct gradebook URL; Architect has triggered both states manually in a test workflow.

---

### T-23: Build tier-gating for Understanding Engine access

**Status:** ✅ Built (8 August 2026, ahead of Slice 0 — pre-work per the Architect's own sequencing, not out of order)
**Requirement refs:** REQUIREMENTS.md §1.3 tier/feature map (Understanding Engine: Add-on and above, not Free)
**Design refs:** UE-09 (trigger condition)

**What was built:**
- `supabase/migrations/20260808020000_add_school_tier.sql` — adds `schools.tier` (`free` | `add_on` | `full_school_os` | `enterprise`), defaulting to `full_school_os` so this addition changes the observable behaviour of zero currently-shipped features for zero existing schools (see the migration's own comment for the full reasoning — this is the FIRST tier concept anywhere in the schema).
- `web/lib/billing/tier.ts` — `hasUnderstandingEngineAccess` (pure), `resolveSchoolTier` (DB read, fails closed to `free` on any error/missing row/unrecognised value), `requireUnderstandingEngineAccess` (the one function a real call site calls). 12 unit tests.

**Honest scope note:** this is a narrow gate for Understanding Engine specifically, not a general entitlements system — no other feature (SIS/attendance/gradebook/report cards) checks `schools.tier` or ever will as part of this task. There is also no signup/billing flow anywhere in this codebase that lets a school actually choose or pay for a tier yet — `tier` can only be set today by direct DB access (an admin/support action, or a future billing flow not yet built).

**Definition of Done:** migration applies (RLS unaffected — existing `schools` policies already cover the new column, see migration comment); `hasUnderstandingEngineAccess` returns `false` for `free`, `true` for `add_on`/`full_school_os`/`enterprise`; `resolveSchoolTier` fails closed to `free` on read error, missing row, or unrecognised stored value; typecheck/lint/test/build clean on both `web` and `lib/ai`. ✅ All confirmed.

---

### T-24: Build UE-09 (Free-tier upgrade wall) and wire the gate end to end

**Status:** ✅ Built (8 August 2026)
**Requirement refs:** REQUIREMENTS.md §1.3
**Design refs:** UE-09 (full spec — the wall, two pricing cards, no partial demo, no in-app purchase flow)

**What was built:**
- `web/components/billing/understanding-engine-upgrade-wall.tsx` — DESIGN.md §4.8's spec built verbatim: "This feature needs a subscription" heading, the Add-on/Full School-OS pricing cards (`CARD_STATIC`, matching the design system), a `mailto:` "Contact us about a subscription" link (no in-app purchase flow), and a `router.back()` "Go back" action (never a hardcoded dead end).
- `web/app/(app)/understanding-engine/page.tsx` — calls `requireUnderstandingEngineAccess`, renders the wall when `allowed: false`. **Not a general Understanding Engine landing page** — R6 has no other routes yet (Slice 0 hasn't started), so an entitled school sees an honest "hasn't been built yet" state, never fabricated content. Deliberately not linked from the sidebar nav yet (a nav entry pointing at nothing to show would be a false affordance for every school today, any tier) — the route existing and being directly reachable is what this task asked for; advertising it is a separate, later decision that belongs with Understanding Engine's actual launch.

**Definition of Done:** wall renders all of DESIGN.md §4.8's required elements; entitled vs. not-entitled paths both verified via `/understanding-engine`'s own logic (covered indirectly through `tier.ts`'s test suite — no dedicated page-level test exists, matching this codebase's convention of not unit-testing plain Server Component pages); typecheck/lint/test/build clean. ✅ All confirmed. **Not yet done:** a real UE-01 route to actually redirect *to* this wall from — T-14 (or whichever task builds the first real Understanding Engine surface) should call the same `requireUnderstandingEngineAccess` this page calls, rather than duplicating the check.

---

## Slice 4 — Evaluation harness

These tasks can be built in parallel with Slices 2–3 once Slice 1 is complete. T-17 (inter-rater agreement) is the go/no-go gate for the Understanding Engine — if κ < 0.60, the engine's core-service work halts.

---

### T-16: Build the evaluation harness for Understanding Engine suggestions

**Status:** Not started — depends on T-03 (prompt), T-04 (gateway handler)
**Requirement refs:** R6-19 to R6-21, R5-15 to R5-18 (same methodology)
**Design refs:** N/A (harness is internal tooling, not a user-facing screen)

**What to build:**
An automated evaluation harness for the Understanding Engine, following the same methodology as the existing report-card harness (R5-15 to R5-18).

The harness must:
1. Run the prompt against a fixed set of labelled examples (minimum 20 — see T-17 for labelling).
2. Apply a two-tier check:
   - **Deterministic gate:** submission text non-empty; `evidence_spans` non-empty; every span found verbatim in the submission text; output parseable as the expected JSON structure; no refusal markers.
   - **Rubric-judge check:** a separate model call that scores each output on: accuracy of the judgement (does it match the human label?), specificity (is the evidence span genuinely relevant?), tone (is it teacher-facing, not technical?). Scoring rubric to be defined in collaboration with the Architect before T-17 runs.
3. Store results linked to the prompt version being evaluated (R6-21).
4. Report: pass/fail per example, overall pass rate, which deterministic checks failed on which examples.

**Out of scope:** The inter-rater labelling task (T-17) — that requires humans, not code. The harness is the code that runs against the labels T-17 produces.

**Definition of Done:** Harness runs against a known fixture set and produces a pass/fail report; results stored and linked to prompt version; a deliberate error in a fixture (span not present in text) causes the deterministic gate to catch it; harness is integrated into CI so it runs on every prompt change.

---

### T-17: Run inter-rater agreement check — go/no-go gate for the Understanding Engine

**Status:** Not started — depends on T-16 (harness must exist to run results through)
**Requirement refs:** R6-20 (κ threshold: halt if < 0.60, proceed with caveats if 0.60–0.79, target κ ≥ 0.80 for general availability)
**Design refs:** N/A

**What to do:**
This is a human task, not a code task. It is nonetheless a hard gate — the Understanding Engine's core-service build does not proceed to general availability without it.

Steps:
1. Construct a test batch of at least 50 open-prose student submission examples, each paired with a binary human label: `genuine_understanding` or `surface_pattern_matching`. These must be realistic examples — not trivially easy to classify.
2. Have at least two independent human labellers (one of whom should be the co-founder who is also a working teacher — the most direct source of ground-truth judgement for this task) label every example independently, without seeing each other's answers.
3. Compute Cohen's Kappa (κ) on the label pairs.
4. Apply the gate:
   - κ < 0.60: **HALT.** The `genuine_understanding` vs `surface_pattern_matching` distinction is not reliably perceivable by humans. Any AI accuracy claim would be noise. Stop core-service work and re-evaluate the fundamental premise.
   - κ 0.60–0.79: Proceed with documented caveats. Note the agreement level in DECISIONS.md and re-check with real pilot data before general availability.
   - κ ≥ 0.80: Proceed to general availability target.
5. Run the harness (T-16) against the labelled examples.
6. Document the κ value, the labeller identities (by role), and the harness results in a dated entry in `research/`.

**Definition of Done:** At least 50 examples labelled by at least two humans; κ computed; gate decision made and documented; harness results stored; entry in `research/` logged.

---

### T-18: Iterate prompt until evaluation harness passes (if needed)

**Status:** Not started — depends on T-17 result
**Requirement refs:** R6-19, R5-17 (pass threshold 0.85 applied to this harness)
**Design refs:** N/A

**What to do:**
If the harness (T-16) does not pass on the first run of the T-03 prompt, iterate: adjust the prompt, re-run the harness, review the failures. Repeat until the harness passes consistently.

Each iteration must:
1. Create a new prompt version in the `prompts` table (do not overwrite the previous version — versioning is non-negotiable, NFR-AI-04).
2. Store the harness results linked to the new version.
3. Log any meaningful change to prompt strategy (e.g. "added few-shot examples," "changed output schema") in `DECISIONS.md` as an ADR note — not a full ADR, but a named change with a date so the history is legible.

**Pass threshold:** 0.85 average rubric-judge score (same threshold as report-card generation, R5-17). The deterministic gate must pass at 100% — any failure there is a hard bug, not a quality issue.

**Out of scope:** Model escalation above Haiku — only escalate if the quality ceiling is clearly Haiku's capability limit after genuine prompt work, and document the escalation explicitly with cost arithmetic.

**Definition of Done:** Harness passes at ≥ 0.85 average; all deterministic checks pass at 100%; winning prompt version is the active version in `prompts`; iteration history is readable in version IDs and DECISIONS.md notes.

---

## Slice 5 — Cost tracking and AI gateway integration

These tasks can run in parallel with Slice 1 since they touch the gateway infrastructure, not the feature logic.

---

### T-19: Verify AI gateway logs Understanding Engine calls correctly

**Status:** Not started — depends on T-04 (gateway handler built)
**Requirement refs:** NFR-COST-03, R6-22, R6-23
**Design refs:** N/A

**What to verify and build:**
Confirm that every Understanding Engine call is logged in `ai_generations` with all required fields:
- model name
- input token count
- output token count
- cost USD (calculated, not estimated)
- latency ms
- school_id
- task name: `'understanding_engine'`
- `human_corrected: false` on creation

And that the log does NOT contain raw submission text or raw suggestion content — only the content hash (R6-23).

If any field is missing or if raw content is being logged, fix it in the gateway handler (T-04).

**Cost arithmetic to confirm and document:**
Measure actual token counts from 10+ real calls using the T-17 examples. Calculate:
- Average input tokens per call
- Average output tokens per call
- Cost per call at Haiku pricing (current rate)
- Expected calls per student per year (1–3 for a typical teaching load)
- All-in annual AI cost contribution per student for this feature

This figure must be stated in DECISIONS.md and must be confirmed to fit within the $2/student/year all-in budget (NFR-COST-02).

**Definition of Done:** All required fields present in every log entry; no raw submission text in log; cost arithmetic documented; per-student annual cost contribution stated and within budget.

---

### T-20: Set `human_corrected: true` when a teacher edits a suggestion

**Status:** Not started — depends on T-12 (approval endpoint)
**Requirement refs:** NFR-COST-03 (`human_corrected` boolean), R6-22
**Design refs:** UE-03 Edit action

**What to build:**
When a teacher uses the Edit action (T-14) and saves an edited suggestion, update the linked `ai_generations` log entry to set `human_corrected: true`. This is the signal used to track quality degradation over time — a rising rate of human corrections indicates prompt quality is drifting.

This is a single field update on the `ai_generations` row referenced by `ai_content.generation_id`.

**Definition of Done:** Edit + save triggers `human_corrected: true` on the log; Accept without edit leaves it `false`; Discard does not change it (the call happened, cost was incurred); confirmed via test.

---

## Slice 6 — LTI spike (time-boxed, independent)

This slice runs in parallel with all other slices. It is not a build task — it is a time-boxed investigation. Its result determines whether any LTI implementation tasks are ever added to this document.

---

### T-22: Run the LTI technical spike (R7-00)

**Status:** Not started — independent, can start any time
**Requirement refs:** R7-00, R7-00a, R7-00b
**Design refs:** DESIGN.md §4.6 (UE-07, spike-pending placeholder)

**Time box:** 1–2 engineering days maximum.

**The one question this spike must answer:**
Does a generic LTI 1.3 launch from at least one target host platform (Canvas, Google Classroom, or Moodle) carry enough context to retrieve the actual text of a student's written submission — without requiring bespoke, per-platform API work beyond what the standard LTI 1.3 spec provides?

**How to run it:**
1. Set up a minimal LTI 1.3 tool provider using `ltijs` (or equivalent).
2. Register it as an external tool in a test instance of at least one target platform.
3. Trigger a launch from a real assignment that has a written student submission.
4. Inspect what the launch JWT and any immediately-available API calls return.
5. Specifically: can the submission text be retrieved using only the `resourceLinkId` and the user's `sub` claim from the LTI launch, without needing separate OAuth2 credentials for the platform's REST API?

**MongoDB dependency check (R7-00b):**
During the spike, also confirm whether `ltijs`'s default MongoDB dependency can be replaced by a Postgres-backed plugin with a verified security posture. If it cannot, the honest conclusion is to not build the LTI surface at all.

**Gate outcomes:**

| Outcome | Action |
|---|---|
| Spike positive (submission text retrievable via LTI, Postgres plugin viable) | Add LTI implementation tasks to this document. Update DESIGN.md §4.6 from placeholder to full spec. Record finding in DECISIONS.md as the next available ADR number — check `DECISIONS.md` at the time of writing to determine the correct sequence; do not guess a number now. |
| Spike negative — submission text not retrievable without per-platform API work | Pause LTI implementation. Update DESIGN.md §4.6 to "LTI surface not proceeding — spike returned negative." Document finding in DECISIONS.md. The Understanding Engine's web/app flow (Slices 0–5) continues unaffected. |
| Spike negative — MongoDB dependency unresolvable | Do not build the LTI surface at all. Same documentation steps. |

**Definition of Done:** Written spike result document in `research/` with: the question, what was tested, what was found, and the go/no-go conclusion. DECISIONS.md updated with the outcome. DESIGN.md §4.6 updated accordingly.

---

## Sequencing summary

```
Slice 0 (T-00 → T-02)              [schema prerequisites — start here]
    │
    ├── Slice 1 (T-03 → T-08)      [core generation + ai_content creation — sequential within slice]
    │       │
    │       ├── Slice 2 (T-09 → T-11)   [caching + staleness + race guard — parallel with Slice 3]
    │       │
    │       ├── Slice 3 (T-12 → T-15)   [approval + discard + UI — parallel with Slice 2]
    │       │
    │       └── Slice 4 (T-16 → T-18)   [eval harness — parallel with Slices 2–3]
    │
    └── Slice 5 (T-19 → T-20)      [cost tracking — parallel with Slice 1]

Slice 6 (T-22)   [LTI spike — fully independent, start any time]

T-23 → T-24 (tier gate + UE-09)   [fully independent of every slice above — ✅ already built, 8 August 2026]
```

T-17 is the go/no-go gate for the entire Understanding Engine. If κ < 0.60, all work after T-17 halts and the premise is re-evaluated — not pushed through.

---

## Staff-reviewer checklist

Before the Understanding Engine ships to any real school, the staff-reviewer role must attack the following specifically:

| Area | What to check |
|---|---|
| Cross-tenant isolation | Can a teacher from School A ever retrieve a suggestion for School B's submission through any real API path? |
| Parent access | Can a guardian-role user ever read an `ai_content` row for an Understanding Engine suggestion through any real query path — including direct Supabase API calls? |
| Approval gate bypass | Is there any code path (trusted backend connection, batch job, webhook) that could transition a suggestion to `approved` or `published` without a real staff member's sign-off? |
| Race guard bypass | Can an approved suggestion survive a subsequent edit to the submission text without reverting to draft+stale? |
| Evidence fabrication | Can the model return an `evidence_span` that is not present in the submission text, and have it displayed to a teacher? (The deterministic check in T-05 should prevent this — verify it cannot be bypassed.) |
| Cost runaway | Is there any path that could trigger repeated AI calls for the same unchanged submission (cache not consulted, hash not matching when it should)? |
| Log leakage | Does the `ai_generations` log contain any raw submission text or raw suggestion content for any existing or future call type? |

---

*End of document — Escolent TASKS.md v1.0 — 7 August 2026*
*Revised 8 August 2026: T-23/T-24 (tier gate + UE-09) added to Slice 3 and built ahead of Slice 0, as pre-work — see each task's own entry.*
*Understanding Engine: Slices 0–5 authorised. LTI (Slice 6): spike only, implementation pending spike result.*
