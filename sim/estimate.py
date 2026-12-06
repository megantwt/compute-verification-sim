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
    """Standard normal cumulative distribution function.

    Pseudocode:
        return 0.5 * (1 + erf(z / sqrt(2)))
    """
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def people(layout):
    """How many staff must know about the hidden chips for this plan.

    Pseudocode:
        total = 0
        for each trick:
            total += (people that trick needs per chip) * (chips on that trick)
        return total
    """
    return sum(TRICK[t]["people"] * layout.get(t, 0) for t in ALL_TRICK_IDS)


def on_site(layout):
    """How many hidden chips are running at the declared (metered) site.

    Pseudocode:
        return the number of chips on the on-site tricks (tamper/withhold logs, unregistered chips)
    """
    return sum(layout.get(t, 0) for t in ON_SITE)


def check_probabilities(scenario, layout, levels, works=None):
    """The core model: the chance each funded check catches this hiding plan.

    Pseudocode:
        L(check) = the check's step (0 if unfunded, failed in development, or spies outside the international game)
        for each "table" check (registry, attested logs, proof of training, intelligence):
            miss = 1
            for each trick the table lists for that check:
                p = table[check][trick][step - 1]          (international table where it differs)
                if the check relies on the chips' own records: p = p * (1 - chance the state tampers)
                if intelligence, or the international registry against a size-sensitive trick:
                    p = p * (chips on that trick / 5)        (bigger hidden operations are easier to spot)
                miss = miss * (1 - p)                      (needs every trick to slip past)
            chance[check] = 1 - miss
        if power metering is funded and some hidden chips run at the declared site:
            chance["pow"] = base rate for the step * min(1, on-site chips / chips needed for a full signal) * (1 - tamper)
        if insider reporting is funded and anyone knows:
            chance["ins"] = 1 - (1 - chance one person talks) ^ (number of people who know)
        return the chances above 0.01%
    """
    s = P.SCENARIOS[scenario]
    works = CHECK_IDS if works is None else works

    def L(cid):
        """The step a check works at here: 0 if unfunded, failed in development, or spies outside the international game."""
        if cid not in works:
            return 0
        if cid == "intel" and not s["spies"]:
            return 0
        return int(levels.get(cid, 0))

    n = {t: int(layout.get(t, 0)) for t in ALL_TRICK_IDS}
    out = {}
    share = lambda k: min(1.0, k / P.HIDDEN_CHIPS)

    def strength(cid, t):
        """Chance one check catches the chips on one trick (see the pseudocode above)."""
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
    """Combine each check's chance into an overall chance, and a chance backed by shareable proof.

    Pseudocode:
        miss_all = product of (1 - p) over every check
        miss_proven = product of (1 - p) over every check except intelligence
        return 1 - miss_all, 1 - miss_proven
    """
    miss_all = 1.0
    miss_proven = 1.0
    for cid, p in probs.items():
        miss_all *= 1 - p
        if cid != "intel":
            miss_proven *= 1 - p
    return 1 - miss_all, 1 - miss_proven


def label(cid, layout):
    """A plain-language sentence for how a check catches this plan (used in the audit's raw results).

    Pseudocode:
        look up the sentence for this check, filling in the on-site chip count or number of people
    """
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
    """Chance that one person who knows gives the secret away.

    Pseudocode:
        leak = chance per person of reporting it * step
        slip = chance per person of slipping up in an interview * interview multiplier for the step
        return 1 - (1 - leak) * (1 - slip)                (they either report it, or slip up, or both)
    """
    leak = s["leak_per_person"] * level
    slip = s["slip_per_person"] * P.INTERVIEW_MULT[level]
    return 1 - (1 - leak) * (1 - slip)


def resolve(scenario, layout, levels, works=None):
    """Decide whether "tamper with or withhold logs" chips edit their logs or withhold them.

    The Developer uses whichever form the current checks are worse at catching.

    Pseudocode:
        n = chips on "tamper with or withhold logs"
        if n == 0: return the plan unchanged
        as_edit = the plan with those n chips editing their logs
        as_withhold = the plan with those n chips handing over no logs
        return whichever of the two has the lower overall chance of being caught
    """
    n = int(layout.get("edit", 0))
    base = {t: int(layout.get(t, 0)) for t in ALL_TRICK_IDS}
    if not n:
        return base
    as_edit = {**base, "edit": n, "withhold": 0}
    as_withhold = {**base, "edit": 0, "withhold": n}
    p = lambda lay: combine(check_probabilities(scenario, lay, levels, works))[0]
    return as_withhold if p(as_withhold) < p(as_edit) else as_edit


