"""Closed-form detection model.

The Monte Carlo simulation in audit.py draws from exactly these
probabilities, so this module gives the expected result instantly. It is
used where speed matters: scoring all 252 hiding plans for the adaptive
Prover, the live risk readout, and the debrief table. tests/ checks that
it agrees with the simulation.
"""

import math
from functools import lru_cache

from . import params as P
from .content import CHECK, CHECK_IDS, TRICK, TRICK_IDS, ON_SITE, SECRET_SITE


def phi(z):
    """Standard normal cumulative distribution."""
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def people(layout):
    """How many staff must know about the hidden chips."""
    return sum(TRICK[t]["people"] * layout.get(t, 0) for t in TRICK_IDS)


def on_site(layout):
    """Hidden chips drawing power at a declared (metered) site."""
    return sum(layout.get(t, 0) for t in ON_SITE)


def check_probabilities(scenario, layout, levels, works=None):
    """Chance each check catches this layout, as {check_id: probability}."""
    s = P.SCENARIOS[scenario]
    works = CHECK_IDS if works is None else works

    def L(cid):
        if cid not in works:
            return 0
        if cid == "intel" and not s["spies"]:
            return 0
        return int(levels.get(cid, 0))

    n = {t: int(layout.get(t, 0)) for t in TRICK_IDS}
    out = {}

    if L("reg") and (n["withhold"] or n["relocate"]):
        miss = 1.0
        if n["withhold"]:
            miss *= 1 - P.REGISTRY_CONFIRM[L("reg")]
        if n["relocate"]:
            miss *= 1 - P.REGISTRY_FIND_MOVED[L("reg")]
        if miss < 1:
            out["reg"] = 1 - miss

    seal = lambda lvl: P.FEATURE_COVERAGE[lvl] * (1 - s["tamper"])
    falsified = n["edit"] + n["delete"] + n["relocate"]   # moved chips' records falsely claim idle
    if falsified and L("logs"):
        out["logs"] = 1 - (1 - seal(L("logs"))) ** falsified
    if n["split"] and L("snap"):
        out["snap"] = 1 - (1 - seal(L("snap"))) ** n["split"]

    if n["relocate"] and L("loc"):
        # Physics, not secrets: a moved chip cannot answer faster than light allows.
        out["loc"] = 1 - (1 - P.FEATURE_COVERAGE[L("loc")]) ** n["relocate"]

    if L("taps"):
        c = P.TAP_COVERAGE[L("taps")]
        miss = (1 - c) ** (n["edit"] + n["delete"] + n["withhold"])
        miss *= (1 - c * P.TAP_UNREG_FACTOR) ** n["unreg"]
        if miss < 1:
            out["taps"] = 1 - miss

    on = on_site(layout)
    if on and L("pow"):
        sigma = P.POWER_NOISE[L("pow")]
        out["pow"] = phi((P.POWER_PER_CHIP * on - P.POWER_ALARM_SIGMAS * sigma) / sigma)

    ppl = people(layout)
    if ppl and L("wb"):
        out["wb"] = 1 - (1 - s["leak_per_person"] * L("wb")) ** ppl
    if ppl and L("iv"):
        out["iv"] = 1 - (1 - s["slip_per_person"] * P.INTERVIEW_MULT[L("iv")]) ** ppl

    secret = n["hidden"] + n["relocate"]
    if L("intel") and (secret or n["unreg"]):
        miss = 1 - P.SPY_HIDDEN_CAP[L("intel")] * (secret / P.HIDDEN_CHIPS) ** P.SPY_HIDDEN_EXP
        miss *= 1 - P.SPY_UNREG_CAP[L("intel")] * n["unreg"] / P.HIDDEN_CHIPS
        if miss < 1:
            out["intel"] = 1 - miss

    return {k: v for k, v in out.items() if v > 1e-4}


