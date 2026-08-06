# Review v3 — Understanding-Engine MVP PRD, v0.4 (third-round verification pass)

| Field | Value |
|---|---|
| **Reviewer** | `staff-reviewer` (Opus) — adversarial verification pass |
| **Date** | 2026-08-06 |
| **Artifact** | `/home/user/escolent/specs/2026-W03-understanding-engine-mvp.md` (v0.4, 661 lines) |
| **Prior reviews** | `reviews/2026-W03-understanding-engine-mvp.md` (round 1, v0.2 — 8🔴/13🟠/9🟡) · `reviews/2026-W03-understanding-engine-mvp-v2.md` (round 2, v0.3 — 4🔴/6🟠/4🟡 new) |
| **Purpose** | Attack (a) whether v0.4 closed round 2's 14 findings, (b) whether v0.4's *own* new claims are sound, (c) a fresh sweep of Slices 1–4 (§10.1, §13, §14, §15), which is the part actually about to be built. |
| **Verdict** | **Slices 1–4: NOT YET — but this is the shortest gap of the three rounds. 5 findings, all inside Slices 1–3, all fixable in the document. Slices 5–8: DO NOT SEQUENCE (unchanged, and one of them got worse on inspection).** 0 new 🔴 for Slices 1–4 · 1 🔴 for Slice 7 (held) · 5 new 🟠 · 4 new 🟡 · 2 🔵 |

I re-derived every count, every citation and every arithmetic result in this review from
the primary sources myself. I inherited nothing from the two prior reviews, and I found
that **both prior reviews and v0.4 share one identical, load-bearing factual error** — see
🟠 V1. Breaking that chain was the single most valuable thing this pass did.

---

## 1. Verdict, up front

**v0.4 is the first revision in this cycle whose revision note is honest.** It makes no
blanket verification claim, it states per-item what was checked, and — the thing I most
wanted to test — when it disagreed with my predecessor's review it said so with evidence
rather than complying. I checked that specific disagreement first, because it is the
cheapest possible tell for a document that is performing verification rather than doing it:

> "the v2 review's finding cites 'the PRD's own example is `INV-123` (§9.5)' — I grepped
> this document for `INV-123` and found no occurrence anywhere in the current text"

