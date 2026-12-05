"""Compute Verification Simulator: a policy war-game about checking AI compute.

Run locally with:  flask run
"""

import json

from flask import redirect, url_for, Flask, abort, jsonify, render_template, request

import theme
from sim import audit, estimate as E, params as P
from sim.content import CHECKS, CHECK, CHECK_IDS, LAYERS, READINESS, RISK, SCENARIOS, SLOT_Q, TRICK, TRICKS, TRICK_IDS

app = Flask(__name__)
app.json.sort_keys = False  # keep checks and tricks in game order
app.register_blueprint(theme.bp)
app.context_processor(theme.context)


def scenario_arg(value):
    if value not in P.SCENARIOS:
        abort(400, "Unknown scenario")
    return value


# Which hiding technique each size-sensitive check is shown against on its step tooltips.
STRIP_TRICK = {"pow": "edit", "intel": "hidden", "kyc": "cloud", "ins": "unreg"}


def slot_compare():
    """For slots with a today and a future check: how often each, alone, catches 5 chips hidden each way, at steps 1-3."""
    out = {}
    for sc, s in P.SCENARIOS.items():
        out[sc] = {}
        cmap = E.catch_map(sc)
        for slot in LAYERS:
            ids = [c["id"] for c in CHECKS if c["layer"] == slot and (s["spies"] or not c.get("intl_only"))]
            if len(ids) < 2 or len({CHECK[i]["ready"] for i in ids}) < 2:
                continue
            tricks = [t for t in TRICK_IDS if any(i in cmap[t] for i in ids)]
            out[sc][slot] = {"checks": ids, "rows": [
                {"trick": t, "name": TRICK[t]["name"],
                 "vals": {i: [E.detect(sc, {t: P.HIDDEN_CHIPS}, {i: lvl})["any"] for lvl in (1, 2, 3)] for i in ids}}
                for t in tricks]}
            out[sc][slot]["rows"] = [r for r in out[sc][slot]["rows"] if any(max(v) > 0.005 for v in r["vals"].values())]
    return out


def risk_from():
    """For each technique, the first number of chips at which adding one more moves its chance of being caught
    up a band (to an even chance or worse) against the checks the Developer faces. None if that never happens."""
    band = lambda p: 0 if p < .15 else 1 if p < .35 else 2 if p < .65 else 3 if p < .85 else 4
    out = {}
    for sc in P.SCENARIOS:
        out[sc] = {}
        for t in TRICK_IDS:
            ps = [E.detect(sc, {t: k}, P.BASELINE[sc])["any"] for k in range(0, P.HIDDEN_CHIPS + 1)]
            out[sc][t] = next((k for k in range(2, len(ps)) if t in RISK and band(ps[k]) >= 2 and band(ps[k]) > band(ps[k - 1])), None)
    return out


def tracker():
    """Live tracker: for every way of funding the checks (step 0-3 each), how often each hiding technique
    would be caught with all 5 chips, assuming any R&D works. Keyed by the steps as a string, in CHECK_IDS order."""
    import itertools
    out = {}
    for sc, s in P.SCENARIOS.items():
        ids = [c["id"] for c in CHECKS if s["spies"] or not c.get("intl_only")]
        table = {}
        for lv in itertools.product(range(4), repeat=len(ids)):
            levels = {i: l for i, l in zip(ids, lv) if l}
            table["".join(map(str, lv))] = [round(100 * E.detect(sc, {t: P.HIDDEN_CHIPS}, levels)["any"]) for t in TRICK_IDS]
        out[sc] = {"checks": ids, "table": table}
    return out


TRACKER = tracker()   # computed once at start-up (about 5,000 setups)


def strips():
    """Catch chance for piles of 1, 3 and 5 chips, per size-sensitive check and step."""
    out = {}
    for sc in P.SCENARIOS:
        out[sc] = {}
        for c in CHECKS:
            if not c["size"]:
                continue
            trick = STRIP_TRICK[c["id"]]
            out[sc][c["id"]] = {
                lvl: [E.check_probabilities(sc, {trick: n}, {c["id"]: lvl}).get(c["id"], 0) for n in (1, 3, 5)]
                for lvl in (1, 2, 3)
            }
    return out


@app.route("/")
def game():
    return render_template("game.html")


@app.route("/about")
def about():
    return render_template("about.html")


@app.route("/methods")
@app.route("/limits")
def old_pages():
    """The old "Checks explained" and "Limits" pages are now part of About."""
    return redirect(url_for("about"))


def methods():
    layers = [(name, [c for c in CHECKS if c["layer"] == name]) for name in LAYERS]
    return render_template("methods.html", layers=layers, READINESS=READINESS)


def limits():
    return render_template("limits.html", P=P, checks=CHECKS)


@app.route("/inspect")
def inspect_page():
    sc = scenario_arg(request.args.get("scenario", "dom"))
    try:
        layout = json.loads(request.args.get("layout", "{}"))
        if request.args.get("coins"):
            levels = E.levels_from_coins(json.loads(request.args["coins"]))
        else:
            levels = P.BASELINE[sc]
        works = json.loads(request.args["works"]) if request.args.get("works") else None
        seed = int(request.args.get("seed", 0))
        data = audit.inspect(sc, layout, levels, works, seed)
    except (ValueError, TypeError, json.JSONDecodeError) as err:
        abort(400, str(err))
    return render_template("inspect.html", d=data, sc=sc, S=SCENARIOS[sc], levels=levels,
                           CHECK=CHECK, layout=layout, args=request.args, seed=seed)


# JSON API -----------------------------------------------------------------

@app.route("/api/content")
def api_content():
    return jsonify({
        "checks": CHECKS, "tricks": [t for t in TRICKS if not t.get("variant_of")], "scenarios": SCENARIOS, "readiness": READINESS, "layers": LAYERS,
        "catchmap": {sc: E.catch_map(sc) for sc in P.SCENARIOS}, "catchhow": E.HOW,
        "rules": {sc: {"coins": s["coins"], "keys": s["keys"], "spies": s["spies"], "tamper": s["tamper"],
                        "leak": s["leak_per_person"], "slip": s["slip_per_person"]} for sc, s in P.SCENARIOS.items()},
        "baseline": P.BASELINE, "hidden_chips": P.HIDDEN_CHIPS, "runs": P.RUNS_PER_AUDIT,
        "slotq": SLOT_Q, "tracker": TRACKER, "risk": RISK, "riskfrom": risk_from(), "layouts": len(E.all_layouts()), "strips": strips(),
    })


def body():
    data = request.get_json(silent=True) or {}
    return data, scenario_arg(data.get("scenario", "dom"))


@app.route("/api/estimate", methods=["POST"])
def api_estimate():
    """Live risk while the Prover places chips (fast closed-form estimate)."""
    data, sc = body()
    layout = {t: int(data.get("layout", {}).get(t, 0)) for t in TRICK_IDS}
    return jsonify(E.detect(sc, layout, P.BASELINE[sc]))


@app.route("/api/prover", methods=["POST"])
def api_prover():
    data, sc = body()
    try:
        return jsonify(audit.prover_audit(sc, data.get("layout", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/verifier", methods=["POST"])
def api_verifier():
    data, sc = body()
    try:
        return jsonify(audit.verifier_audit(sc, data.get("coins", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/coverage", methods=["POST"])
def api_coverage():
    data, sc = body()
    levels = data.get("levels")
    works = data.get("works")
    return jsonify(audit.coverage(sc, levels, works))


if __name__ == "__main__":
    app.run(debug=True)