def combine(probs):
    """Turn per-check chances into overall and proven detection."""
    miss_all = 1.0
    miss_proven = 1.0
    for cid, p in probs.items():
        miss_all *= 1 - p
        if cid != "intel":
            miss_proven *= 1 - p
    return 1 - miss_all, 1 - miss_proven


def label(cid, layout):
    """Plain-language description of how a check catches this layout."""
    on, ppl = on_site(layout), people(layout)
    return {
        "reg": "Registry inspections find chips that went silent or went missing",
        "logs": "Signed chip logs show altered or missing records",
        "snap": "Weight snapshots link the \"separate\" models",
        "loc": "Location tracking shows moved chips are not where they are registered",
        "taps": "Network taps see traffic from chips that should be quiet",
        "pow": f"Power meters see {on} extra chip{'s' if on != 1 else ''} of electricity at a declared site",
        "wb": f"A whistleblower reports it ({ppl} people in on the secret)",
        "iv": f"Interviews expose inconsistencies ({ppl} people in on the secret)",
        "intel": "Spies spot the hidden chips",
    }[cid]


def detect(scenario, layout, levels, works=None):
    probs = check_probabilities(scenario, layout, levels, works)
    any_, proven = combine(probs)
    miss = 1 - any_
    parts = sorted(
        ({"check": c, "label": label(c, layout), "p": p, "suspicion": c == "intel"} for c, p in probs.items()),
        key=lambda x: -x["p"],
    )
    return {"any": any_, "proven": proven, "miss": miss, "parts": parts}


@lru_cache(maxsize=1)
def all_layouts():
    """Every way to place the hidden chips across the tricks (462 for 5 chips, 7 tricks)."""
    out = []

    def rec(i, left, cur):
        if i == len(TRICK_IDS) - 1:
            out.append({**cur, TRICK_IDS[i]: left})
            return
        for k in range(left + 1):
            rec(i + 1, left - k, {**cur, TRICK_IDS[i]: k})

    rec(0, P.HIDDEN_CHIPS, {})
    return tuple(out)


ORDER = ["hidden", "relocate", "unreg", "withhold", "delete", "edit", "split"]


def best_plan(scenario, levels, works=None):
    """The adaptive Prover: the layout the setup is least likely to catch.

    Ties go to the plan using the fewest tricks, then to the trick order in
    ORDER, so the same setup always produces the same answer.
    """
    def key(layout):
        any_ = detect(scenario, layout, levels, works)["any"]
        used = [t for t in TRICK_IDS if layout.get(t)]
        first = min(ORDER.index(t) for t in used)
        return (round(any_, 9), len(used), first)

    return min(all_layouts(), key=key)


# Coins, steps and keys ---------------------------------------------------

def level_of(cid, coins):
    c = CHECK[cid]
    if coins < c["dev"]:
        return 0
    return min(3, (coins - c["dev"]) // c["coins"])


def max_coins(cid):
    c = CHECK[cid]
    return c["dev"] + 3 * c["coins"]


def levels_from_coins(coins):
    return {cid: level_of(cid, int(coins.get(cid, 0))) for cid in CHECK_IDS}


def keys_used(coins):
    return sum(CHECK[cid]["keys"] * level_of(cid, int(coins.get(cid, 0))) for cid in CHECK_IDS)


def validate_coins(scenario, coins):
    """Return an error message if this allocation breaks the rules, else None."""
    s = P.SCENARIOS[scenario]
    for cid, v in coins.items():
        if cid not in CHECK:
            return f"Unknown check: {cid}"
        if int(v) < 0 or int(v) > max_coins(cid):
            return f"{CHECK[cid]['name']} cannot take {v} coins."
        if cid == "intel" and not s["spies"] and int(v):
            return "Spies are only available in the international scenario."
    if sum(int(v) for v in coins.values()) > s["coins"]:
        return "That is more coins than you have."
    if s["keys"] is not None and keys_used(coins) > s["keys"]:
        return "That uses more permission keys than the treaty allows."
    return None
