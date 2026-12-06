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
from .content import ALL_TRICK_IDS, CHECK, CHECK_IDS, TRICK, TRICK_IDS, ON_SITE, SECRET_SITE


def phi(z):
    """Standard normal cumulative distribution."""
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def people(layout):
    """How many staff must know about the hidden chips."""
    return sum(TRICK[t]["people"] * layout.get(t, 0) for t in ALL_TRICK_IDS)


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

    n = {t: int(layout.get(t, 0)) for t in ALL_TRICK_IDS}
    out = {}
    share = lambda k: min(1.0, k / P.HIDDEN_CHIPS)

    def strength(cid, t):
        lvl = L(cid)
        if not lvl or not n.get(t):
            return 0.0
        table = P.CATCH_INT if scenario == "int" and cid in P.CATCH_INT else P.CATCH
        p = table[cid].get(t, [0, 0, 0])[lvl - 1]
        if cid in P.TAMPERED:
            p *= 1 - s["tamper"]
        if cid == "intel" or (cid == "reg" and scenario == "int" and t in P.SHIPMENT_SIZED):
            p *= share(n[t])               # bigger hidden operations are easier to spot from outside / in the counts
        return p

    for cid in ("reg", "logs", "snap", "intel"):
        miss = 1.0
        table = P.CATCH_INT if scenario == "int" and cid in P.CATCH_INT else P.CATCH
        for t in table[cid]:
            miss *= 1 - strength(cid, t)
        if miss < 1:
            out[cid] = 1 - miss

    on = on_site(layout)                   # extra chips' worth of work at the registered site
    if on and L("pow"):
        out["pow"] = P.CATCH["pow"]["site"][L("pow") - 1] * min(1.0, on / P.POWER_FULL_AT[L("pow")]) * (1 - s["tamper"])

    ppl = people(layout)
    if ppl and L("ins"):
        # Insider reporting = whistleblower programme + staff interviews: each insider might report or slip up.
        out["ins"] = 1 - (1 - insider_chance(s, L("ins"))) ** ppl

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
        "logs": "Attested chip logs show altered records, or tie rented chips to the real owner",
        "snap": "Proof of training links the \"separate\" models",
        "loc": "Location tracking shows moved chips are not where they are registered",
        "taps": "Network taps see traffic from chips that should be quiet",
        "pow": f"Power meters see {on} extra chip{'s' if on != 1 else ''} of electricity at a declared site",
        "ins": f"An insider reports it or slips up in an interview ({ppl} people in on the secret)",
        "kyc": "Cloud customer checks trace the front companies back to the developer",
        "intel": "Spies spot the hidden chips",
    }[cid]


def insider_chance(s, level):
    """Chance one insider gives the secret away: reporting it, or slipping up in an interview."""
    leak = s["leak_per_person"] * level
    slip = s["slip_per_person"] * P.INTERVIEW_MULT[level]
    return 1 - (1 - leak) * (1 - slip)


def resolve(scenario, layout, levels, works=None):
    """Chips on "tamper with or withhold logs" use whichever variant the checks are worse at.
    Returns the layout in engine terms (edit or withhold)."""
    n = int(layout.get("edit", 0))
    base = {t: int(layout.get(t, 0)) for t in ALL_TRICK_IDS}
    if not n:
        return base
    as_edit = {**base, "edit": n, "withhold": 0}
    as_withhold = {**base, "edit": 0, "withhold": n}
    p = lambda lay: combine(check_probabilities(scenario, lay, levels, works))[0]
    return as_withhold if p(as_withhold) < p(as_edit) else as_edit