def detect(scenario, layout, levels, works=None):
    """Full result for a hiding plan: overall chance, each check's chance, what it exposes, and what nothing sees.

    Pseudocode:
        layout = resolve(...)                          (pick the edit or withhold form)
        chances = check_probabilities(...)
        overall, proven = combine(chances)
        parts = one entry per check, sorted from most to least likely to catch the plan
        for each part: part.exposes = the tricks that check could catch on its own (exposes())
        unseen = tricks in the plan that no check except insiders exposes
        return overall, proven, chance of slipping through, parts, unseen, and which log form was used
    """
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
    """Which of the plan's tricks a single check could catch on its own.

    Pseudocode:
        for each trick in the plan:
            if check_probabilities(this trick's chips alone)[check] > 0:
                add it (counting "withhold" as "tamper with or withhold logs")
        return them in game order
    """
    out = []
    for t in ALL_TRICK_IDS:
        if layout.get(t) and check_probabilities(scenario, {t: layout[t]}, levels, works).get(cid, 0) > 0:
            v = "edit" if t == "withhold" else t
            if v not in out:
                out.append(v)
    return [t for t in TRICK_IDS if t in out]


@lru_cache(maxsize=1)
def all_layouts():
    """Every way to spread the 5 hidden chips across the 6 tricks (252 plans), computed once.

    Pseudocode:
        rec(trick i, chips left, plan so far):
            if i is the last trick: give it all the chips left and save the plan
            else: for k = 0 .. chips left: rec(i + 1, chips left - k, plan with k chips on trick i)
        rec(first trick, 5, empty plan)
        return all saved plans
    """
    out = []

    def rec(i, left, cur):
        """Recursive helper for all_layouts: place chips on trick i, then the rest on later tricks."""
        if i == len(TRICK_IDS) - 1:
            out.append({**cur, TRICK_IDS[i]: left})
            return
        for k in range(left + 1):
            rec(i + 1, left - k, {**cur, TRICK_IDS[i]: k})

    rec(0, P.HIDDEN_CHIPS, {})
    return tuple(out)


ORDER = ["hidden", "relocate", "cloud", "unreg", "edit", "split"]


def best_plan(scenario, levels, works=None):
    """The adaptive Developer: the hiding plan a regulator's setup is least likely to catch.

    Pseudocode:
        for each of the 252 plans:
            score = (overall chance of being caught,
                     number of tricks used,           (tie-break: fewer tricks)
                     position of its first trick in ORDER)
        return the plan with the lowest score
    """
    def key(layout):
        """Sort key for best_plan: (chance of being caught, tricks used, position of first trick in ORDER)."""
        any_ = detect(scenario, layout, levels, works)["any"]
        used = [t for t in TRICK_IDS if layout.get(t)]
        first = min(ORDER.index(t) for t in used)
        return (round(any_, 9), len(used), first)

    return min(all_layouts(), key=key)


# Coins, steps and keys ---------------------------------------------------

def level_of(cid, coins):
    """How many steps of a check a number of coins buys.

    Pseudocode:
        if coins < the check's development cost: return 0
        return min(3, (coins - development cost) // coins per step)
    """
    c = CHECK[cid]
    if coins < c["dev"]:
        return 0
    return min(3, (coins - c["dev"]) // c["coins"])


def max_coins(cid):
    """The most coins a check can take (development cost plus all 3 steps).

    Pseudocode:
        return development cost + 3 * coins per step
    """
    c = CHECK[cid]
    return c["dev"] + 3 * c["coins"]


def levels_from_coins(coins):
    """Turn a coin allocation into the step each check reaches.

    Pseudocode:
        return {check: level_of(check, coins on that check)} for every check
    """
    return {cid: level_of(cid, int(coins.get(cid, 0))) for cid in CHECK_IDS}


def step_keys(cid, scenario="dom"):
    """Permission keys each of a check's 3 steps costs.

    Pseudocode:
        if international and the check has its own key costs (the registry's first step needs none):
            return those
        return [the check's key cost] * 3
    """
    c = CHECK[cid]
    if scenario == "int" and c.get("intl", {}).get("step_keys"):
        return c["intl"]["step_keys"]
    return [c["keys"]] * 3


def keys_used(coins, scenario="dom"):
    """Total permission keys an allocation uses.

    Pseudocode:
        total = 0
        for each check:
            total += keys for each step that check's coins switch on
        return total
    """
    return sum(sum(step_keys(cid, scenario)[:level_of(cid, int(coins.get(cid, 0)))]) for cid in CHECK_IDS)


def validate_coins(scenario, coins):
    """Check a regulator's coin allocation against the rules; return an error message or None.

    Pseudocode:
        for each check in the allocation:
            unknown check -> error
            negative coins, or more than max_coins -> error
            spies funded outside the international game -> error
        more coins than the budget -> error
        more permission keys than the treaty allows -> error
        otherwise return None
    """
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
    """Which checks can catch each trick at all, with every check fully switched on.

    Pseudocode:
        full = every check at step 3
        for each trick:
            forms = both forms for the log trick (edit and withhold), else the trick itself
            list the checks with a chance above 0 against any form, using check_probabilities
        return {trick: [checks]}
    """
    full = {cid: 3 for cid in CHECK_IDS}
    def catches(t, c):
        """Helper for catch_map: can this check catch this trick in any form?"""
        lays = [{"edit": 2}, {"withhold": 2}] if t == "edit" else [{t: 2}]   # the log trick has two variants
        return any(check_probabilities(scenario, lay, full).get(c, 0) > 0 for lay in lays)
    return {t: [c for c in CHECK_IDS if catches(t, c)] for t in TRICK_IDS}
