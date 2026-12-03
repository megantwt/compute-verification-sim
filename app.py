"""Compute Verification Simulator: a policy war-game about checking AI compute.

Run locally with:  flask run
"""

import json

from flask import Flask, abort, jsonify, render_template, request

import theme
from sim import audit, estimate as E, params as P
from sim.content import CHECKS, CHECK, CHECK_IDS, LAYERS, READINESS, SCENARIOS, TRICKS, TRICK_IDS

app = Flask(__name__)
app.json.sort_keys = False  # keep checks and tricks in game order
app.register_blueprint(theme.bp)
app.context_processor(theme.context)


def scenario_arg(value):
    if value not in P.SCENARIOS:
        abort(400, "Unknown scenario")
    return value


def strips():
    """Catch chance for piles of 1, 3 and 5 chips, per size-sensitive check and step."""
    out = {}
    for sc in P.SCENARIOS:
        out[sc] = {}
        for c in CHECKS:
            if not c["size"]:
                continue
            trick = "edit" if c["id"] == "pow" else "hidden"
            out[sc][c["id"]] = {
                lvl: [E.check_probabilities(sc, {trick: n}, {c["id"]: lvl}).get(c["id"], 0) for n in (1, 3, 5)]
                for lvl in (1, 2, 3)
            }
    return out


@app.route("/")
def game():
    return render_template("game.html")


@app.route("/methods")
def methods():
    layers = [(name, [c for c in CHECKS if c["layer"] == name]) for name in LAYERS]
    return render_template("methods.html", layers=layers, READINESS=READINESS)


@app.route("/limits")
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
        "checks": CHECKS, "tricks": TRICKS, "scenarios": SCENARIOS, "readiness": READINESS, "layers": LAYERS,
        "rules": {sc: {"coins": s["coins"], "keys": s["keys"], "spies": s["spies"]} for sc, s in P.SCENARIOS.items()},
        "baseline": P.BASELINE, "hidden_chips": P.HIDDEN_CHIPS, "runs": P.RUNS_PER_AUDIT,
        "layouts": len(E.all_layouts()), "strips": strips(),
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
