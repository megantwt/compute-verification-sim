"""Tests for the verification engine. Run with:  python -m pytest -q"""

import random

import pytest

from app import app
from sim import audit, estimate as E, params as P
from sim.checks import run_all
from sim.content import TRICK_IDS
from sim.tricks import apply
from sim.world import build


def lay(**kw):
    return {t: kw.get(t, 0) for t in TRICK_IDS}


def rate(scenario, layout, levels, runs=400, seed=7):
    return audit.simulate(scenario, layout, levels, runs=runs, seed=seed)


def test_there_are_462_hiding_plans():
    assert len(E.all_layouts()) == 462
    assert all(sum(l.values()) == P.HIDDEN_CHIPS for l in E.all_layouts())


def test_honest_logs_verify():
    rng = random.Random(1)
    db = build(rng, "dom", lay(split=5), {"logs": 3, "reg": 3, "taps": 3, "snap": 3})
    results = run_all(db, rng, "dom", {"logs": 3, "reg": 3, "taps": 3}, ["logs", "reg", "taps"])
    assert not results["logs"][0], results["logs"][1]
    assert not results["reg"][0]
    assert not results["taps"][0]


def test_signed_logs_catch_edits_domestically():
    # The company cannot re-sign edited entries, so every edit on a signed chip is caught.
    assert rate("dom", lay(edit=1, split=4), {"logs": 3})["any"] == 1.0


def test_state_can_sometimes_forge_seals():
    r = rate("int", lay(edit=1, split=4), {"logs": 3}, runs=800)["any"]
    assert abs(r - (1 - P.SCENARIOS["int"]["tamper"])) < 0.07


def test_deleted_entries_break_the_sealed_end_marker():
    rng = random.Random(3)
    db = build(rng, "dom", lay(delete=5), {"logs": 3})
    apply(db, rng, "dom", lay(delete=5))
    hit, detail = run_all(db, rng, "dom", {"logs": 3}, ["logs"])["logs"]
    assert hit and "removed" in detail


def test_registry_catches_withheld_logs():
    r = rate("dom", lay(withhold=5), {"reg": 3}, runs=600)["any"]
    assert abs(r - P.REGISTRY_CONFIRM[3]) < 0.04


def test_snapshots_link_a_split_run():
    assert rate("dom", lay(split=1, hidden=4), {"snap": 3})["parts"][0]["check"] == "snap"
    assert rate("dom", lay(split=5), {"reg": 3})["any"] == 0.0


def test_location_tracking_catches_moved_chips():
    assert rate("dom", lay(relocate=5), {"loc": 3})["any"] == 1.0
    assert rate("dom", lay(hidden=5), {"loc": 3})["any"] == 0.0   # unregistered chips are invisible to it


def test_spot_checks_find_moved_chips():
    r = rate("dom", lay(relocate=5), {"reg": 3}, runs=600)["any"]
    assert abs(r - P.REGISTRY_FIND_MOVED[3]) < 0.05
    assert rate("dom", lay(relocate=5), {"reg": 1})["any"] == 0.0  # declarations alone never count chips


def test_power_alarm_without_hidden_chips_on_site_is_not_a_catch():
    assert rate("dom", lay(hidden=5), {"pow": 1}, runs=600)["any"] == 0.0


def test_spies_give_suspicion_not_proof():
    r = rate("int", lay(hidden=5), {"intel": 3}, runs=600)
    assert r["proven"] == 0.0 and r["any"] > 0.6


def test_simulation_matches_closed_form_estimate():
    rng = random.Random(11)
    for _ in range(8):
        layout = rng.choice(E.all_layouts())
        sc = rng.choice(["dom", "int"])
        levels = {cid: rng.randint(0, 3) for cid in ["reg", "logs", "snap", "loc", "taps", "pow", "wb", "iv", "intel"]}
        sim = audit.simulate(sc, layout, levels, runs=1500, seed=rng.random())
        est = E.detect(sc, layout, levels)
        assert abs(sim["any"] - est["any"]) < 0.05, (sc, layout, levels, sim["any"], est["any"])
        assert abs(sim["proven"] - est["proven"]) < 0.05


def test_adaptive_prover_picks_the_least_detectable_plan():
    levels = {"reg": 2, "pow": 2, "wb": 1, "taps": 1}
    best = E.best_plan("dom", levels)
    best_p = E.detect("dom", best, levels)["any"]
    assert all(E.detect("dom", l, levels)["any"] >= best_p - 1e-9 for l in E.all_layouts())


def test_coin_rules():
    assert E.level_of("logs", 4) == 0          # still developing
    assert E.level_of("logs", 5) == 1          # 3 to develop + 2 for step 1
    assert E.level_of("pow", 9) == 3           # capped at step 3
    assert E.validate_coins("dom", {"pow": 3, "wb": 3, "reg": 3, "iv": 3}) is None
    assert "more coins" in E.validate_coins("dom", {"pow": 3, "wb": 3, "reg": 3, "iv": 3, "taps": 4})
    assert "permission" in E.validate_coins("int", {"taps": 8, "pow": 3})
    assert "international" in E.validate_coins("dom", {"intel": 2})


def test_verifier_audit_rejects_rule_breaking_allocations():
    with pytest.raises(ValueError):
        audit.verifier_audit("int", {"taps": 8, "pow": 3})
    with pytest.raises(ValueError):
        audit.verifier_audit("dom", {"logs": 2})  # nothing switched on


def test_api_round_trip():
    c = app.test_client()
    assert c.get("/").status_code == 200
    assert c.get("/methods").status_code == 200
    assert c.get("/limits").status_code == 200
    content = c.get("/api/content").get_json()
    assert [t["id"] for t in content["tricks"]] == TRICK_IDS
    r = c.post("/api/prover", json={"scenario": "dom", "layout": lay(hidden=5)}).get_json()
    assert 0 <= r["any"] <= 1 and r["runs"] == P.RUNS_PER_AUDIT
    r = c.post("/api/verifier", json={"scenario": "int", "coins": {"reg": 1, "wb": 2, "intel": 4}}).get_json()
    assert sum(r["layout"].values()) == P.HIDDEN_CHIPS
    bad = c.post("/api/prover", json={"scenario": "dom", "layout": lay(hidden=2)})
    assert bad.status_code == 400
