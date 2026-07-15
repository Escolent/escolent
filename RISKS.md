# Risk Register

> Reviewed by `program-director` at the end of every phase.
> A risk with no owner and no mitigation is a wish.

| # | Risk | Impact | Likelihood | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | **Cross-tenant data leak** — School A sees School B's children | 🔴 Company-ending | Low | RLS in DB; staff-reviewer traces isolation every phase; paid external review before first live school | Architect |
| R2 | **Migration corrupts a school's records** | 🔴 Company-ending | Medium | Confidence flags; human review screen; fully reversible migrations; tests before any real data | Engineer |
| R3 | **An AI comment reaches a parent unreviewed and is wrong about a child** | 🔴 Reputation-ending | Medium | Teacher approval is architecturally required, not a setting. Never auto-send. | Engineer |
| R4 | **We miss the January window** | 🟠 Lose a full year | Medium | 4 Dec code-complete; scope-cut order pre-agreed in PROGRAM.md | program-director |
| R5 | **ARPU never grows past ~$25** → $45M company, not a unicorn | 🟠 Strategic | Medium | Ship LMS + finance + admissions modules on schedule; measure ARPU per cohort from year 1 | Architect |
| R6 | **No co-founder found** → weak YC application, no distribution | 🟠 High | Medium | Start the search NOW, not at month six. Test candidates on "get me 10 school conversations." | Architect |
| R7 | **Migration agent doesn't actually work on real school mess** | 🔴 Thesis-ending | Medium | Test on 3 real schools by Week 10. **If it fails, the thesis is wrong — stop and rethink.** | Architect |
| R8 | **Founder burnout / runway pressure → panicked decisions** | 🟠 High | Medium | 40h cap enforced by program-director; ship weekly for visible progress; get one school paying early for certainty | program-director |
| R9 | **A competitor (Scout, Risely, an incumbent) enters the international school segment** | 🟠 Strategic | Medium-High | ~18-month window. Speed is the mitigation. Nothing else is. | Architect |
| R10 | **Security questionnaire blocks a deal** — solo founder, no SOC 2 | 🟠 Sales | High | Answers written in Phase 5; EU hosting; DPA ready; "we never train on your data" | Architect |
| R11 | **Token/AI spend exceeds budget during the build** | 🟡 Cash | Medium | Model-per-agent discipline; don't spawn the full team for small work | program-director |
