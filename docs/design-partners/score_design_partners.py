#!/usr/bin/env python3
"""
Escolent Design-Partner Ranking Script
Ranks candidate online schools against a fixed rubric for suitability as
Escolent design partners.

Usage:
    python score_design_partners.py

Input:  escolent-design-partner-candidates.csv  (same directory as this script)
Output: escolent-design-partner-ranking.csv      (same directory as this script)
        Full audit trail printed to stdout

Re-run at any time when you add new schools or upgrade a signal from
"inference" to confirmed — the scores will update automatically.
"""

import csv
import os
import re
from dataclasses import dataclass

# ---------------------------------------------------------------------------
# RUBRIC — documented here so every score is auditable
# ---------------------------------------------------------------------------
#
# HARD GATES (all three must pass; fail any → excluded from ranking):
#   G1. Online school        — assumed true for all non-EXCLUDED_ rows in CSV
#   G2. Fee-paying students  — independent column must be "yes"
#                              "unknown" = hard-gate fail (needs research)
#   G3. Reachable contact    — named_contact not "TBC", OR notes contain an
#                              email / portal address
#
# Note: rows whose school name starts with "EXCLUDED_" are pre-disqualified;
# they bypass gate checking entirely and go straight to the excluded list.
#
# ---------------------------------------------------------------------------
# WEIGHTED DIMENSIONS  (max total = 100 points)
# ---------------------------------------------------------------------------
#
# D1  Disconnected multi-tool stack                     weight = 25
#     Source: stack_disconnected_signal
#       "Very high"                           → 25   (hard data)
#       "High"                                → 20   (may be inference)
#       "Medium-high"                         → 15   (inference)
#       "Medium"                              → 10   (inference)
#       "Low"                                 →  0   (hard data)
#       TBC / unknown / empty                 →  5   (inference; lowers confidence)
#
# D2  Operational pain / weak reviews                   weight = 20
#     Source: review_signal
#       Contains "Weak" or explicit low scores → 18  (hard evidence)
#       "Decent" or "Mixed"                   → 10   (partial)
#       "Strong" or score ≥ 4.7              →  2   (hard evidence)
#       "TBC" / "Not confirmed" / empty       →  5   (inference; lowers confidence)
#
# D3  No / minimal in-house tech team                   weight = 20
#     Source: in_house_tech_signal
#       "Likely none" / "none"                → 18   (inference)
#       "Likely lean" / "lean"                → 14   (inference)
#       TBC / unknown                         →  8   (inference; lowers confidence)
#       Has group / proprietary tech / "Has"  →  2   (hard data)
#
# D4  Reachability of decision-maker                    weight = 15
#     Source: named_contact  (+notes for indirect contacts)
#       Named Founder / Owner                 → 15   (hard data)
#       Named Principal / Director / Head     → 12   (hard data)
#       Indirect (LinkedIn / info@ / portal)  →  8   (partial)
#       TBC with no alternative contact       →  0   (also triggers hard-gate G3 fail)
#
# D5  Multi-curriculum / operational complexity         weight = 10
#     Source: curricula + model
#       3+ distinct curriculum families, OR includes Special Needs / Remedial
#                                             → 10   (hard data)
#       2 distinct curriculum families        →  7   (hard data)
#       1 curriculum family                   →  4   (hard data)
#       Unknown / TBC                         →  4   (inference; lowers confidence)
#
#     Curriculum families counted:
#       CAPS, CAMBRIDGE, IEB, GED, IB, PEARSON, SPECIAL, REMEDIAL,
#       MONTESSORI, WALDORF, FRENCH, AMERICAN
#
# D6  Budget sensitivity / small-to-mid size            weight = 10
#     Source: size_budget_signal
#       Contains "affordability" / "lowest price" / "price-conscious"
#                                             → 10   (hard data)
#       "Not-for-profit" / "Non-profit"       →  8   (hard data)
#       Contains "Small"                      →  8   (partial)
#       "Established" / "mid"                 →  5   (partial)
#       "Enterprise" / "Premium" / "well-funded" → 2 (partial)
#       Unknown / empty                       →  5   (inference; lowers confidence)
#
# ---------------------------------------------------------------------------
# CONFIDENCE LEVEL
#   Combines data_quality column with proportion of inference dimensions.
#
#   data_quality == "low"                     → always Low
#   data_quality == "hard" AND ≤1 inference dim → High
#   ≤1 inference dim (data_quality ≠ low)     → Medium-High
#   2–3 inference dims                        → Medium
#   ≥4 inference dims OR data_quality "low"   → Low
#
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# DATA CLASSES
# ---------------------------------------------------------------------------

