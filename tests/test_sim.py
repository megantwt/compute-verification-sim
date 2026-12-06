"""Tests for the verification engine. Run with:  python -m pytest -q"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

import random

import pytest

from app import app
from sim import audit, estimate as E, params as P
from sim.checks import run_all
from sim.content import ALL_TRICK_IDS, TRICK_IDS
from sim.tricks import apply
from sim.world import build


def lay(**kw):
    """A full 6-trick plan from keyword counts, e.g. lay(split=5)."""
    return {t: kw.get(t, 0) for t in ALL_TRICK_IDS}


def rate(scenario, layout, levels, runs=400, seed=7, pick_variant=False):
    """Monte Carlo rate for an exact engine layout (edit and withhold variants as given)."""
    return audit.simulate(scenario, layout, levels, runs=runs, seed=seed, pick_variant=pick_variant)


def test_developer_picks_the_log_variant_you_are_worse_at():
    # Only attestation: withholding leaves nothing to examine. Only the registry: doctored records look normal.
    """The log trick uses whichever form (edit or withhold) the checks catch less often."""
    assert E.resolve("dom", {"edit": 5}, {"logs": 3})["withhold"] == 5
    assert E.resolve("dom", {"edit": 5}, {"reg": 3})["edit"] == 5
    assert rate("dom", lay(edit=5), {"logs": 3}, pick_variant=True)["any"] == 0.0


def test_there_are_252_hiding_plans():
    """There are 252 ways to place 5 chips on 6 tricks, each using exactly 5 chips."""
    assert len(E.all_layouts()) == 252
    assert all(sum(l.values()) == P.HIDDEN_CHIPS for l in E.all_layouts())


def test_honest_logs_verify():
    """In an honest world, every sealed log passes verification."""
    rng = random.Random(1)
    db = build(rng, "dom", lay(split=5), {"logs": 3, "reg": 3, "pow": 3, "snap": 3})
    results = run_all(db, rng, "dom", {"logs": 3, "reg": 3, "pow": 3}, ["logs", "reg", "pow"])
    assert not results["logs"][0], results["logs"][1]
    assert not results["reg"][0]
    assert not results["pow"][0]


def test_signed_logs_catch_edits_domestically():
    # The company cannot re-sign edited entries, so every edit on a signed chip is caught.
    """At home, attested logs catch every edited log."""
    assert rate("dom", lay(edit=1, split=4), {"logs": 3})["any"] == 1.0


def test_state_can_sometimes_forge_seals():
    """Internationally, a state sometimes forges seals, so attested logs catch edits less often."""
    r = rate("int", lay(edit=1, split=4), {"logs": 3}, runs=800)["any"]
    assert abs(r - (1 - P.SCENARIOS["int"]["tamper"])) < 0.07


def test_falsified_entries_break_the_chip_seal():
    """An edited log entry no longer matches the chip's seal."""
    rng = random.Random(3)
    db = build(rng, "dom", lay(edit=5), {"logs": 3})
    apply(db, rng, "dom", lay(edit=5))
    hit, detail = run_all(db, rng, "dom", {"logs": 3}, ["logs"])["logs"]
    assert hit


def test_registry_catches_withheld_logs():
    """Registry inspections catch chips that hand over no logs."""
    r = rate("dom", lay(withhold=5), {"reg": 3}, runs=600)["any"]
    assert abs(r - P.REGISTRY_CONFIRM[3]) < 0.04


def test_snapshots_link_a_split_run():
    """Proof of training links a split run back to the main run."""
    assert rate("dom", lay(split=1, hidden=4), {"snap": 3})["parts"][0]["check"] == "snap"
    assert rate("dom", lay(split=5), {"reg": 3})["any"] == 0.0


def test_spot_checks_find_moved_chips():
    """Spot checks find chips moved away from their registered site."""
    r = rate("dom", lay(relocate=5), {"reg": 3}, runs=600)["any"]
    assert abs(r - P.REGISTRY_FIND_MOVED[3]) < 0.05
    assert rate("dom", lay(relocate=5), {"reg": 1})["any"] == 0.0  # declarations alone never count chips


def test_power_alarm_without_hidden_chips_on_site_is_not_a_catch():
    """A power alarm with no hidden chips at the site does not count as a catch."""
    assert rate("dom", lay(hidden=5), {"pow": 1}, runs=600)["any"] == 0.0


def test_spies_give_suspicion_not_proof():
    """Intelligence adds to the overall chance but not to the chance backed by proof."""
    r = rate("int", lay(hidden=5), {"intel": 3}, runs=600)
    assert r["proven"] == 0.0 and r["any"] > 0.6


