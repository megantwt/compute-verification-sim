"""Closed-form detection model.

The Monte Carlo simulation in audit.py draws from exactly these
probabilities, so this module gives the expected result instantly. It is
used where speed matters: scoring all 252 hiding plans for the adaptive
Prover, the live risk readout, and the debrief table. tests/ checks that
it agrees with the simulation.
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

import math
from functools import lru_cache

from . import params as P
from .content import ALL_TRICK_IDS, CHECK, CHECK_IDS, TRICK, TRICK_IDS, ON_SITE, SECRET_SITE


def phi(z):
    """Standard normal cumulative distribution function.

    Args:
        z (float): a value on the standard normal scale.
    Returns:
        float: the probability (0-1) of a standard normal value below z.
    Uses: math.erf(), math.sqrt().

    Pseudocode:
        return 0.5 * (1 + erf(z / sqrt(2)))
    """
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def people(layout):
    """How many staff must know about the hidden chips for this plan.

    Args:
        layout (dict[str, int]): chips on each trick, e.g. {"split": 2, "hidden": 3}.
    Returns:
        int: the number of people in on the secret.
    Uses: content.TRICK (dict: trick id -> trick dict with a "people" count per chip).

    Pseudocode:
        total = 0                                       # running sum (int)
        for each trick id t in ALL_TRICK_IDS (list of str):
            total += TRICK[t]["people"] * layout.get(t, 0)   # people per chip x chips (0 if absent)
        return total                                    # written with sum() over a generator
    """
    return sum(TRICK[t]["people"] * layout.get(t, 0) for t in ALL_TRICK_IDS)


def on_site(layout):
    """How many hidden chips are running at the declared (metered) site.

    Args:
        layout (dict[str, int]): chips on each trick.
    Returns:
        int: chips on the on-site tricks.
    Uses: content.ON_SITE (tuple of str: "edit", "withhold", "unreg").

    Pseudocode:
        return sum of layout.get(t, 0) for each t in ON_SITE
    """
    return sum(layout.get(t, 0) for t in ON_SITE)


def check_probabilities(scenario, layout, levels, works=None):
    """The core model: the chance each funded check catches this hiding plan.

    Args:
        scenario (str): "dom" or "int".
        layout (dict[str, int]): chips on each trick ("edit" and "withhold" are separate keys here).
        levels (dict[str, int]): step (0-3) of each check, e.g. {"reg": 2, "pow": 1}.
        works (list[str] | None): checks that survived development; None means all of them.
    Returns:
        dict[str, float]: {check id: probability 0-1}, only checks with a chance above 0.0001.
    Uses: params.CATCH and params.CATCH_INT (nested dicts: check -> trick -> [p at step 1, 2, 3]),
          params.SCENARIOS (tamper rate), params.POWER_FULL_AT (list), on_site(), people(), insider_chance().

    Pseudocode:
        s = params.SCENARIOS[scenario]                   # dict of this scenario's rules
        L(check) = the check's step as an int (0 if unfunded, not in works, or spies at home)
        n = dict {trick: int chips} for every trick, missing ones as 0
        out = {}                                         # dict that collects the answers
        share(k) = min(1, k / 5)                         # fraction of the 5 hidden chips
        strength(check, trick) =
            0 if the check is off or the trick has no chips
            p = table[check][trick][step - 1]            # look-up in CATCH (or CATCH_INT internationally)
            if check reads the chips' own records (in params.TAMPERED, a set): p *= 1 - s["tamper"]
            if intelligence, or the international registry against a size-sensitive trick: p *= share(n[trick])
        for each check in ("reg", "logs", "snap", "intel"):
            miss = 1.0                                   # product of chances of missing (float)
            for each trick listed under that check in the table:
                miss *= 1 - strength(check, trick)
            if miss < 1: out[check] = 1 - miss
        on = on_site(layout)                             # int
        if on > 0 and power metering is funded:
            out["pow"] = CATCH["pow"]["site"][step - 1] * min(1, on / POWER_FULL_AT[step]) * (1 - s["tamper"])
        ppl = people(layout)                             # int
        if ppl > 0 and insider reporting is funded:
            out["ins"] = 1 - (1 - insider_chance(s, step)) ** ppl    # chance at least one person talks
        return {k: v for k, v in out.items() if v > 1e-4}             # dict comprehension drops tiny values
    """
    s = P.SCENARIOS[scenario]
    works = CHECK_IDS if works is None else works

    def L(cid):
        """The step (int 0-3) a check works at here: 0 if unfunded, not in works, or spies outside the international game."""
        if cid not in works:
            return 0
        if cid == "intel" and not s["spies"]:
            return 0
        return int(levels.get(cid, 0))

    n = {t: int(layout.get(t, 0)) for t in ALL_TRICK_IDS}
    out = {}
    share = lambda k: min(1.0, k / P.HIDDEN_CHIPS)

    def strength(cid, t):
        """Chance (float) one check catches the chips on one trick: a table look-up adjusted for tampering and size."""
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

    Args:
        probs (dict[str, float]): {check id: probability} from check_probabilities().
    Returns:
        tuple[float, float]: (chance any check catches it, chance a check other than intelligence catches it).

    Pseudocode:
        miss_all = 1.0; miss_proven = 1.0                # running products (floats)
        for each (check, p) in probs.items():
            miss_all *= 1 - p                            # checks are independent, so multiply misses
            if check is not "intel": miss_proven *= 1 - p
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
    """A plain-language sentence for how a check catches this plan.

    Args:
        cid (str): the check id.
        layout (dict[str, int]): chips on each trick.
    Returns:
        str: the sentence, with the on-site chip count or number of people filled in (f-strings).
    Uses: on_site(), people().

    Pseudocode:
        build a dict {check id: sentence} and return the entry for cid
    """
    on, ppl = on_site(layout), people(layout)
    return {
        "reg": "Inspectors find registered chips that are missing or sent no logs",
        "logs": "Attested chip logs show altered logs, or tie rented chips to the developer",
        "snap": "Proof of training links the \"separate\" runs",
        "loc": "Location tracking shows moved chips are not where they are registered",
        "taps": "Network taps see traffic from chips that should be quiet",
        "pow": f"Power meters see {on} extra chip{'s' if on != 1 else ''} drawing electricity at a registered site",
        "ins": f"An insider reports it or slips up in an interview ({ppl} people know)",
        "kyc": "Cloud customer checks trace the front companies back to the developer",
        "intel": "Intelligence agencies find signs of the hidden chips",
    }[cid]


def insider_chance(s, level):
    """Chance that one person who knows gives the secret away.

    Args:
        s (dict): the scenario's rules (leak_per_person and slip_per_person are floats).
        level (int): insider reporting's step, 1-3.
    Returns:
        float: probability 0-1.
    Uses: params.INTERVIEW_MULT (list of floats by step).

    Pseudocode:
        leak = s["leak_per_person"] * level                  # whistleblowing grows with the step
        slip = s["slip_per_person"] * INTERVIEW_MULT[level]  # interviews get sharper with the step
        return 1 - (1 - leak) * (1 - slip)                   # reports it, slips up, or both
    """
    leak = s["leak_per_person"] * level
    slip = s["slip_per_person"] * P.INTERVIEW_MULT[level]
    return 1 - (1 - leak) * (1 - slip)


def resolve(scenario, layout, levels, works=None):
    """Decide whether "tamper with or withhold logs" chips edit their logs or withhold them.

    The Developer uses whichever form the current checks are worse at catching.

    Args:
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str] | None).
    Returns:
        dict[str, int]: the plan in engine terms, with the log chips under "edit" or under "withhold".
    Uses: check_probabilities(), combine().

    Pseudocode:
        n = int(layout.get("edit", 0))
        base = dict {trick: int chips} for every trick including the internal "withhold"
        if n == 0: return base
        as_edit = copy of base with edit = n, withhold = 0       # {**base, ...} dict unpacking
        as_withhold = copy of base with edit = 0, withhold = n
        p(plan) = combine(check_probabilities(scenario, plan, levels, works))[0]
        return as_withhold if p(as_withhold) < p(as_edit) else as_edit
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

    Args:
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str] | None).
    Returns:
        dict with keys:
            "any" (float), "proven" (float), "miss" (float),
            "parts" (list of dicts: check, label, p, suspicion, exposes), sorted most likely first,
            "unseen" (list of trick ids no check except insiders exposes),
            "log_variant" (str "edit" / "withhold", or None).
    Uses: resolve(), check_probabilities(), combine(), label(), exposes(), sorted() with a key.

    Pseudocode:
        layout = resolve(scenario, layout, levels, works)
        probs = check_probabilities(scenario, layout, levels, works)   # dict check -> p
        any_, proven = combine(probs)
        parts = sorted(list of {check, label(check, layout), p, suspicion = (check == "intel")},
                       key = -p)                       # highest chance first
        for each part: part["exposes"] = exposes(scenario, layout, levels, works, part["check"])
        tech = set of tricks exposed by any check other than insiders      # set for fast look-up
        unseen = [trick for each trick in the plan if trick not in tech]   # list comprehension
        variant = "withhold" if withhold chips, "edit" if edit chips, else None
        return {"any": any_, "proven": proven, "miss": 1 - any_, "parts": parts, "unseen": unseen, "log_variant": variant}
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

    Args:
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str] | None),
        cid (str): the check id.
    Returns:
        list[str]: visible trick ids, in game order.
    Uses: check_probabilities().

    Pseudocode:
        out = []                                          # list, no duplicates
        for each trick t with chips in layout:
            if check_probabilities(scenario, {t: layout[t]}, levels, works).get(cid, 0) > 0:
                v = "edit" if t == "withhold" else t     # report both log forms as one trick
                if v not in out: out.append(v)
        return [t for t in TRICK_IDS if t in out]         # keep the game's order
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

    Returns:
        tuple[dict[str, int], ...]: each dict is one plan; a tuple so it can be cached.
    Uses: functools.lru_cache (stores the answer after the first call), recursion via rec().

    Pseudocode:
        out = []                                          # list of plans
        rec(i, left, cur):                                # trick index (int), chips left (int), plan so far (dict)
            if i is the last trick: append {**cur, last trick: left} to out; return
            for k in range(left + 1):                     # 0 .. left chips on trick i
                rec(i + 1, left - k, {**cur, trick i: k})
        rec(0, 5, {})
        return tuple(out)
    """
    out = []

    def rec(i, left, cur):
        """Recursive helper for all_layouts(): put k chips (0..left) on trick i, then recurse on the rest."""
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

    Args:
        scenario (str), levels (dict[str, int]), works (list[str] | None).
    Returns:
        dict[str, int]: the chosen plan.
    Uses: all_layouts(), detect(), min() with a key function, ORDER (list of trick ids for tie-breaks).

    Pseudocode:
        key(plan) = tuple (
            round(detect(scenario, plan, levels, works)["any"], 9),   # chance of being caught
            number of tricks the plan uses,                         # tie-break: fewer tricks
            smallest ORDER.index() among the tricks it uses)        # tie-break: fixed trick order
        return min(all_layouts(), key=key)              # tuples compare element by element
    """
    def key(layout):
        """Sort key for best_plan(): a tuple (chance of being caught, tricks used, position of first trick in ORDER)."""
        any_ = detect(scenario, layout, levels, works)["any"]
        used = [t for t in TRICK_IDS if layout.get(t)]
        first = min(ORDER.index(t) for t in used)
        return (round(any_, 9), len(used), first)

    return min(all_layouts(), key=key)