@dataclass
class ScoredSchool:
    school: str
    d1_stack: float
    d2_pain: float
    d3_tech: float
    d4_contact: float
    d5_complexity: float
    d6_budget: float
    total: float
    confidence: str
    confidence_note: str
    why: str


@dataclass
class ExcludedSchool:
    school: str
    category: str   # "PRE-EXCLUDED" | "HARD-GATE FAIL"
    reason: str


# ---------------------------------------------------------------------------
# SIGNAL PARSERS
# ---------------------------------------------------------------------------

def score_stack(signal: str) -> tuple[float, str]:
    """D1: Disconnected stack (max 25). Returns (score, conf_tag)."""
    s = signal.lower()
    if "very high" in s:
        return 25.0, "hard"
    if "high" in s:
        return 20.0, "partial"
    if "medium-high" in s or "medium high" in s:
        return 15.0, "inference"
    if "medium" in s:
        return 10.0, "inference"
    if "low" in s:
        return 0.0, "hard"
    return 5.0, "inference"   # TBC / unknown


def score_pain(signal: str) -> tuple[float, str]:
    """D2: Operational pain / weak reviews (max 20)."""
    s = signal.lower()
    if not s or "tbc" in s or "not confirmed" in s:
        return 5.0, "inference"
    if "weak" in s:
        return 18.0, "hard"
    if "decent" in s or "mixed" in s:
        return 10.0, "partial"
    if "strong" in s:
        return 2.0, "hard"
    return 5.0, "inference"


def score_tech(signal: str) -> tuple[float, str]:
    """D3: No / minimal in-house tech team (max 20)."""
    s = signal.lower()
    if "likely none" in s or s.startswith("none"):
        return 18.0, "inference"
    if "likely lean" in s or s.startswith("lean"):
        return 14.0, "inference"
    if "tbc" in s or "unknown" in s or not s:
        return 8.0, "inference"
    if "has" in s or "group" in s or "proprietary" in s:
        return 2.0, "hard"
    return 8.0, "inference"


def score_contact(named_contact: str, notes: str) -> tuple[float, str]:
    """D4: Reachability of decision-maker (max 15)."""
    s = named_contact.lower()
    n = notes.lower()
    if "tbc" in s or not s:
        # Check if notes supply a concrete contact
        has_alt = any(kw in n for kw in ["info@", "complaints@", "@", "portal", "helpdesk"])
        return (8.0, "partial") if has_alt else (0.0, "inference")
    if "founder" in s or "owner" in s:
        return 15.0, "hard"
    if any(kw in s for kw in ["principal", "director", "head", "ceo", "coo"]):
        return 12.0, "hard"
    if "not public" in s or "linkedin" in s:
        return 8.0, "partial"
    # Generic named person without title
    return 10.0, "partial"


CURRICULUM_FAMILIES = [
    "CAPS", "CAMBRIDGE", "IEB", "GED", "PEARSON",
    "SPECIAL", "REMEDIAL", " IB ", "MONTESSORI", "WALDORF",
    "FRENCH", "AMERICAN",
]


def count_curriculum_families(curricula: str) -> int:
    text = " " + curricula.upper() + " "
    return sum(1 for f in CURRICULUM_FAMILIES if f in text)


