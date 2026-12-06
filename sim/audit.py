"""Audits: Monte Carlo over simulated worlds, development rolls and the adaptive Developer."""

import random

from . import params as P
from . import estimate as E
from .checks import run_all
from .content import CHECK, CHECK_IDS, TRICK, TRICK_IDS
from .tricks import apply
from .world import build


def clean_layout(layout):
    """Tidy a hiding plan and check exactly 5 chips are placed.

    Pseudocode:
        plan = chips on each trick (negative or missing -> 0)
        if the total is not 5: raise an error
        return plan
    """
    out = {t: max(0, int(layout.get(t, 0))) for t in TRICK_IDS}
    if sum(out.values()) != P.HIDDEN_CHIPS:
        raise ValueError(f"Place exactly {P.HIDDEN_CHIPS} chips.")
    return out


def one_audit(rng, scenario, layout, levels, works, pick_variant=True):
    """Run one full simulated audit in a SQLite database (used by the Inspect page).

    Pseudocode:
        if pick_variant: choose the edit or withhold form of the log trick (estimate.resolve)
        db = world.build(...)          (an honest record of every chip, log and meter reading)
        tricks.apply(db, ...)          (the Developer doctors what the regulator receives)
        results = checks.run_all(db, ...)   (each funded check reads the doctored data)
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

    Pseudocode:
        chances = estimate.check_probabilities(plan, steps, working checks)
        repeat runs (300) times:
            hits = every check whose random draw falls under its chance
            count each hit; caught += (any hit); proven += (any hit other than intelligence)
        parts = each check that ever fired, with how often it fired, most often first
        return caught / runs, proven / runs, parts, runs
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

    Pseudocode:
        for each funded check with a development cost:
            fail_rate = 1 in 6 (nearer-term) or 1 in 3 (longer-term)
            ok = random draw >= fail_rate
            record (check, ok)
        works = every check that did not fail
        return the rolls, works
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

    Pseudocode:
        for each trick: p = estimate.detect(all 5 chips on that trick)["any"]
        return the tricks sorted by p, lowest first
    """
    rows = [{"trick": t, "name": TRICK[t]["name"],
             "p": E.detect(scenario, {t: P.HIDDEN_CHIPS}, levels, works)["any"]} for t in TRICK_IDS]
    return sorted(rows, key=lambda r: r["p"])


def prover_audit(scenario, layout, seed=None):
    """The Developer's turn: the player's hiding plan against today's checks.

    Pseudocode:
        plan = clean_layout(player's plan)
        steps = today's checks for this scenario
        result = simulate(plan, steps)
        add the plan, the steps and the exact estimate (estimate.detect)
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

    Pseudocode:
        coins = the player's allocation (zeros dropped)
        if validate_coins finds a problem: raise it
        steps = levels_from_coins(coins); if no check is switched on: raise an error
        rolls, works = roll_development(steps)
        plan = estimate.best_plan(steps, works)       (the Developer picks the gap)
        result = simulate(plan, steps, works)
        singles = single_trick_rates(...)
        why = one sentence on why the Developer chose this plan
        return result plus plan, steps, works, rolls, singles, why, coins and the exact estimate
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

    Pseudocode:
        checks = the checks available in this scenario
        for each trick:
            for each check:
                cell = chance that check alone (step 2) catches 5 chips on this trick
                       (for the log trick: the higher of the edit and withhold forms)
            if the player's steps are given: yours = chance their whole setup catches it
        likely = cells at 65% or more (the "Likely" band)
        takeaways:
            if no check is likely to catch any trick: one line saying only layering works
            else: the check likely to catch the most tricks,
                  the tricks no check is likely to catch,
                  tricks only one check is likely to catch
        return checks, rows, up to 3 takeaways
    """
    s = P.SCENARIOS[scenario]
    checks = [cid for cid in CHECK_IDS if s["spies"] or not CHECK[cid].get("intl_only")]
    n = P.HIDDEN_CHIPS

    def alone(t, cid):
        """Chance one check alone (step 2) catches 5 chips on one trick; for the log trick, the higher of its two forms."""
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
            "No check on its own is likely to catch any trick. Only several checks layered together give a good chance."]}
    take = [f"No single check catches every trick. The strongest, {CHECK[best]['name'].lower()}, "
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

    Pseudocode:
        db, results = one_audit(...)
        chips = every chip with its site, registration, features and true role
        for each chip with signed logging: check its log chain (checks.verify_chain)
        diary = the log entries of one hidden chip worth showing, each marked chain OK / seal OK
        snapshots = Model-1's fingerprints, and Model-2's marked if they link back to Model-1
        power = the meter's expected and measured reading
        cards = for each funded check: whether it fired in this audit, what it found,
                and its exact chance of catching this plan
        return all of the above (and close the database)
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
