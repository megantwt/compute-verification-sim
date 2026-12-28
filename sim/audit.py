"""Audits: Monte Carlo over simulated worlds, development rolls and the adaptive Developer."""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

import random

from . import params as P
from . import estimate as E
from .checks import run_all
from .content import CHECK, CHECK_IDS, TRICK, TRICK_IDS
from .tricks import apply
from .world import build


def clean_layout(layout):
    """Tidy a hiding plan and check exactly 5 chips are placed.

    Args:
        layout (dict[str, int]): chips per trick, as sent by the browser.
    Returns:
        dict[str, int]: chips for every trick (missing or negative values become 0).
    Raises:
        ValueError: if the total is not 5.

    Pseudocode:
        out = {t: max(0, int(layout.get(t, 0))) for t in TRICK_IDS}   # dict comprehension
        if sum(out.values()) != 5: raise ValueError("Place exactly 5 chips.")
        return out
    """
    out = {t: max(0, int(layout.get(t, 0))) for t in TRICK_IDS}
    if sum(out.values()) != P.HIDDEN_CHIPS:
        raise ValueError(f"Place exactly {P.HIDDEN_CHIPS} chips.")
    return out


def one_audit(rng, scenario, layout, levels, works, pick_variant=True):
    """Run one full simulated audit in a SQLite database (used by the Inspect page).

    Args:
        rng (random.Random): the random number generator, so a seed repeats the same audit.
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str]),
        pick_variant (bool): whether to choose the edit or withhold form of the log trick.
    Returns:
        tuple[sqlite3.Connection, dict[str, tuple[bool, str]]]: the database and each check's (caught?, detail).
    Uses: estimate.resolve(), world.build(), tricks.apply(), checks.run_all().

    Pseudocode:
        if pick_variant: layout = resolve(...)
        db = build(rng, scenario, layout, levels)        # honest records in SQL tables
        apply(db, rng, scenario, layout)                 # the Developer changes what the regulator receives
        results = run_all(db, rng, scenario, levels, works)
        return db, results
    """
    if pick_variant:
        layout = E.resolve(scenario, layout, levels, works)   # the Developer picks the log variant you are worse at
    db = build(rng, scenario, layout, levels)
    apply(db, rng, scenario, layout)
    results = run_all(db, rng, scenario, levels, works)
    return db, results


def simulate(scenario, layout, levels, works=None, runs=P.RUNS_PER_AUDIT, seed=None, pick_variant=True):
    """Run many audits and count how often each check, and any check, catches the plan.

    Args:
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str] | None),
        runs (int, default 300), seed (any, for repeatable results), pick_variant (bool).
    Returns:
        dict: "any" (float), "proven" (float), "parts" (list of dicts: check, label, p, suspicion), "runs" (int).
    Uses: random.Random(), estimate.resolve(), estimate.check_probabilities(), estimate.label().

    Pseudocode:
        rng = random.Random(seed)
        fired = {check: 0 for every check}               # dict of counters
        caught = proven = 0                              # counters (int)
        probs = check_probabilities(...)                 # dict check -> p
        repeat runs times:
            hits = [check for each (check, p) in probs if rng.random() < p]   # list of checks that fired
            for each check in hits: fired[check] += 1
            caught += 1 if hits is not empty
            proven += 1 if any hit is not "intel"
        parts = list of {check, label, p = fired / runs, suspicion} for checks that fired, sorted highest first
        return {"any": caught / runs, "proven": proven / runs, "parts": parts, "runs": runs}
    """
    works = CHECK_IDS if works is None else works
    rng = random.Random(seed)
    fired = {cid: 0 for cid in CHECK_IDS}
    caught = proven = 0
    lay = E.resolve(scenario, layout, levels, works) if pick_variant else layout
    probs = E.check_probabilities(scenario, lay, levels, works)
    for _ in range(runs):
        hits = [cid for cid, p in probs.items() if rng.random() < p]
        for cid in hits:
            fired[cid] += 1
        caught += bool(hits)
        proven += any(cid != "intel" for cid in hits)
    parts = sorted(
        ({"check": cid, "label": E.label(cid, layout), "p": n / runs, "suspicion": cid == "intel"}
         for cid, n in fired.items() if n),
        key=lambda x: -x["p"],
    )
    return {"any": caught / runs, "proven": proven / runs, "parts": parts, "runs": runs}