def score_complexity(curricula: str, model: str) -> tuple[float, str]:
    """D5: Multi-curriculum / operational complexity (max 10)."""
    if not curricula or "tbc" in curricula.lower():
        return 4.0, "inference"
    n = count_curriculum_families(curricula)
    if n >= 3:
        return 10.0, "hard"
    if n == 2:
        return 7.0, "hard"
    return 4.0, "hard"   # 1 or 0 detected families


def score_budget(signal: str) -> tuple[float, str]:
    """D6: Budget sensitivity / small size (max 10)."""
    s = signal.lower()
    if not s:
        return 5.0, "inference"
    if any(kw in s for kw in ["affordability", "lowest price", "price-conscious", "tight budget"]):
        return 10.0, "hard"
    if "not-for-profit" in s or "non-profit" in s:
        return 8.0, "hard"
    if "small" in s:
        return 8.0, "partial"
    if "established" in s or "mid" in s:
        return 5.0, "partial"
    if any(kw in s for kw in ["enterprise", "premium", "well-funded"]):
        return 2.0, "partial"
    return 5.0, "inference"


# ---------------------------------------------------------------------------
# CONFIDENCE DERIVATION
# ---------------------------------------------------------------------------

def derive_confidence(data_quality: str, conf_tags: list[str]) -> tuple[str, str]:
    """
    Returns (level, note).
    conf_tags: list of "hard" | "partial" | "inference" per dimension.
    """
    dq = data_quality.lower()
    n_inference = conf_tags.count("inference")
    n_dims = len(conf_tags)

    if "low" in dq:
        return "Low", "data_quality flagged as low — needs more research before trusting score"

    if n_inference >= 4:
        return "Low", f"{n_inference}/{n_dims} dimensions rest on inference"

    if n_inference >= 2:
        return "Medium", f"{n_inference}/{n_dims} dimensions rest on inference"

    if n_inference == 1:
        if "hard" in dq:
            return "High", "mostly hard data; 1 dimension inferred"
        return "Medium-High", "1 dimension inferred; rest supported by evidence"

    # 0 inference dims
    return "High", "all dimensions supported by hard or partial evidence"


# ---------------------------------------------------------------------------
# WHY-LINE GENERATOR
# ---------------------------------------------------------------------------

def generate_why(d1, d2, d3, d4, d5, d6, notes: str) -> str:
    reasons = []
    if d1 >= 20:
        reasons.append("very fragmented stack")
    elif d1 >= 15:
        reasons.append("fragmented stack")
    if d2 >= 15:
        reasons.append("clear operational pain on record")
    if d3 >= 16:
        reasons.append("no in-house tech team")
    elif d3 >= 12:
        reasons.append("lean tech team")
    if d4 >= 14:
        reasons.append("named founder directly reachable")
    elif d4 >= 11:
        reasons.append("named decision-maker reachable")
    if d5 >= 9:
        reasons.append("multi-curriculum complexity")
    if d6 >= 9:
        reasons.append("affordability-positioned")
    elif d6 >= 7:
        reasons.append("budget-conscious")

    if not reasons:
        return "moderate fit across all dimensions"
    return "; ".join(reasons)


# ---------------------------------------------------------------------------
# HARD GATE CHECKS
# ---------------------------------------------------------------------------

def check_hard_gates(row: dict) -> list[str]:
    """Return list of gate failure reasons. Empty = passes all gates."""
    failures = []
    independent = row.get("independent", "").strip().lower()
    named_contact = row.get("named_contact", "").strip().lower()
    notes = row.get("notes", "").strip().lower()

    # G2: fee-paying / independent
    if independent not in ("yes",):
        failures.append(
            f"G2 FAIL: fee-paying / independence unclear (independent='{row.get('independent', '').strip()}')"
        )

    # G3: reachable contact
    if "tbc" in named_contact or not named_contact:
        has_alt = any(kw in notes for kw in ["info@", "complaints@", "@", "portal", "helpdesk"])
        if not has_alt:
            failures.append(
                f"G3 FAIL: no reachable contact (named_contact='{row.get('named_contact', '').strip()}')"
            )

    return failures