def test_simulation_matches_closed_form_estimate():
    """The Monte Carlo simulation agrees with the closed-form estimate."""
    rng = random.Random(11)
    for _ in range(8):
        layout = rng.choice(E.all_layouts())
        sc = rng.choice(["dom", "int"])
        levels = {cid: rng.randint(0, 3) for cid in ["reg", "logs", "snap", "pow", "ins", "intel"]}
        sim = audit.simulate(sc, layout, levels, runs=1500, seed=rng.random())
        est = E.detect(sc, layout, levels)
        assert abs(sim["any"] - est["any"]) < 0.05, (sc, layout, levels, sim["any"], est["any"])
        assert abs(sim["proven"] - est["proven"]) < 0.05


def test_adaptive_prover_picks_the_least_detectable_plan():
    """The adaptive Developer's plan is the one least likely to be caught."""
    levels = {"reg": 2, "pow": 2, "ins": 1, "logs": 1}
    best = E.best_plan("dom", levels)
    best_p = E.detect("dom", best, levels)["any"]
    assert all(E.detect("dom", l, levels)["any"] >= best_p - 1e-9 for l in E.all_layouts())


def test_coin_rules():
    """Coins buy steps as expected, and over-budget, over-key and spies-at-home allocations are rejected."""
    assert E.level_of("logs", 4) == 0          # still developing
    assert E.level_of("logs", 5) == 1          # 3 to develop + 2 for step 1
    assert E.level_of("pow", 9) == 3           # capped at step 3
    assert E.validate_coins("dom", {"pow": 3, "ins": 3, "reg": 3, "snap": 3}) is None
    assert "more coins" in E.validate_coins("dom", {"pow": 3, "ins": 3, "reg": 3, "snap": 3, "logs": 4})
    assert "permission" in E.validate_coins("int", {"ins": 3, "pow": 3})
    assert "international" in E.validate_coins("dom", {"intel": 2})


def test_verifier_audit_rejects_rule_breaking_allocations():
    """The Regulator's audit refuses allocations that break the rules."""
    with pytest.raises(ValueError):
        audit.verifier_audit("int", {"ins": 3, "pow": 3})
    with pytest.raises(ValueError):
        audit.verifier_audit("dom", {"logs": 2})  # nothing switched on


def test_api_round_trip():
    """The pages load, old links redirect, and the API returns valid results (and 400 for a bad plan)."""
    c = app.test_client()
    assert c.get("/").status_code == 200
    assert c.get("/about").status_code == 200
    assert c.get("/methods").status_code == 302 and c.get("/limits").status_code == 302   # old pages now point to About
    content = c.get("/api/content").get_json()
    assert [t["id"] for t in content["tricks"]] == TRICK_IDS
    r = c.post("/api/prover", json={"scenario": "dom", "layout": lay(hidden=5)}).get_json()
    assert 0 <= r["any"] <= 1 and r["runs"] == P.RUNS_PER_AUDIT
    r = c.post("/api/verifier", json={"scenario": "int", "coins": {"reg": 1, "ins": 2, "intel": 4}}).get_json()
    assert sum(r["layout"].values()) == P.HIDDEN_CHIPS
    bad = c.post("/api/prover", json={"scenario": "dom", "layout": lay(hidden=2)})
    assert bad.status_code == 400


def test_readiness_wording_matches_failure_chances():
    """The readiness labels match the development failure chances."""
    from sim.content import READINESS
    for tier in ("near", "rd"):
        n = int(READINESS[tier]["fails"].split()[-1])
        assert abs(1 / n - P.DEV_FAIL[tier]) < 1e-9
        assert READINESS[tier]["pct"] == round(100 * (1 - P.DEV_FAIL[tier]))


def test_catch_map_matches_the_lessons():
    """The map of which checks catch which tricks matches the game's lessons."""
    m = E.catch_map("dom")
    assert "snap" in m["split"]                      # only weight snapshots link split runs
    assert {"logs", "reg"} <= set(m["edit"])          # doctored records break seals; silence shows on the registry
    assert {"reg", "logs"} <= set(m["relocate"]) and "pow" not in m["relocate"]
    assert "logs" in m["cloud"] and "pow" not in m["cloud"] and "reg" not in m["cloud"]
    assert set(m["hidden"]) <= {"ins", "intel"}       # no technical check finds a hidden site
    assert "intel" in E.catch_map("int")["hidden"]


def test_tracker_rises_as_checks_are_funded():
    """Every check at step 3 catches each trick at least as often as no checks, and nothing alone catches a split run."""
    from app import TRACKER
    T = TRACKER["dom"]
    none, full = T["table"]["0" * len(T["checks"])], T["table"]["3" * len(T["checks"])]
    assert all(f >= n for f, n in zip(full, none))
    assert none[TRICK_IDS.index("split")] == 0