# Coins, steps and keys ---------------------------------------------------

def level_of(cid, coins):
    """How many steps of a check a number of coins buys.

    Args:
        cid (str): the check id.
        coins (int): coins placed on it.
    Returns:
        int: the step, 0-3.
    Uses: content.CHECK (dict: check id -> dict with "dev" and "coins" costs).

    Pseudocode:
        c = CHECK[cid]
        if coins < c["dev"]: return 0                     # development not yet paid
        return min(3, (coins - c["dev"]) // c["coins"])   # // is whole-number division
    """
    c = CHECK[cid]
    if coins < c["dev"]:
        return 0
    return min(3, (coins - c["dev"]) // c["coins"])


def max_coins(cid):
    """The most coins a check can take.

    Args:
        cid (str).
    Returns:
        int: development cost + 3 * coins per step.
    """
    c = CHECK[cid]
    return c["dev"] + 3 * c["coins"]


def levels_from_coins(coins):
    """Turn a coin allocation into the step each check reaches.

    Args:
        coins (dict[str, int]): coins on each check.
    Returns:
        dict[str, int]: {check id: step} for every check.
    Uses: level_of().

    Pseudocode:
        return {cid: level_of(cid, int(coins.get(cid, 0))) for cid in CHECK_IDS}   # dict comprehension
    """
    return {cid: level_of(cid, int(coins.get(cid, 0))) for cid in CHECK_IDS}


def step_keys(cid, scenario="dom"):
    """Permission keys each of a check's 3 steps costs.

    Args:
        cid (str), scenario (str, default "dom").
    Returns:
        list[int]: three key costs, one per step.

    Pseudocode:
        c = CHECK[cid]
        if scenario == "int" and c has an "intl" dict with "step_keys": return that list   # e.g. [0, 2, 2]
        return [c["keys"]] * 3                            # the same cost for every step
    """
    c = CHECK[cid]
    if scenario == "int" and c.get("intl", {}).get("step_keys"):
        return c["intl"]["step_keys"]
    return [c["keys"]] * 3


def keys_used(coins, scenario="dom"):
    """Total permission keys a coin allocation uses.

    Args:
        coins (dict[str, int]), scenario (str).
    Returns:
        int: keys used.
    Uses: step_keys(), level_of().

    Pseudocode:
        total = 0
        for each check id:
            steps_on = level_of(check, coins on it)
            total += sum(step_keys(check, scenario)[:steps_on])   # list slice: the switched-on steps
        return total
    """
    return sum(sum(step_keys(cid, scenario)[:level_of(cid, int(coins.get(cid, 0)))]) for cid in CHECK_IDS)


def validate_coins(scenario, coins):
    """Check a regulator's coin allocation against the rules.

    Args:
        scenario (str), coins (dict[str, int]).
    Returns:
        str | None: an error message, or None if the allocation is allowed.
    Uses: max_coins(), keys_used(), params.SCENARIOS (budget and keys).

    Pseudocode:
        s = params.SCENARIOS[scenario]
        for each (check, v) in coins.items():
            if check is not in CHECK: return "Unknown check"
            if v < 0 or v > max_coins(check): return "cannot take v coins"
            if check is "intel" and the scenario has no spies and v > 0: return "Spies are only available ..."
        if sum(coins.values()) > s["coins"]: return "more coins than you have"
        if s["keys"] is not None and keys_used(coins, scenario) > s["keys"]: return "more permission keys ..."
        return None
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

    Args:
        scenario (str).
    Returns:
        dict[str, list[str]]: {trick id: [check ids that can catch it]}.
    Uses: check_probabilities(), any().

    Pseudocode:
        full = {check: 3 for every check}                 # every check at its top step
        catches(t, c) = True if any form of trick t gives check c a chance above 0
                        (the log trick is tried as {"edit": 2} and {"withhold": 2})
        return {t: [c for c in CHECK_IDS if catches(t, c)] for t in TRICK_IDS}
    """
    full = {cid: 3 for cid in CHECK_IDS}
    def catches(t, c):
        """Helper for catch_map(): True if check c has any chance against any form of trick t."""
        lays = [{"edit": 2}, {"withhold": 2}] if t == "edit" else [{t: 2}]   # the log trick has two variants
        return any(check_probabilities(scenario, lay, full).get(c, 0) > 0 for lay in lays)
    return {t: [c for c in CHECK_IDS if catches(t, c)] for t in TRICK_IDS}