**`product-manager` is right and my predecessor was wrong.** `INV-123` appears in exactly
two places in this repository: `reviews/2026-W03-understanding-engine-mvp.md:367` (round
one's *own* walkthrough) and `reviews/...-v2.md:297` (the misattribution). I checked v0.2
and v0.3 of the PRD out of git (`a816e7e`, `a37c1fe`) — the string has never appeared in any
version of this document. That is a reviewer error, correctly caught, correctly stated,
and correctly not used as an excuse to skip the underlying fix. Noted and credited.

**Nine of the fourteen round-2 findings are genuinely, verifiably closed.** Five are not,
and four of those five are in Slices 1–3.

**The headline of this pass is not in the disposition table. It is this:**

> **This repository has a mature Postgres behavioural test suite —
> `supabase/tests/test_rls_isolation.py`, 1,813 lines, JWT impersonation, per-test
> savepoints, parameterised cross-tenant matrices — it runs in CI on every push
> (`.github/workflows/ci.yml:48`), it is documented in `PROGRAM.md:199`, the project's own
> skill file mandates running it (`.claude/skills/supabase-migration-pattern/SKILL.md:34`),
> and it *already implements three of the five state-machine Cases* that FR-CORE-1 orders
> built from scratch as P0 work.**

v0.4 states the opposite as a specifically-verified claim ("*Checked:* ran a repo-wide glob
for `**/*.test.*` — 20 files exist, all TypeScript unit tests… none touching Postgres").
The glob is the bug: this repo's Postgres tests are Python, named `test_*.py`. My
predecessor ran the same wrong search and got the same wrong answer; v0.4 inherited the
methodology rather than the number. This is the third consecutive round in which the
*shape* of the error is "the search was scoped wrongly and the result was stated as
verified" — and this time it made the most important requirement in the document
(N2, the trigger regression gate) rest on a false premise, mis-sized Slice 2, and omitted
the one concrete step that actually proves non-negotiable #1 for the new table.

It is not a 🔴, because the fix makes the plan *cheaper and better*, not unsafe. But it is
the finding the Architect should read first.

**Slices 5–8 remain do-not-sequence, and FR-SEC-4 is worse than it reads.** "A dedicated,
minimal client that can touch `whatsapp_bindings` and nothing else" is not a thing that
exists. `service_role` is a Postgres role with grants across the schema; a client
constructed with the service key has all of them. There is no `create role` anywhere in
`supabase/migrations/` — I checked. "Minimal" as specified is a naming convention enforced
by a wrapper module, which is precisely the "application code remembering to filter" that
non-negotiable #1 forbids. Under the 2026-07-18 automatic rule, that is a 🔴 for Slice 7.

---

## 2. Disposition — round 2's 14 findings

**FIXED = 9 · PARTIALLY FIXED = 5 · NOT ACTUALLY FIXED = 0 · REOPENED = 0.**

| # | Disposition | Reason | Where I checked (primary source) |
|---|---|---|---|
| **🔴 N1** — payments spec'd against a non-existent `invoices` table | **FIXED** | I re-ran the grep myself: `grep -rniE "invoice\|billing\|ledger" supabase/migrations web lib` → **zero hits**. §10.4 now opens with a banner, FR-SEC-3/PAY-1/2/6/7 each carry the caveat inline, §18 gets Prerequisite #7 (unsized, explicitly), §19 gets a risk row, §20 gets item 11, §9.3 lists the domain OUT with "do not let it get invented as a side effect." This is a complete, honest close. | `supabase/migrations/`, `web/`, `lib/` |
| **🔴 N2** — trigger rewrite with no regression test | **PARTIALLY FIXED** | The *requirement* is right and is the highest-value line in the document. The *premise* is false: `supabase/tests/test_rls_isolation.py` exists, runs in CI, and already implements Case 1 (`test_human_authored_content_cannot_be_inserted_as_published`, L1087), Case 2 (`test_editing_approved_content_body_forces_redraft`, L1101) and Case 3 (`test_retargeting_approved_content_to_a_different_same_school_student_forces_redraft`, L1142). Only Cases 4–5 (guarantee #3, forged attribution) are genuinely missing — I grepped for them; there is no test asserting `approved_by` is pinned. See 🟠 V1. Separately, the existence-check requirement catches renames but not **omissions** — see 🟡 V6. | `supabase/tests/test_rls_isolation.py` L1081–1189; `.github/workflows/ci.yml` L42–48; `supabase/migrations/20260718120500_ai_content_state_machine.sql` in full |
| **🔴 N3** — FR-CORE-1 / FR-PAY-6 mutually incompatible | **FIXED** | This is the fix I expected to find hand-waved and did not. FR-CORE-1 now says explicitly what "re-implementation is forbidden" *applies to* (the watched-column helper + the redraft-on-edit guarantee) and what it does **not** apply to ("not to forcing one function to serve every table regardless of its transition graph, which is not achievable for payments and must not be attempted at the keyboard"). The acceptance criterion is falsifiable and counts in the right direction: "exactly two implementations exist… not three, not one." The transition graph stays in code in both. The contradiction is genuinely resolved, not relocated. Residual: the helper has no stated signature, and payments' redraft semantics on an `applied`/`apply_failed` row are undefined — both Slice 8, both held. See 🔵 V10. | §10.5 FR-CORE-1 vs FR-PAY-6, read against the trigger's L154–165 (redraft), L192–195 (pinning), L209–217 (four edges) |
| **🔴 N-C2** — WhatsApp has no identity mechanism | **PARTIALLY FIXED** | The two-step structure (service_role lookup → mint JWT → everything after under RLS) is the right architecture and is now written down. But "a dedicated, minimal client that can touch `whatsapp_bindings` and nothing else" names no privilege boundary. There is no table-scoped `service_role`; achieving "nothing else" needs either a dedicated Postgres role with grants only on that table (no `create role` exists anywhere in this repo) or a `security definer` RPC with `revoke execute from public, anon, authenticated` — a pattern this codebase already uses twice. Neither is specified, so FR-SEC-4's acceptance criterion ("confirms it cannot read any table other than `whatsapp_bindings`") is not satisfiable by any mechanism the document names. See 🔴 V0. | `supabase/migrations/20260718120200_rls_helpers.sql` (all four helpers resolve `auth.uid()` internally — confirmed); repo-wide `create role` grep → zero |
| **🟠 N4** — merchant reference relocates trust | **FIXED** | FR-SEC-3 now requires a high-entropy, Escolent-generated, globally-unique token minted at invoice creation, explicitly "never a human-legible sequential number," and refuse-and-park on **zero or multiple** matches, mirroring FR-CORE-7. All three of the things round 2 said decide safety are now stated. Moot until N1, and the document says so. **And the `INV-123` attribution was correctly rejected — see §1.** | git-archaeology of `INV-123` across `a816e7e`/`a37c1fe`/`bdc8373`; FR-SEC-3 vs `web/lib/attendance/assistant.ts` |
| **🟠 N5** — no staleness guard on the understanding record's evidence | **PARTIALLY FIXED** | Half of the fix landed (FR-UE-6's cache key is now the content hash — correct, and it solves the re-request path). The other half did not. Adding `submission_content_fingerprint` to FR-CORE-1's watched set **cannot detect the failure it was added for**: the trigger fires on UPDATEs to the *understanding record*, and correcting the submission text updates a row on a *different table*. Nothing writes the record's fingerprint again, so the watched column is inert. Round 2's fix explicitly asked for "require the approval path to re-derive and compare it"; the PRD dropped that clause and grep confirms "re-derive" appears only in FR-PAY-6. See 🟠 V4. | FR-UE-6 / FR-CORE-1 vs the trigger's UPDATE-only semantics; `grep -n "fingerprint"` across the PRD |
| **🟠 N6** — `ai_generations` defeats §12's access model | **PARTIALLY FIXED** | The decision is made and is the right one. Verified the premise myself: `20260718120300_rls_policies.sql` L433–437 is `using (public.is_school_staff(school_id))`; `ai_generations` carries `input jsonb`/`output jsonb` with no redaction. Three gaps: (1) round 2 asked for this to land in §20 as a decision — it did not; it reinterprets non-negotiable #4's literal "input, output," which is exactly the class of thing `CLAUDE.md` says to hand up, not resolve quietly; (2) nothing requires the understanding record to carry `(ai_generation_id, school_id)`, so the redacted log row has no join path back; (3) the *mechanism* is unspecified and non-trivial — see 🟠 V3. | `20260718120300_rls_policies.sql` L433–443; `20260718120000_initial_schema.sql` `ai_generations` DDL; `lib/ai/gateway.ts` L74 vs L107 |
| **🟠 N7** — `submissions` has no `(id, school_id)` unique constraint | **FIXED** | Re-read the DDL myself: `submissions`' only unique index is `submissions_assignment_student_active_uidx on (assignment_id, student_id) where deleted_at is null`; there is no `submissions_id_school_uq`. §9.4 now states this, drops the false "inherited automatically" generalisation, and §18 puts the constraint in Slice 1 **regardless of which capture option is chosen** — which is the correct, safe framing. | `20260727120000_gradebook.sql` L151–194 |
| **🟠 N8** — moving `diagnostic_agreement` to Tier 1 breaks the harness | **FIXED** | Verified all three premises fresh: `lib/ai/evals/run.ts` L87 is `if (runJudge && deterministic.passed)`; `lib/ai/evals/types.ts` `EvalExample` carries `must_mention: string[]` with the comment "Facts the judge checks are reflected"; `judge.ts` passes it verbatim. §14 now runs Tier 2 on every item that clears Tier 1 *regardless of agreement*, makes agreement its own aggregate headline metric, states the ≈48.3% bar consistently in §6 and §14, and requires the understanding corpus to carry **no `must_mention`-equivalent field**. All three sub-points closed. | `lib/ai/evals/run.ts`, `judge.ts`, `types.ts` |
| **🟠 N9** — FR-CORE-5's payments race guard is circular | **FIXED** | These are now two genuinely distinct, correctly-scoped mechanisms and the document says so in three separate places (FR-CORE-5, FR-PAY-6, §21's glossary) without blurring: rendered-parameter-set hash at *approve* time (the true `expected_body` analogue) vs. world-snapshot fingerprint at *apply* time. FR-CORE-5 even explains *why* the old framing was impossible ("there is nothing for FR-PAY-6's fingerprint to compare against *before* approval"). Verified the model it copies: `report/actions.ts` L121–166 does exactly the fresh-read + `expected_body` compare + `.eq("status","draft")` count-check. | `web/app/(app)/students/[studentId]/report/actions.ts` L104–170 |
| **🟠 N10** — FR-PAY-8 names the wrong enforcement layer | **FIXED** | Three layers, correctly ordered, with the RLS UPDATE policy named as *primary* and the trigger demoted to defence-in-depth — which matches what the trigger can actually do (L227–241 validates the role of whatever `user_id` is supplied as `approved_by`, nothing more). `is_school_admin` confirmed to be `role in ('owner','admin')`. The session-derivation requirement is generalised to every table FR-CORE-1 governs, which is the part round 2 asked for and is easy to forget. `approveDraft` confirmed to set `approved_by: membership.userId`, never from `formData`. | trigger L219–246; `20260718120200_rls_helpers.sql` `is_school_admin`; `report/actions.ts` L155–160 |
| **🟡 N11** — C8 and S7d cancel out | **FIXED** (scoping) | §14 item 7, §6 row 3 and §19's risk row now all say the same thing: κ on constructed prose is a legibility check; a second κ run on real submissions inside a consented pilot's staging environment is a gate on general availability. §17 item 3 names where that happens. Consistent across all four places. **But the timing is incoherent — see 🟡 V7.** | §6 / §14 / §17 / §19 read against each other |
| **🟡 N12** — no unit price, so it isn't arithmetic | **PARTIALLY FIXED** | I redid every step independently and **the arithmetic is now correct and reproducible**: 500 tok × \$1/MTok + 150 tok × \$5/MTok = \$0.00125; 1,200 + 250 = \$0.00245; ×20 = \$0.0250; ×36 = \$0.0882 → "\$0.03–\$0.09" (the low end rounds up ~20%, which is the safe direction); batch-halved = \$0.0125–\$0.0441 vs the stated \$0.013–\$0.044. ✅ The "suppresses every-submission volume" overclaim is correctly retracted, and the subject multiplier is now stated. **N12(c) is not fixed:** §6 row 8 lists the payments-reasoning call volume among what the figure *"Excludes"*; §14 line 491 says it is *"not excluded, unlike the two above."* The revision note claims these were "corrected to state the same thing in both places." They still say opposite things about the same item. See 🟡 V8. | Recomputed from §14's own table; §6 row 8 vs §14's closing paragraph |
| **🟡 N13** — access model keys on `submissions.graded_by` | **PARTIALLY FIXED** | The three factual corrections are right and I verified each: `graded_by` is a `staff.id` via `foreign key (graded_by, school_id) references public.staff (id, school_id) on delete set null`; `staff.user_id` is nullable; `staff_user_id_idx` exists (`20260718120000_initial_schema.sql:200`); `submissions` has indexes on `school_id`/`assignment_id`/`student_id`/`term_id` and **none on `graded_by`** — so `submissions_graded_by_idx` in Slice 2 is correct. **But the fix keys the policy on the wrong human and only half-solves the null case — see 🟠 V2.** | `20260727120000_gradebook.sql` L151–194; `20260718120000_initial_schema.sql` `staff` DDL |
| **🟡 N14** — residual reference/count errors | **PARTIALLY FIXED** | (a) funds → §10.4/FR-PAY-4 ✅ (b) DoD → `TEAM-OS.md` §4 ✅ (verified: §4 is "Definition of Done") (c) reworded ✅ (d) three `ai_generations` indexes — ✅ verified exactly: `school_id`, `prompt_id` (initial schema L486–487) + `request_id` unique (`20260721100000` L60); no `created_at`, no partitioning ✅ (e) `assignments` DDL ✅ — the 16 columns listed match the real DDL exactly, **but the prose then says "none of the other fourteen columns," and 16 − `learning_tags` = 15** (f) ADR counts: gradebook.sql cites ADR-009 **7** times ✅; repo-wide code totals are **13/2/7** ✅ (I counted: ADR-009 = gradebook.sql 7 + attendance.sql 1 + `gradebook/page.tsx` 1 + `assessment/actions.ts` 1 + `provenance.ts` 2 + `marks.ts` 1). **But §18's own enumeration of the 13 accounts for only 12** — it omits `20260727140000_attendance.sql`'s single ADR-009 citation — and the parenthetical "(migrations + `web/lib/`)" is wrong: two ADR-009 hits are in `web/app/` and two ADR-011 hits are in `web/components/`. **Plus one brand-new count error: "20 files" is 21.** See 🔵 V9. | Every item counted directly with `grep -c` per file |

### Round 2's six named partial-fix carryovers

| Item | Disposition | Reason |
|---|---|---|
| **C2/C3** → N-C2 | **PARTIALLY FIXED** | Architecture right, privilege boundary unnamed (🔴 V0). |
| **S1** → N12 | **PARTIALLY FIXED** | Arithmetic now derivable ✅; §6/§14 still contradict on what's excluded (🟡 V8). |
| **S3** → N10 | **FIXED** | Three layers, correct primary. |
| **S7** → N8 | **FIXED** | All three sub-points, verified against the real harness. |
| **S9** → N6 | **PARTIALLY FIXED** | Decision made, mechanism unspecified, not surfaced in §20 (🟠 V3). |
| **S10** → N7 | **FIXED** | Constraint in Slice 1 unconditionally; false generalisation deleted. |
| **W2** → N14 | **PARTIALLY FIXED** | One dangling cross-reference still live after three audits (🔵 V9). |
| **W3** → N14f | **PARTIALLY FIXED** | Headline counts right, enumeration and attribution off (🔵 V9). |
| **W4** → N14d | **FIXED** | Three indexes, verified; the substantive point (no `created_at`, no partitioning) stands. |
| **W6** → N9 | **FIXED** | Two mechanisms, stated three times without blurring. |
| **S11** (left as-is) | **STILL PARTIAL, and now worse** | Round 2 said "specified ≠ sized." Slice 4 is still 2–3 days and has since absorbed a fifth item (N6's redaction) that requires touching the shared AI gateway (🟠 V3). No cap has a number. |

---

## 3. New findings

### 🔴 CRITICAL — Slice 7 (held; this is why it stays held)

#### 🔴 V0 — FR-SEC-4's "dedicated, minimal client" names no privilege boundary. It is a full `service_role` client used narrowly by convention, on the path that delivers a child's summary to a parent's phone.

**Where:** `specs/2026-W03-understanding-engine-mvp.md` §10.6, FR-SEC-4 (line 377); §18 Slice 5 (line 569); §21's `whatsapp_bindings` glossary entry (line 636).

**What it says:** *"…through a **dedicated, minimal client that can touch `whatsapp_bindings` and nothing else** — no other table is reachable through this client, so a bug in the WhatsApp handler cannot use this elevated access to read any other tenant data."*

**What is actually true.** `service_role` is a Postgres role holding grants across `public`. A Supabase client constructed with the service key inherits every one of them. There is no per-table service client. To get the property FR-SEC-4 asserts you need one of:

- a **dedicated Postgres role** with `grant select on public.whatsapp_bindings` and nothing else, plus a JWT carrying that `role` claim so PostgREST `SET ROLE`s into it — **no `create role` statement exists anywhere in `supabase/migrations/`**; I grepped. This would be the first one; or
- a **`security definer` function** returning only the resolved binding, with `revoke execute on function … from public, anon, authenticated` — a pattern this codebase already uses twice (`20260718120200_rls_helpers.sql`, and `20260718120500_ai_content_state_machine.sql:280`, whose comment explains exactly when the revoke is safe).

As written, "minimal" is enforced by a wrapper module a future engineer can widen in one line, with nothing in the database to stop them. That is application code remembering to filter — non-negotiable #1's exact prohibition. Under the **2026-07-18 automatic rule**, `service_role` on a user-facing query path with no named privilege boundary is an automatic 🔴.

**What happens in the real world:** eight months from now, someone needs the guardian's name in the WhatsApp reply and adds one `.from('guardians')` call to the handler that already has the elevated client in scope. It works. It bypasses RLS. Nobody notices, because the code that leaked is the code that was already allowed to be elevated. The first symptom is a parent at School A receiving a summary about a child at School B.

**Fix:** name the mechanism. My recommendation is the `security definer` RPC — it needs no new role, matches two existing precedents in this repo, and makes "nothing else" a property Postgres enforces rather than a property a code reviewer has to notice. Then FR-SEC-4's acceptance criterion becomes something `staff-reviewer` can actually execute. Add the days to Slice 5.

---

### 🟠 SERIOUS

#### 🟠 V1 — The Postgres behavioural test suite that FR-CORE-1 orders built already exists, runs in CI, and already covers three of the five Cases. The PRD's spec is written as if it doesn't, and therefore omits the one step that would actually prove non-negotiable #1 for the new table.

**Where:** `specs/…-mvp.md` FR-CORE-1 (line 360), §18 Slice 2 (line 566), §21 references (line 651), and the v0.4 revision note's N2 entry (line 38).

**What v0.4 states as specifically checked:**
> "ran a repo-wide glob for `**/*.test.*` — 20 files exist, all TypeScript unit tests (`lib/ai/*`, `web/lib/*`), none touching Postgres"

**What is actually there:**

- `/home/user/escolent/supabase/tests/test_rls_isolation.py` — 1,813 lines. Session-scoped `psycopg` connection, `autocommit=False`, never committed; per-test named `SAVEPOINT`s; per-statement inner savepoints so a test can assert a *failure* and keep going; real JWT/role impersonation via `act(conn, uid, sql, role=…)`; `SCHOOL_SCOPED_TABLES` (21 tables, including `terms`/`assignments`/`submissions`) parameterising cross-school SELECT/INSERT/UPDATE matrices; composite-FK link tests.
- It runs **in CI on every push**: `.github/workflows/ci.yml` L37–48 boots a real local Supabase stack, applies every migration, then `pytest supabase/tests/test_rls_isolation.py -v`.
- It is referenced from `PROGRAM.md:199`, `supabase/seed/README.md`, and **both** of the project's own skill files — `.claude/skills/supabase-migration-pattern/SKILL.md:34` names running it as part of the migration procedure.
- **Cases 1, 2 and 3 are already implemented**, by name and by guarantee number: `test_human_authored_content_cannot_be_inserted_as_published` (L1087, guarantee #1), `test_editing_approved_content_body_forces_redraft` (L1101, guarantee #2), `test_retargeting_approved_content_to_a_different_same_school_student_forces_redraft` (L1142, guarantee #2's Child-A→Child-B hole). I grepped for guarantee #3 coverage — **Cases 4 and 5 (forged `approved_by` with status unchanged, and on the `approved → published` edge) genuinely have no test.**

The count "20" is also wrong on its own terms: there are **21** `*.test.*` files (I enumerated them). Both prior reviews used the same wrong glob; round 2 at least got 21.

**Why this is 🟠 and not clerical.** Three real consequences:

1. **Slice 2 is mis-sized in the wrong direction and mis-directed.** v0.4 raised it 4–5 → 5–6 days "because the regression-test requirement is real, necessary work." The genuinely missing work is *two pytest functions in an existing file* — call it two hours — plus re-running the three that exist against the generalised trigger, which CI does for free. An engineer handed this spec, believing no harness exists, may build a **second** Postgres test harness. In a solo-founder codebase, a duplicate test stack is a permanent tax.
2. **The spec omits the actual Definition-of-Done step for the new table.** Every table added to this schema since the initial one has been added to `SCHOOL_SCOPED_TABLES` and given a `_cross_tenant_insert` payload — that is how `terms`, `assignments`, `submissions`, and the three attendance tables got their School-A-cannot-read-School-B proof. §8.4's acceptance criterion ("a School-A-cannot-read-School-B behavioural test exists") has a ready-made home the PRD never names. **If the understanding-record table ships without being added to that list, it ships with an RLS policy nobody behaviourally tested — and at code-review time that is a 🔴 under the automatic rule.**
3. **The safety net for the FR-CORE-1 refactor already exists and the PRD doesn't claim it.** The single scariest instruction in this document — drop and replace the trigger that enforces non-negotiable #2 — is protected today by three CI-gated tests. That should be stated as an asset the refactor leans on, not invented as a cost.

**Fix (all in the document, ~20 minutes):**
- Correct FR-CORE-1's premise: name `supabase/tests/test_rls_isolation.py`, state that Cases 1–3 exist at L1087/L1101/L1142 and run in CI, and scope the P0 work to **Cases 4 and 5 only** (guarantee #3 — `approved_by`/`approved_at` pinning, both the status-unchanged and the `approved → published` variants).
- Add to Slice 2's scope, explicitly: *"add the understanding-record table to `SCHOOL_SCOPED_TABLES` and give it a `_cross_tenant_insert` payload."* This is the concrete, checkable form of §8.4.
- Re-size Slice 2 back down (5–6 → 4–5 days is defensible again).
- Fix the file count (21, not 20) in both places, and stop using `**/*.test.*` as the repo's test inventory — it misses every Python test by construction.

---

#### 🟠 V2 — §12's understanding-record read policy keys on the *grading* teacher, not the *approving* teacher. A teacher who approves a suggestion on an ungraded submission is locked out of the record they just approved.

**Where:** §12's access-model table, "Student understanding record" row (line 417). Slice 2.

**What it says:** *"The approving teacher, resolved via an explicit `staff.user_id = auth.uid()` join against `submissions.graded_by`."*

Those are two different clauses describing two different people, and the mechanism implements the wrong one.

- **`submissions.graded_by` is whoever recorded the mark.** FR-CORE-1 requires every table under the shared trigger to carry `approved_by` — which, per the trigger's own contract and `approveDraft`'s implementation, is an `auth.users.id` derived from the session. **The approving teacher's identity is already on the record, needs no join, and needs no index.**
- **The realistic split:** teacher T1 requests the suggestion; the mark was entered by T2 (a co-teacher, a moderator, the Deputy Head doing a batch); T1 approves. The record is now `approved`, and under this policy only **T2** and admins can read it. T1 — whose name is on the approval, who is answerable for it — cannot open it.
- **The null case is only half-solved, and the remaining half is worse than the one that was fixed.** `submissions.grade_status` defaults to `'ungraded'` and `graded_by` defaults to null (verified in the DDL). §12's fallback is `is_school_staff` **"for the `draft` state specifically,"** tightening to the `graded_by` join "only once the record reaches `approved`/`published`." So on an ungraded submission — which FR-UE-1 explicitly supports, since it accepts nullable `score`/`grade_label` — the sequence is: teacher reads their draft fine → teacher approves → **the record becomes readable by admins only, including to the person who just approved it.** Round 2's N13 flagged the lockout; v0.4 moved it from before approval to after, which is the worse of the two moments.

**What happens in the real world:** report week. A teacher approves eleven suggestions, goes to write the comments they were approved for, and the list is empty. They file a bug that reads "the system deleted my approvals." It didn't; they just can't see them. This is the persona `CLAUDE.md` says "will passively sabotage anything that adds work."

**Fix:** key the policy on the record's own columns, not a join to another table:
`is_school_admin(school_id) or approved_by = auth.uid() or requested_by = auth.uid()`
(adding `requested_by uuid` — an `auth.users.id` — at insert, which the domain wants anyway for §15's instrumentation). This is cheaper, needs no `submissions_graded_by_idx`, needs no nullable-`staff.user_id` caveat, and restricts to the two humans who actually have a relationship with the record. If the Architect prefers the `graded_by` reading, then say "the grading teacher" and accept that the approver may not be able to read their own approval — but say it, don't call it "the approving teacher."
**Also:** whichever branch is chosen, keep an explicit `school_id` predicate (`is_school_member(school_id)`) as a conjunct. As described, the teacher branch has no `school_id` term at all and relies entirely on transitive composite-FK integrity. That happens to hold today; every other policy in this schema still states it. Don't be the one exception.

---

#### 🟠 V3 — Slices 3 and 4 require changes to `lib/ai/gateway.ts` / `lib/ai/store.ts` that no slice names, no estimate contains, and no requirement describes. Three of them, on the most safety-critical shared path in the codebase.

**Where:** FR-CORE-4 (line 363), §11 row 3, §12's N6 decision (line 420), §15 (line 505), §18 Slices 3–4 (lines 567–568).

Non-negotiable #3 says every AI call goes through `ai.run(task, input)`. I traced what that actually does today:

1. **`ai.run`'s only persist target is `ai_content`, hard-coded.** `lib/ai/store.ts:191` — `insertContent` is `sb.from('ai_content').insert(row)`, and its idempotent dedup path (`fetchContentIdByGenerationId`) is `sb.from('ai_content').select('id').eq('ai_generation_id', …)`. FR-CORE-4 requires the understanding record to be **its own table, not rows bolted onto `ai_content`**. So Slice 3 must either generalise the gateway's persist path or write the record outside the gateway — and writing it outside forfeits the "log before draft" ordering (`gateway.ts` L89–90) and the unique-violation-then-fetch idempotency that §15 separately mandates for "every generation write in the new domains."
2. **N6's redaction has to happen inside the gateway, and the PRD doesn't say so.** `gateway.ts` L74 renders the prompt from `input`; L107 logs **that same object**. The model needs the submission text; the log must not have it. So redaction is necessarily a task-aware transform between render and log — `input: redactFor(task, input)` — which is a change to the shared gateway affecting `report_card.comment`, `parent_message.draft` and `attendance.assistant`. An engineer who reads §15's bullet ("its `ai_generations` writes carry a content hash") without this may instead pass a hash *as* the input, which silently breaks prompt rendering, or bypass the gateway, which breaks non-negotiable #3.
3. **`AiTask` is a closed union of three literals** (`lib/ai/tasks.ts:10` — `'report_card.comment' | 'parent_message.draft' | 'attendance.assistant'`), and prompts are seeded by migration (`20260718120700_seed_prompts.sql`, plus four `report_card.comment` version migrations). A new task is a type change + a prompt-seed migration + a `prompts` row with a version. Slice 3 says "core service + prompt"; nothing says migration.

Slice 3 is 5–6 days for "core service + prompt + wiring into `report_card.comment` + Tier 1 eval checks." Slice 4 is 2–3 days for five items. Neither contains an hour of gateway work.

**What happens in the real world:** the engineer discovers on day two that the gateway can't persist to their table, and takes the fastest path — a direct insert next to the `ai.run` call. Non-negotiable #3 is now violated, the idempotency key isn't there, and if the response is lost on retry you get two understanding records for one submission with two different verdicts. Which one the teacher approves is a coin flip.

**Fix:** add an explicit requirement — "`lib/ai/gateway.ts`/`store.ts` gain (a) a generalised persist target so a new AI-content domain can be written through the gateway with the same log-before-draft ordering and unique-violation idempotency, and (b) a per-task input/output redaction hook applied between prompt render and log write" — and put its days in Slice 3. Then state that adding `understanding.diagnostic` requires a `tasks.ts` change and a prompt-seed migration following `20260718120700`'s pattern.

---

#### 🟠 V4 — N5's staleness fix is inert. A watched column on the understanding record cannot detect an edit to text on `submissions`.

**Where:** FR-UE-6 (line 319), FR-CORE-1's watched set (line 360), §12's conventions.

FR-CORE-1's trigger fires `before insert or update on <the understanding record>`. `submission_content_fingerprint` is a column on that record, written once at generation time. Correcting the submission prose is an `UPDATE public.submissions` — a different table, no trigger, no fingerprint change. **The watched column can only ever catch someone tampering with the stored hash itself, which is not the threat.**

Round 2's fix had two clauses; v0.4 implemented one:
- ✅ FR-UE-6's cache key is the content hash — this genuinely fixes "a re-request after a correction returns a stale suggestion."
- ❌ *"require the approval path to re-derive and compare it — the same shape as FR-PAY-6."* Dropped. `grep -n "re-derive"` in the PRD returns only FR-PAY-6.

So the 09:00-paste → 09:20-approve → 14:00-correct scenario round 2 described is **unchanged**, and the revision note reports it as closed. Worse, §9.4's capture field lives on `submissions`, whose UPDATE policy is `using (public.is_school_staff(school_id))` — verified — so *any* staff member can rewrite the evidence under an approved record.

**What happens in the real world:** an approved diagnostic saying a child pattern-matched, quoting a sentence, where the quote no longer appears in the submission and the teacher cannot reconstruct why they approved it. Tier 1's verbatim-quote guarantee — the document's best safety property — silently expires the moment the source is edited.

**Fix:** two mechanisms, mirroring FR-PAY-6's own two-moment discipline:
1. **At approve time:** re-derive the fingerprint from the live `submissions` row and refuse the approval on mismatch (the FR-CORE-5 shape, for the *world* rather than the row).
2. **At read/display time (or via an `after update` trigger on `submissions`):** if the live hash no longer matches the record's stored fingerprint, mark the record stale and refuse to serve it as evidence — the same "circumstances changed since you approved this" affordance §13 already requires for payments. An `after update on public.submissions` trigger that demotes dependent records to `draft` is the closest analogue to the guarantee-2 behaviour the codebase already trusts.

Keep the watched column — it is harmless — but stop describing it as the staleness guard.

---

#### 🟠 V5 — FR-UE-5 is P0 and unenforceable. Nothing in the schema expresses "this submission is open-ended written prose."

**Where:** FR-UE-5 (line 318) — acceptance: *"Input validation rejects unsupported submission types before any model call."* Also §9.2, §9.1 item 1, and the §6 KPI that depends on staying in scope.

§9.2 is the best-reasoned section in this document — round 1 called it "genuinely good judgement," and it is. Its entire force comes from FR-UE-5 enforcing it. But I read the schema looking for the field FR-UE-5 would validate, and there isn't one:

- `assignments.kind` is `check (kind in ('homework','classwork','project','assessment','other'))` — pedagogical category, not response format. An MCQ test and an "explain your reasoning" task are both `'assessment'`.
- The DDL comment is explicit that even this is barely populated: *"the v1 UI (mark entry, Screen 3) collects title / out-of / date / term but **no `kind` picker**, so this column needs a default."* Everything is `'assessment'` today.
- `assignments.learning_tags` is reserved and unused (confirmed, and §9.2 correctly says so).
- §9.4's new capture field is free text pasted by a teacher. Presence of text is not evidence of *prose*.

So FR-UE-5 has nothing to validate against, and the engineer's only options are (a) skip it, (b) infer type from the text with a heuristic, or (c) infer it with a model call — which is exactly the "AI bolted on" pattern §9.2 exists to prevent, applied to the guard that protects §9.2.

**What happens in the real world:** a teacher pastes twenty multiple-choice letters, or a Python function, or three words. The engine returns a confident `surface_pattern_matching` verdict with an "evidence citation" that is a quoted fragment of an answer key. Tier 1 passes it (the quote is verbatim). The eval corpus is synthetic prose by construction, so it has never seen this case and never will. A teacher approves it because the format looks right, and it informs a report comment to a parent.

**Fix:** Slice 1 adds a work-type discriminator at the point of capture — a `response_format` (or `work_type`) column with a `check` constraint, set by the same one-field UI addition §9.4 already scopes, defaulting to something the engine **refuses**. FR-UE-5 then validates a real column. This is a one-line addition to a migration Slice 1 is already writing; it costs nothing now and is a schema change with UI blast radius later.

---

### 🟡 WARNING

#### 🟡 V6 — FR-CORE-1's existence check catches renames but not omissions, and the PRD claims it closes "exactly the Case 3 hole."

**Where:** FR-CORE-1's existence-check requirement (line 360).

> *"it must `raise exception` … if any named watched column does not exist on the row it's attached to… a later column rename would otherwise silently stop being watched, reopening exactly the Case 3 hole."*

Correct for renames and typos. It does nothing for the more likely failure: **a `CREATE TRIGGER` whose argument list is simply missing a column that does exist.** Write the `ai_content` trigger with `('body','edited_body','content_type','class_id')` and omit `subject_student_id`, and every column named exists, the existence check passes, and Case 3 — re-pointing an approved row from Child A to Child B — is wide open, exactly as it was before the round-2 review that found it. The current hard-coded implementation cannot have that bug; the generalised one can, and the existence check doesn't stop it.

**Fix:** add an acceptance criterion asserting the *contents* of the argument list, not just the validity of each element — the existing pytest suite can read `pg_trigger.tgargs` directly and assert the `ai_content` trigger's five columns and the understanding record's eight. One test, permanent.

#### 🟡 V7 — The κ kill criterion cannot fire before the money it is supposed to save has been spent.

**Where:** §14 item 7, §6 row 3, §18 Prerequisite #3, §18's slice table.

§14 item 7: *"If Cohen's κ is below 0.6… this feature stops at Slice 3."* But the corpus and the labelling are **Prerequisite #3**, which is the only prerequisite in §18's list with **no statement of what it gates** (Prereq 1 gates "any slice beyond #4"; 2 gates Slice 6; 4 gates Slice 7; 5 and 7 gate Slice 8; 3 gates nothing). Meanwhile Slices 1–3 are marked "Build now," and Prereq 3 is explicitly "not a fixed-days engineering task; depends on teacher availability this PRD does not control."

So the realistic sequence is: build Slices 1–3 (11–14 days), *then* eventually find two teachers, *then* discover κ = 0.45, *then* stop. A kill criterion that fires after the spend is a post-mortem.

**Fix:** state what Prereq 3 gates. My recommendation: the corpus + κ run gates **Slice 3**, not Slice 4 — Slices 1 and 2 (capture column, unique constraint, schema, RLS, trigger generalisation, the two missing Case 4/5 tests) are useful independent of whether the diagnostic framing is measurable, and Slice 3 is where the bet actually gets placed. That makes the kill criterion real and costs 6–8 days of exposure instead of 14.

#### 🟡 V8 — N12(c) is still inconsistent, in the opposite direction, in a bullet that claims to have reconciled it.

**Where:** §6 row 8 (line 150) vs §14's closing paragraph (line 491).

- §6: *"**Excludes** WhatsApp platform fees…, **the payments-reasoning call volume** (estimated separately…), and eval-judge cost."*
- §14: *"**Excluded** from this range…: WhatsApp per-message platform fees… and eval-judge cost. **Estimated separately (not excluded, unlike the two above):** the payments-reasoning call volume."*
- Revision note: *"corrected to state the same thing in both places, N12c."*

They do not state the same thing. One says the payments volume is outside the figure; the other says it is not. (§6 is right on the substance — a payments-surface call cannot be inside a "understanding-engine core only (native web)" figure.) This is small, but it is the same species of error as N1 and V1: a reconciliation asserted rather than re-read after being written.

**Fix:** one clause in §14. And — since the pattern is now three-for-three — a standing habit: when a revision note says "corrected to state the same thing in both places," re-read both places after editing, not before.

#### 🟡 V9 — Residual cross-reference and count errors, including one dangling citation that has survived three audits and one new one introduced this pass.

I re-derived every one of these; none is inherited.

- **Line 444 (§13):** *"given **§9.5's Pattern-A rationale** explicitly contemplates 'hours or days after an event'."* §9.5 is the AI-nativeness boundary; it contains no Pattern-A discussion and the phrase "hours or days after an event" **appears nowhere in this document** — only in round 1's review, quoting v0.2's old §8.6. This is a live dangling citation in a section that ships to `product-designer`. Round 2's W2 audit claimed to have re-checked "every `§N` in the file from scratch" and missed it; so did this pass.
- **Line 108:** "none of the other **fourteen** columns" — the list immediately above it has 16 entries, so it should be fifteen. (The list itself is correct and complete against the DDL. Verified.)
- **Line 558 (§18 Prereq 6):** the enumeration of ADR-009's 13 code citations accounts for **12** — it omits `20260727140000_attendance.sql`'s single citation. And "(migrations + `web/lib/`)" mis-describes the locations: two ADR-009 citations are in `web/app/`, and two of ADR-011's seven are in `web/components/`. The headline figures 13/2/7 and the 7-in-gradebook.sql figure are both **correct** — I counted each per file.
- **Lines 38 and 651:** "20 files" — there are **21**. New this pass. (And see 🟠 V1 for why the glob that produced it is the wrong instrument.)

None of these is dangerous alone. Collectively they say what N14 said: the sweep covers the claims a review challenged, and the claims the revision itself introduces get stated rather than checked. The difference this round is that it is four small ones instead of an entire phantom table — that is real progress, and I want it recorded as such.

### 🔵 NOTE

- **🔵 V10 — the shared helper has no signature, and payments' redraft semantics on `applied`/`apply_failed` are undefined.** FR-CORE-1's "generalized watched-column-checking helper" is buildable (an engineer will land on `(old_row jsonb, new_row jsonb, cols text[]) returns boolean` plus the existence check) — I do **not** think this is a repeat of v0.3's "one generalized trigger" hand-wave, because the boundary of what is shared is now stated in one sentence and the acceptance criterion counts implementations. But FR-CORE-1 also says re-implementation is forbidden for "the redraft-on-edit guarantee," and never says what a watched-column edit on an `applied` payments row should do — redraft an action that has already changed a child's access is not obviously right. Slice 8 is held; resolve it there, not at the keyboard.
- **🔵 V11 — §9.4's capture field is a new, large store of children's own extended writing under `is_school_staff` read *and update* access** (verified: `submissions` has four `is_school_staff` policies, including UPDATE). Round 2 raised this as a NOTE; v0.4 does not address it anywhere. §12's tightened access model protects the *verdict* and leaves the *evidence* on the default. That is probably the right call for coursework — but it should be one stated sentence in §12, because "who can read the AI's assessment of a pupil" and "who can read the pupil's own writing" will be asked in the same security questionnaire, and the honest answers differ.

---

## 4. What I could not break

Specifics, so the Architect can judge whether this pass was real. I attacked each of these directly and failed.

- **The `INV-123` disagreement.** I went at this first and hardest, because a PM pushing back on a reviewer is the highest-leverage place to hide a dodge. It is not a dodge. `git show a816e7e:` and `git show a37c1fe:` of the PRD both return nothing for `INV-123`; the only two occurrences in the repository are in the two reviews. My predecessor invented the attribution. `product-manager` said so, fixed the underlying risk anyway, and did not use the error as cover. That is exactly the right handling and I want it on the record.
- **N12's arithmetic.** I recomputed it from the stated assumptions without looking at the stated answer: \$0.00125–\$0.00245/call, \$0.025 at 20 calls, \$0.0882 at 36, halved under Batch to \$0.0125–\$0.0441. The document says \$0.03–\$0.09 and \$0.013–\$0.044. It derives. More importantly, I stress-tested the *conclusion* against the pricing uncertainty the document honestly flags: even at 4× the assumed unit price the figure is ~\$0.36/student/year, still an order of magnitude under the \$2 bar. The cost conclusion is robust to the one input the document admits it can't verify — which is the right way to be uncertain.
- **N3's split.** I tried to find the place where "two functions sharing a helper" just relocates the contradiction, and it isn't there. The transition graph is in code in both functions; the acceptance criterion counts implementations in the right direction ("not three, not one"); and FR-CORE-1 explicitly names the thing v0.3 got wrong ("must not be attempted at the keyboard"). I also checked the alternative failure — that the split lets payments quietly reintroduce a runtime-data transition graph — and FR-PAY-6 says "declared statically in code," twice.
- **N9's two mechanisms.** I read FR-CORE-5, FR-PAY-6, §13's approval-gate paragraph and §21's glossary entry looking for a sentence that still blurs approve-time and apply-time. There isn't one; all four say it the same way, and FR-CORE-5 explains *why* the v0.3 version was impossible rather than just replacing it.
- **N8 against the real harness.** `run.ts` L87's gate, `judge.ts`'s `buildJudgePrompt` passing `must_mention` verbatim, and `types.ts`'s `EvalExample` shape are all exactly as the PRD describes. §14's rewrite is correct on all three sub-points, including the subtle one (a construction-notes field on a synthetic corpus *is* the label).
- **N10 against the trigger and the server action.** Trigger L227–241 validates only the supplied `approved_by`'s membership role; `approveDraft` L155–160 sets `approved_by: membership.userId` from the session and never reads it from `formData`. FR-PAY-8's three layers are correctly ordered and the generic extension to FR-CORE-1 is the part that matters.
- **N7 and N13's factual corrections.** I read the `submissions` and `staff` DDL myself rather than trusting either. No `submissions_id_school_uq`; no `graded_by` index; `staff_user_id_idx` at `20260718120000_initial_schema.sql:200`; `staff.user_id` nullable. Every stated fact checks out — it is the *policy design* built on them I disagree with (V2), not the facts.
- **The tenant-isolation trace for the native-web path, end to end.** Teacher session → `createClient()` (authenticated, not service) → `ai.run` STEP 1's pre-flight `students` read under the actor's own client → `insertGeneration` under `WITH CHECK is_school_staff(school_id)` → understanding-record insert under its own policy. There is no `service_role` anywhere on the Slice 1–4 path, no application-code `.eq('school_id', …)` substituting for a policy, and the composite-FK chain (`understanding.submission_id` → `submissions(id, school_id)` → `assignments`/`students`) makes a School-A record citing a School-B submission a foreign-key error rather than a policy question. **Slices 1–4 open zero new external attack surfaces, and I could not construct a cross-tenant read through the native-web path.** That was the single most important thing to check and it holds.
- **§3 itself, again.** I re-tested the recommendation to hold Slices 5–8 and it is more right than it was last round, not less: `research/` is still absent (verified — the directory does not exist), `PROGRAM.md` still has no slot, N1's invoicing domain is still unbuilt, and FR-SEC-4 turns out on inspection to need a privilege boundary nobody has built (V0). Every new fact this pass produced argues for the hold.
- **§12's schema conventions against the repo's own skill file.** All six match `.claude/skills/rls-policy-pattern/SKILL.md` — enable *and* force, per-table `revoke all … from anon` in the same migration, `check_rls_coverage()` tail, policies in the same migration, soft-delete-aware `USING`. §12 remains a section an engineer can build from.

---

## 5. Recommendation

**Slices 5–8: unchanged. Do not sequence, do not calendar, do not price.** N1's invoicing domain is still an entire unscoped domain; V0 says FR-SEC-4 needs a privilege boundary that has no precedent in this codebase. Nothing this pass found moved any of them closer.

**Slices 1–4: not ready today, but this is a two-to-three-hour document pass, not a rewrite — and the gap is smaller than either prior round.** I have tried, deliberately, not to default to "one more pass." Here is the honest accounting of what changed my mind and what didn't.

**What changed my mind (and would have let me sign off, if these were the only issues):** the trigger-generalisation contradiction is genuinely resolved (N3); the eval methodology is now correct against the harness it copies (N8); the race guards are two real mechanisms (N9); the enforcement layers are right (N10); the cost figure derives and is robust to its own admitted uncertainty (N12); the payments phantom is fully and honestly disclosed (N1); and the native-web isolation path traces clean end to end with no `service_role` and no app-code filtering. Six months ago this document was three products and a false schema claim. It is now one buildable feature plus three honestly-held ones.

**What stops me, and it is five specific things, all inside Slices 1–3:**

1. **V2 — the read policy locks the approver out of their own approved record** (ungraded submission + `graded_by` keying). Fix: key on `approved_by`/`requested_by`, drop the join and the index. *~30 min of spec.*
2. **V5 — FR-UE-5 is P0 and has no column to validate against.** Fix: a `response_format` discriminator in Slice 1's migration, defaulting to a value the engine refuses. *~15 min of spec, one line of migration.*
3. **V4 — the staleness guard is inert.** Fix: re-derive-and-compare at approve time, plus a stale-on-read (or `after update on submissions`) rule. *~30 min of spec.*
4. **V3 — three unnamed gateway changes.** Fix: one requirement naming the generalised persist target and the per-task redaction hook, and days for it in Slice 3. *~30 min of spec.*
5. **V1 — the test-suite premise.** Fix: name `supabase/tests/test_rls_isolation.py`, scope the P0 test work to Cases 4–5, and — the load-bearing part — add "register the new table in `SCHOOL_SCOPED_TABLES` + `_cross_tenant_insert`" to Slice 2. *~20 min of spec, and it makes Slice 2 cheaper.*

None of those requires re-thinking the feature. Four of the five make the plan smaller. **After those five edits, hand Slices 1–4 to `product-designer` and `fullstack-ai-engineer` without another review pass** — I would not ask for a fourth round on the same document, and I am saying so deliberately rather than hedging. Fold V6–V9 in while you're editing; none of them warrants its own cycle.

**On the revision itself, since bluntness was asked for.** v0.4 did the thing I have been asking for across two rounds: it stopped making blanket verification claims, it cited per claim, and it told a reviewer he was wrong with evidence. Nine of fourteen closed for real. The residual failure mode has changed shape and shrunk — it is no longer "a table that doesn't exist," it is "a search that was scoped wrongly and its result stated as verified." The specific lesson worth internalising, because it produced both V1 and the "20 files" error: **`**/*.test.*` is not this repo's test inventory.** The most important test asset in this codebase is Python, is in `supabase/tests/`, is run by CI on every push, and is named in the project's own skill files — and three consecutive review cycles missed it, including both of mine. That is a research-method fix, not a discipline one.

**Shipping Slices 5–8 as specified would still cost you a school. Slices 1–4, after the five edits above, will not — and they are the ones worth building.**