def detect(scenario, layout, levels, works=None):
    layout = resolve(scenario, layout, levels, works)
    probs = check_probabilities(scenario, layout, levels, works)
    any_, proven = combine(probs)
    miss = 1 - any_
    parts = sorted(
        ({"check": c, "label": label(c, layout), "p": p, "suspicion": c == "intel"} for c, p in probs.items()),
        key=lambda x: -x["p"],
    )
    for x in parts:                      # which of the player's techniques this check would expose
        x["exposes"] = exposes(scenario, layout, levels, works, x["check"])
    tech = {x for x in parts if x["check"] != "ins" for x in x["exposes"]}
    unseen = [t for t in TRICK_IDS if layout.get(t) or (t == "edit" and layout.get("withhold")) if t not in tech]
    variant = "withhold" if layout.get("withhold") else ("edit" if layout.get("edit") else None)
    return {"any": any_, "proven": proven, "miss": miss, "parts": parts, "unseen": unseen, "log_variant": variant}


def exposes(scenario, layout, levels, works, cid):
    """The visible techniques in this layout that check `cid` could catch on its own."""
    out = []
    for t in ALL_TRICK_IDS:
        if layout.get(t) and check_probabilities(scenario, {t: layout[t]}, levels, works).get(cid, 0) > 0:
            v = "edit" if t == "withhold" else t
            if v not in out:
                out.append(v)
    return [t for t in TRICK_IDS if t in out]


@lru_cache(maxsize=1)
def all_layouts():
    """Every way to place the hidden chips across the tricks (252 for 5 chips, 6 tricks)."""
    out = []

    def rec(i, left, cur):
        if i == len(TRICK_IDS) - 1:
            out.append({**cur, TRICK_IDS[i]: left})
            return
        for k in range(left + 1):
            rec(i + 1, left - k, {**cur, TRICK_IDS[i]: k})

    rec(0, P.HIDDEN_CHIPS, {})
    return tuple(out)


ORDER = ["hidden", "relocate", "cloud", "unreg", "edit", "split"]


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


def step_keys(cid, scenario="dom"):
    """Permission keys each step of a check costs (the international registry's first step needs none)."""
    c = CHECK[cid]
    if scenario == "int" and c.get("intl", {}).get("step_keys"):
        return c["intl"]["step_keys"]
    return [c["keys"]] * 3


def keys_used(coins, scenario="dom"):
    return sum(sum(step_keys(cid, scenario)[:level_of(cid, int(coins.get(cid, 0)))]) for cid in CHECK_IDS)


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
    if s["keys"] is not None and keys_used(coins, scenario) > s["keys"]:
        return "That uses more permission keys than the treaty allows."
    return None


# How each check catches a trick, in general terms (used by the "what catches what" map).
HOW = {
    "reg": "Inspectors check that registered chips are where the registry says, and that chips said to be switched off really were",
    "kyc": "Cloud providers verify who their big customers really are, so front companies can be traced back to the developer",
    "logs": "Each chip seals its own records, so doctored records break the seal; on a provider's chips, attestation can also show whose workload ran",
    "snap": "Fingerprints of the model taken during training show that the \"separate\" models came from one run",
    "loc": "Chips answer timed challenges; a chip that answers too slowly can't be where it is registered",
    "taps": "Sealed devices on the cables between chips see training traffic from chips that should be quiet",
    "pow": "Meters on a declared site's electricity supply see the extra load from chips running there",
    "ins": "Someone who knows reports it or slips up in an interview; more chips mean more people in on the secret",
    "intel": "Satellites, cyber and human sources can spot hidden sites, unregistered chips and front companies. Suspicion, not proof",
}


def catch_map(scenario):
    """{trick: [check ids that can catch it]} when every check is fully switched on.
    Worked out by asking the scoring model, so the map always matches the game."""
    full = {cid: 3 for cid in CHECK_IDS}
    def catches(t, c):
        lays = [{"edit": 2}, {"withhold": 2}] if t == "edit" else [{t: 2}]   # the log trick has two variants
        return any(check_probabilities(scenario, lay, full).get(c, 0) > 0 for lay in lays)
    return {t: [c for c in CHECK_IDS if catches(t, c)] for t in TRICK_IDS}