def roll_development(levels, rng):
    """Roll whether each funded check that still needs R&D actually works.

    Args:
        levels (dict[str, int]): step of each check.
        rng (random.Random).
    Returns:
        tuple[list[dict], list[str]]: (rolls: {check, name, ok (bool), fail (float)} per R&D check,
                                        works: ids of every check that did not fail).
    Uses: params.DEV_FAIL (dict: readiness tier -> failure chance).

    Pseudocode:
        rolls = []
        for each check id:
            if the check has a development cost and a step above 0:
                fail = DEV_FAIL[its readiness]           # 1/6 or 1/3
                rolls.append({check, name, ok = rng.random() >= fail, fail})
        works = [check for each check if no roll for it has ok == False]
        return rolls, works
    """
    rolls = []
    for cid in CHECK_IDS:
        if CHECK[cid]["dev"] and levels.get(cid):
            fail = P.DEV_FAIL[CHECK[cid]["ready"]]
            rolls.append({"check": cid, "name": CHECK[cid]["name"], "ok": rng.random() >= fail, "fail": fail})
    works = [cid for cid in CHECK_IDS if not any(r["check"] == cid and not r["ok"] for r in rolls)]
    return rolls, works


def single_trick_rates(scenario, levels, works):
    """Chance of catching all 5 chips hidden with each trick on its own, easiest trick first.

    Args:
        scenario (str), levels (dict[str, int]), works (list[str]).
    Returns:
        list[dict]: {trick, name, p} sorted by p, lowest first.
    Uses: estimate.detect(), sorted().
    """
    rows = [{"trick": t, "name": TRICK[t]["name"],
             "p": E.detect(scenario, {t: P.HIDDEN_CHIPS}, levels, works)["any"]} for t in TRICK_IDS]
    return sorted(rows, key=lambda r: r["p"])


def prover_audit(scenario, layout, seed=None):
    """The Developer's turn: the player's hiding plan against today's checks.

    Args:
        scenario (str), layout (dict[str, int]), seed (optional).
    Returns:
        dict: simulate()'s result plus "layout", "levels" and "estimate" (detect()'s dict).
    Uses: clean_layout(), params.BASELINE, simulate(), estimate.detect().

    Pseudocode:
        layout = clean_layout(layout)
        levels = params.BASELINE[scenario]               # dict: today's checks and their steps
        result = simulate(scenario, layout, levels, seed=seed)
        result["layout"] = layout; result["levels"] = levels
        result["estimate"] = detect(scenario, layout, levels)
        return result
    """
    layout = clean_layout(layout)
    levels = P.BASELINE[scenario]
    result = simulate(scenario, layout, levels, seed=seed)
    result["layout"] = layout
    result["levels"] = levels
    result["estimate"] = E.detect(scenario, layout, levels)
    return result


def verifier_audit(scenario, coins, seed=None):
    """The Regulator's turn: development rolls, the Developer's best response, then 300 audits.

    Args:
        scenario (str), coins (dict[str, int]): coins on each check, seed (optional).
    Returns:
        dict: simulate()'s result plus layout, levels, works, development (rolls), singles, why (str),
              coins and estimate.
    Raises:
        ValueError: if the allocation breaks the rules or switches nothing on.
    Uses: estimate.validate_coins(), estimate.levels_from_coins(), roll_development(),
          estimate.best_plan(), simulate(), single_trick_rates(), estimate.detect().

    Pseudocode:
        coins = {check: int(v) for each non-zero entry}
        problem = validate_coins(scenario, coins); if problem: raise ValueError(problem)
        levels = levels_from_coins(coins)
        if every step is 0: raise ValueError("No check is switched on yet ...")
        rng = random.Random(seed)
        rolls, works = roll_development(levels, rng)
        plan = best_plan(scenario, levels, works)        # the Developer picks the gap
        result = simulate(scenario, plan, levels, works, seed=rng.random())
        singles = single_trick_rates(scenario, levels, works)
        estimate = detect(scenario, plan, levels, works)
        why = sentence: spreading chips beat the best single trick, or this trick is the weakest spot
        result.update(layout=plan, levels, works, development=rolls, singles, why, coins, estimate)
        return result
    """
    coins = {cid: int(v) for cid, v in coins.items() if int(v)}
    problem = E.validate_coins(scenario, coins)
    if problem:
        raise ValueError(problem)
    levels = E.levels_from_coins(coins)
    if not any(levels.values()):
        raise ValueError("No check is switched on yet. Fill at least one step completely.")
    rng = random.Random(seed)
    rolls, works = roll_development(levels, rng)
    plan = E.best_plan(scenario, levels, works)
    result = simulate(scenario, plan, levels, works, seed=rng.random())
    singles = single_trick_rates(scenario, levels, works)
    estimate = E.detect(scenario, plan, levels, works)
    used = [t for t in TRICK_IDS if plan[t]]
    if len(used) > 1 and estimate["any"] < singles[0]["p"] - 0.005:
        why = (f"Spreading the chips beats putting them all in one trick. The best single trick "
               f"({singles[0]['name'].lower()}) would be caught {singles[0]['p']:.0%} of the time. "
               f"This split keeps each pile small enough to slip under your size-based checks.")
    else:
        why = f"\"{TRICK[used[0]]['name']}\" is the trick your setup is weakest against."
    result.update({"layout": plan, "levels": levels, "works": works, "development": rolls,
                   "singles": singles, "why": why, "coins": coins, "estimate": estimate})
    return result