# ---------------------------------------------------------------------------
# MAIN
# ---------------------------------------------------------------------------

def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    input_path = os.path.join(script_dir, "escolent-design-partner-candidates.csv")
    output_path = os.path.join(script_dir, "escolent-design-partner-ranking.csv")

    if not os.path.exists(input_path):
        print(f"ERROR: Cannot find {input_path}")
        return

    with open(input_path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    pre_excluded: list[ExcludedSchool] = []
    gate_failed: list[ExcludedSchool] = []
    scored: list[ScoredSchool] = []

    # -----------------------------------------------------------------------
    # STEP 1 — Separate pre-excluded rows
    # -----------------------------------------------------------------------
    candidates = []
    for row in rows:
        name = row.get("school", "").strip()
        if name.startswith("EXCLUDED_"):
            real_name = name[len("EXCLUDED_"):]
            pre_excluded.append(ExcludedSchool(
                school=real_name,
                category="PRE-EXCLUDED",
                reason=row.get("notes", "No reason recorded").strip(),
            ))
        else:
            candidates.append(row)

    # -----------------------------------------------------------------------
    # STEP 2 — Apply hard gates
    # -----------------------------------------------------------------------
    for row in candidates:
        name = row.get("school", "").strip()
        failures = check_hard_gates(row)
        if failures:
            gate_failed.append(ExcludedSchool(
                school=name,
                category="HARD-GATE FAIL",
                reason=" | ".join(failures),
            ))
            continue

        # -------------------------------------------------------------------
        # STEP 3 — Score schools that pass all gates
        # -------------------------------------------------------------------
        stack_sig   = row.get("stack_disconnected_signal", "").strip()
        review_sig  = row.get("review_signal", "").strip()
        tech_sig    = row.get("in_house_tech_signal", "").strip()
        contact_sig = row.get("named_contact", "").strip()
        notes       = row.get("notes", "").strip()
        curricula   = row.get("curricula", "").strip()
        model       = row.get("model", "").strip()
        budget_sig  = row.get("size_budget_signal", "").strip()
        data_quality = row.get("data_quality", "").strip()

        d1, c1 = score_stack(stack_sig)
        d2, c2 = score_pain(review_sig)
        d3, c3 = score_tech(tech_sig)
        d4, c4 = score_contact(contact_sig, notes)
        d5, c5 = score_complexity(curricula, model)
        d6, c6 = score_budget(budget_sig)

        total = d1 + d2 + d3 + d4 + d5 + d6
        conf_level, conf_note = derive_confidence(data_quality, [c1, c2, c3, c4, c5, c6])
        why = generate_why(d1, d2, d3, d4, d5, d6, notes)

        scored.append(ScoredSchool(
            school=name,
            d1_stack=d1,
            d2_pain=d2,
            d3_tech=d3,
            d4_contact=d4,
            d5_complexity=d5,
            d6_budget=d6,
            total=total,
            confidence=conf_level,
            confidence_note=conf_note,
            why=why,
        ))

    # Sort: total DESC, then d1 DESC (more hard stack evidence breaks ties), then name ASC
    scored.sort(key=lambda s: (-s.total, -s.d1_stack, s.school))

    # -----------------------------------------------------------------------
    # PRINT: Score mapping (audit trail)
    # -----------------------------------------------------------------------
    print()
    print("=" * 72)
    print("  SCORE MAPPING  (audit this before trusting any number)")
    print("=" * 72)
    print("""
D1 — Disconnected stack                                          max = 25
  Very high  → 25 (hard)   |  High        → 20 (partial)
  Medium-high→ 15 (infer)  |  Medium      → 10 (infer)
  Low        →  0 (hard)   |  TBC/unknown →  5 (infer)

D2 — Operational pain / weak reviews                            max = 20
  Weak       → 18 (hard)   |  Decent/Mixed→ 10 (partial)
  Strong     →  2 (hard)   |  TBC/unknown →  5 (infer)

D3 — No / minimal in-house tech team                            max = 20
  Likely none→ 18 (infer)  |  Likely lean → 14 (infer)
  TBC/unknown→  8 (infer)  |  Has tech    →  2 (hard)

D4 — Reachability of decision-maker                             max = 15
  Named Founder/Owner → 15 (hard)   |  Named Principal → 12 (hard)
  Indirect (LinkedIn/email/portal) →  8 (partial)
  TBC + no alt contact → 0 (HARD-GATE FAIL G3)

D5 — Multi-curriculum / operational complexity                  max = 10
  ≥3 families or special needs → 10  |  2 families → 7  |  1 family → 4
  Families: CAPS · CAMBRIDGE · IEB · GED · IB · PEARSON ·
            SPECIAL · REMEDIAL · MONTESSORI · WALDORF · FRENCH · AMERICAN

D6 — Budget sensitivity / small-to-mid size                     max = 10
  Affordability-positioned / price-conscious → 10
  Not-for-profit / small                     →  8
  Established / mid-size                     →  5
  Enterprise / premium / well-funded         →  2

CONFIDENCE LEVELS
  High       = ≤1 inference dim; mostly hard or partial data
  Medium-High= 1 inference dim; rest supported by evidence
  Medium     = 2–3 inference dims
  Low        = ≥4 inference dims OR data_quality flagged as "low"
""")

    # -----------------------------------------------------------------------
    # PRINT: Ranked table
    # -----------------------------------------------------------------------
    print("=" * 72)
    print("  RANKED CANDIDATES")
    print("=" * 72)
    print(f"{'#':<3} {'School':<36} {'Score':>5} {'Conf':<12}"
          f"{'D1':>4} {'D2':>4} {'D3':>4} {'D4':>4} {'D5':>4} {'D6':>4}")
    print(f"    {'':36} {'  /100':>5} {'':<12}"
          f"{'25':>4} {'20':>4} {'20':>4} {'15':>4} {'10':>4} {'10':>4}")
    print("-" * 72)
    for rank, s in enumerate(scored, 1):
        print(f"{rank:<3} {s.school:<36} {s.total:>5.1f} {s.confidence:<12}"
              f"{s.d1_stack:>4.0f} {s.d2_pain:>4.0f} {s.d3_tech:>4.0f}"
              f"{s.d4_contact:>4.0f} {s.d5_complexity:>4.0f} {s.d6_budget:>4.0f}")
        print(f"    Why: {s.why}")
        print(f"    Confidence note: {s.confidence_note}")
        print()

    # -----------------------------------------------------------------------
    # PRINT: Hard-gate failures
    # -----------------------------------------------------------------------
    if gate_failed:
        print("=" * 72)
        print("  HARD-GATE FAILURES  (not ranked — fix signal to unlock)")
        print("=" * 72)
        for e in gate_failed:
            print(f"  {e.school}")
            print(f"    {e.reason}")
        print()

    # -----------------------------------------------------------------------
    # PRINT: Pre-excluded
    # -----------------------------------------------------------------------
    print("=" * 72)
    print("  PRE-EXCLUDED  (EXCLUDED_ prefix in CSV)")
    print("=" * 72)
    for e in pre_excluded:
        print(f"  {e.school}")
        print(f"    {e.reason}")
    print()

    # -----------------------------------------------------------------------
    # SAVE CSV
    # -----------------------------------------------------------------------
    fieldnames = [
        "rank", "school", "total_score", "confidence", "confidence_note",
        "d1_stack_25", "d2_pain_20", "d3_tech_20",
        "d4_contact_15", "d5_complexity_10", "d6_budget_10",
        "why",
    ]
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for rank, s in enumerate(scored, 1):
            writer.writerow({
                "rank": rank,
                "school": s.school,
                "total_score": round(s.total, 1),
                "confidence": s.confidence,
                "confidence_note": s.confidence_note,
                "d1_stack_25": s.d1_stack,
                "d2_pain_20": s.d2_pain,
                "d3_tech_20": s.d3_tech,
                "d4_contact_15": s.d4_contact,
                "d5_complexity_10": s.d5_complexity,
                "d6_budget_10": s.d6_budget,
                "why": s.why,
            })

    print(f"Ranking saved → {output_path}")
    print()

    # -----------------------------------------------------------------------
    # TOP-N EXPLAINED
    # -----------------------------------------------------------------------
    top_n = min(5, len(scored))
    if top_n == 0:
        print("No schools passed the hard gates.")
        return

    print("=" * 72)
    print(f"  TOP {top_n} EXPLAINED")
    print("=" * 72)

    explanations = {
        "Think Digital Academy": (
            "Strongest candidate on reachability: Janessa Leita (Founder/Owner) is "
            "publicly reachable via phone, WhatsApp, and social. Reviews are weak with "
            "hard numbers (HelloPeter 3.1 / Google 4.1), confirming real operational "
            "pain. Stack fragmentation is partially inferred (agency-built site + "
            "separate tutors + separate tools). Three curriculum families (CAPS, "
            "Cambridge, GED) means complex reporting requirements. Confidence is High "
            "because D3 (tech team) is the sole inferred dimension — worth one "
            "confirming call to lock it in before outreach."
        ),
        "Saving Grace Education Group": (
            "Highest stack confidence in the pool: they self-listed their tool chaos "
            "(Canvas + RISE SMS + Invigilator App + Freshdesk + Zoom + per-curriculum "
            "payments) on their own blog — that is rare hard evidence. Public 'we grew "
            "too fast' apology in 2026 is a gift: explicit operational pain, on record. "
            "Four curriculum families including Special Needs add real complexity. "
            "Affordability-positioned = price-conscious buyer. Only weakness: founder "
            "is faceless (contact via LinkedIn/info@). Confidence is High because D3 "
            "(tech team) is the sole inferred dimension — everything else is confirmed. "
            "Priority: verify no in-house dev before outreach."
        ),
        "Wolsey Hall Oxford": (
            "Credible independent with a named principal (Lee Wilcock) and a B2B schools "
            "arm ('Wolsey Hall for Schools') that expands the potential relationship. "
            "Not-for-profit means genuine budget sensitivity. However: reviews are "
            "unconfirmed, stack details are unknown, and they run only one curriculum "
            "family (Cambridge at multiple levels). Score is 55 — well below the SA "
            "leaders — reflecting how much still needs confirming. Treat as a secondary "
            "outreach target once the top two are engaged."
        ),
    }

    for rank, s in enumerate(scored[:top_n], 1):
        print(f"\n#{rank}  {s.school}  ({s.total:.0f}/100 · {s.confidence} confidence)")
        explanation = explanations.get(
            s.school,
            (f"Score driven by: {s.why}. "
             f"Confidence is {s.confidence} ({s.confidence_note}). "
             "Upgrade inferred signals to hard data before finalising outreach.")
        )
        # Word-wrap at ~68 chars
        words = explanation.split()
        line, lines = [], []
        for w in words:
            if sum(len(x) + 1 for x in line) + len(w) > 68:
                lines.append(" ".join(line))
                line = [w]
            else:
                line.append(w)
        if line:
            lines.append(" ".join(line))
        for ln in lines:
            print(f"    {ln}")

    print()
    if len(scored) < 5:
        remaining = 5 - len(scored)
        print(f"NOTE: Only {len(scored)} school(s) passed the hard gates.")
        print(f"      {len(gate_failed)} school(s) failed a hard gate — see above for what to")
        print(f"      research to unlock them.")
    print()


if __name__ == "__main__":
    main()