def coverage(scenario, levels=None, works=None):
    """The Debrief table: each check alone at step 2 against all 5 chips on each trick, plus takeaways.

    Args:
        scenario (str), levels (dict[str, int] | None): the player's last steps, works (list[str] | None).
    Returns:
        dict: "checks" (list of check ids), "rows" (list of {trick, name, cells: dict check -> float,
              yours: float if levels given}), "takeaways" (list of up to 3 str).
    Uses: estimate.check_probabilities(), estimate.detect(), max(), dict.setdefault().

    Pseudocode:
        checks = list of check ids available in this scenario
        alone(t, c) = chance check c alone at step 2 catches 5 chips on trick t
                      (for the log trick: max over the "edit" and "withhold" forms)
        rows = []
        for each trick:
            row = {trick, name, cells = {c: alone(trick, c) for c in checks}}
            if levels: row["yours"] = detect(scenario, {trick: 5}, levels, works)["any"]
            rows.append(row)
        usual = {trick: [checks with a cell >= 0.65]}     # 0.65 = the "Likely" band
        per_check = {check: count of tricks it is likely to catch}   # dict of counters
        best = the check with the highest count (max with key)
        if that count is 0: return one takeaway: only layering checks works
        takeaways = ["No single check catches every trick. The strongest, <best>, ..."]
        gaps = tricks with no likely check -> "No check on its own is likely to catch ..."
        sole = dict check -> tricks only it is likely to catch (built with setdefault) -> "Only <check> ..."
        return {"checks": checks, "rows": rows, "takeaways": takeaways[:3]}
    """
    s = P.SCENARIOS[scenario]
    checks = [cid for cid in CHECK_IDS if s["spies"] or not CHECK[cid].get("intl_only")]
    n = P.HIDDEN_CHIPS

    def alone(t, cid):
        """Chance (float) that one check alone at step 2 catches 5 chips on one trick; for the log trick, the higher of its two forms."""
        forms = ("edit", "withhold") if t == "edit" else (t,)
        return max(E.check_probabilities(scenario, {f: n}, {cid: 2}).get(cid, 0) for f in forms)

    rows = []
    for t in TRICK_IDS:
        row = {"trick": t, "name": TRICK[t]["name"], "cells": {cid: alone(t, cid) for cid in checks}}
        if levels:
            row["yours"] = E.detect(scenario, {t: n}, levels, works)["any"]
        rows.append(row)
    usual = {r["trick"]: [cid for cid in checks if r["cells"][cid] >= 0.65] for r in rows}
    per_check = {cid: sum(r["cells"][cid] >= 0.65 for r in rows) for cid in checks}
    name = lambda t: TRICK[t]["name"].lower()
    join = lambda a: a[0] if len(a) == 1 else ", ".join(a[:-1]) + " and " + a[-1]
    best = max(per_check, key=per_check.get)
    if not per_check[best]:
        return {"checks": checks, "rows": rows, "takeaways": [
            "No check on its own is likely to catch any technique. Only several checks layered together give a good chance."]}
    take = [f"No single check catches every technique. The strongest, {CHECK[best]['name'].lower()}, "
            f"is likely to catch {per_check[best]} of {len(rows)} on its own."]
    gaps = [name(r["trick"]) for r in rows if not usual[r["trick"]]]
    if gaps:
        take.append(f"No check on its own is likely to catch {join(gaps)}.")
    sole = {}
    for r in rows:
        if len(usual[r["trick"]]) == 1:
            sole.setdefault(usual[r["trick"]][0], []).append(name(r["trick"]))
    for cid, ts in sole.items():
        take.append(f"Only {CHECK[cid]['name'].lower()} is likely to catch {join(ts)}.")
    return {"checks": checks, "rows": rows, "takeaways": take[:3]}


def inspect(scenario, layout, levels, works=None, seed=0):
    """One example audit plus the full working, for the "See how this was worked out" page.

    Args:
        scenario (str), layout (dict[str, int]), levels (dict[str, int]), works (list[str] | None), seed (int).
    Returns:
        dict for the template: chips (list of dicts), diary (dict or None), model1 / model2 (lists of
        snapshot dicts), reading (dict or None), staff (int), cards (list of dicts), estimate (dict),
        funded (list of str), unfunded_targets (dict of bools).
    Uses: clean_layout(), one_audit(), SQL queries via the q() helper, checks.verify_chain(),
          world.entry_hash(), world.sign(), world.head_message(), estimate.detect().

    Pseudocode:
        db, results = one_audit(random.Random(seed), ...)
        q(sql, *args) = run a SELECT and return a list of dicts (column name -> value)
        chips = q(every chip joined with its true role); for chips with signed logs: log_status = verify_chain()
        pick one hidden chip worth showing; for each of its log entries:
            chain_ok = previous hash and own hash add up; seal_ok = signature matches sign(key, hash)
        diary = that chip's entries, missing weeks (list of int), status and end-marker check
        snapshots = Model-1's fingerprints, and Model-2's with linked = (parent hash is one of Model-1's)
        cards = for each funded working check: {fired (bool), detail (str), p (exact chance)},
                sorted with fired checks first, then by chance
        close the database and return the dict
    """
    from .checks import verify_chain
    from .world import entry_hash, head_message, sign
    layout = clean_layout(layout)
    works = CHECK_IDS if works is None else works
    rng = random.Random(seed)
    db, results = one_audit(rng, scenario, layout, levels, works)
    q = lambda sql, *a: [dict(zip([d[0] for d in cur.description], row)) for cur in [db.execute(sql, a)] for row in cur.fetchall()]

    chips = q("SELECT c.id, c.facility_id, c.registered, c.has_log_feature, c.has_snap_feature, c.has_loc_feature, "
              "c.tapped, c.key, t.role FROM chips c JOIN truth t ON t.chip_id = c.id ORDER BY c.id")
    for c in chips:
        c["log_status"] = verify_chain(db, c["id"], c["key"]) if c["has_log_feature"] else None

    # Pick one hidden chip whose records are worth showing.
    diary = None
    candidates = [c for c in chips if c["role"] in ("edit", "relocate", "split")]
    candidates.sort(key=lambda c: (not c["has_log_feature"], c["role"] == "split"))
    if candidates:
        c = candidates[0]
        logs = q("SELECT seq, week, run_id, flop, prev_hash, entry_hash, signature FROM logs WHERE chip_id = ? ORDER BY seq", c["id"])
        prev = "genesis"
        for e in logs:
            e["chain_ok"] = e["prev_hash"] == prev and entry_hash(c["id"], e["seq"], e["week"], e["run_id"], e["flop"], e["prev_hash"]) == e["entry_hash"]
            e["seal_ok"] = None if not c["has_log_feature"] else (bool(e["signature"]) and e["signature"] == sign(c["key"], e["entry_hash"]))
            prev = e["entry_hash"]
        head = q("SELECT last_seq, last_hash, signature FROM log_heads WHERE chip_id = ?", c["id"])
        end_ok = None
        if head and c["has_log_feature"]:
            h = head[0]
            end_ok = bool(h["signature"]) and h["signature"] == sign(c["key"], head_message(h["last_seq"], h["last_hash"]))
        weeks_present = {e["week"] for e in logs}
        diary = {"chip": c["id"], "role": c["role"], "signed": bool(c["has_log_feature"]), "logs": logs,
                 "missing": [w for w in range(P.WEEKS) if w not in weeks_present],
                 "status": c["log_status"], "end_ok": end_ok}

    snaps = q("SELECT run_id, chip_id, step, parent_hash, hash FROM snapshots ORDER BY run_id, step")
    model1 = {s["hash"] for s in snaps if s["run_id"] == "Model-1"}
    model2 = [dict(s, linked=s["parent_hash"] in model1) for s in snaps if s["run_id"] == "Model-2"]
    reading = q("SELECT expected, measured FROM readings")
    estimate = E.detect(scenario, layout, levels, works)
    est_p = {x["check"]: x["p"] for x in estimate["parts"]}
    funded = [cid for cid in CHECK_IDS if levels.get(cid) and cid in works
              and (P.SCENARIOS[scenario]["spies"] or not CHECK[cid].get("intl_only"))]
    cards = [{"check": cid, "name": CHECK[cid]["name"], "layer": CHECK[cid]["layer"], "icon": CHECK[cid]["icon"],
              "step": levels[cid], "fired": results[cid][0], "detail": results[cid][1], "p": est_p.get(cid, 0.0)}
             for cid in funded if cid in results]
    cards.sort(key=lambda c: (not c["fired"], -c["p"]))
    data = {
        "chips": chips, "diary": diary, "model1": [s for s in snaps if s["run_id"] == "Model-1"], "model2": model2,
        "reading": reading[0] if reading else None, "staff": db.execute("SELECT COUNT(*) FROM staff").fetchone()[0],
        "cards": cards, "estimate": estimate, "funded": funded,
        "unfunded_targets": {
            "split": bool(layout["split"]) and not levels.get("snap"),
            "relocate": bool(layout["relocate"]) and not levels.get("logs") and not levels.get("reg"),
            "hidden": bool(layout["hidden"]),
        },
    }
    db.close()
    return data
