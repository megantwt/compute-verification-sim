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
    """Check that a scenario name is one the game knows ("dom" or "int").

    Pseudocode:
        if value is not a key of params.SCENARIOS:
            stop the request with error 400
        return value
    """
    if value not in P.SCENARIOS:
        abort(400, "Unknown scenario")
    return value


# Which hiding technique each size-sensitive check is shown against on its step tooltips.
STRIP_TRICK = {"pow": "edit", "intel": "hidden", "kyc": "cloud", "ins": "unreg"}


def risk_from():
    """For each trick, find the chip count at which piling on one more chip makes it noticeably riskier.

    Used for the red warnings on the Developer page.

    Pseudocode:
        for each scenario:
            for each trick:
                for k = 0 .. 5 chips: p[k] = chance today's checks catch k chips hidden with this trick
                answer = first k (from 2) where the trick has a warning message,
                         band(p[k]) is "Even chance" or worse, and band(p[k]) > band(p[k - 1])
                (None if that never happens)
        return {scenario: {trick: answer}}
    """
    band = lambda p: 0 if p < .15 else 1 if p < .35 else 2 if p < .65 else 3 if p < .85 else 4
    out = {}
    for sc in P.SCENARIOS:
        out[sc] = {}
        for t in TRICK_IDS:
            ps = [E.detect(sc, {t: k}, P.BASELINE[sc])["any"] for k in range(0, P.HIDDEN_CHIPS + 1)]
            out[sc][t] = next((k for k in range(2, len(ps)) if t in RISK and band(ps[k]) >= 2 and band(ps[k]) > band(ps[k - 1])), None)
    return out


def tracker():
    """Pre-compute the chance of catching each trick for every possible way of funding the checks.

    Pseudocode:
        for each scenario:
            ids = the checks available in that scenario
            for every combination of steps (0-3) across those checks:
                levels = the checks with a step above 0
                row = for each trick: chance (in %) of catching all 5 chips hidden that way
                table[steps as a string, e.g. "10203"] = row
        return {scenario: {"checks": ids, "table": table}}
    """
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
    """Chance each size-sensitive check catches 1, 3 or 5 hidden chips, at each step.

    Pseudocode:
        for each scenario:
            for each check whose strength depends on how many chips are hidden:
                trick = the trick that check is shown against (STRIP_TRICK)
                for step 1, 2, 3:
                    values = [chance it catches 1, 3 and 5 chips hidden with that trick]
        return {scenario: {check: {step: values}}}
    """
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
    """Serve the game page (the game itself is drawn in the browser by static/game.js).

    Pseudocode:
        return the game.html template
    """
    return render_template("game.html")


@app.route("/about")
def about():
    """Serve the About page.

    Pseudocode:
        return the about.html template
    """
    return render_template("about.html")


@app.route("/methods")
@app.route("/limits")
def old_pages():
    """Send anyone using the old /methods or /limits links to the About page.

    Pseudocode:
        redirect to /about
    """
    return redirect(url_for("about"))


@app.route("/inspect")
def inspect_page():
    """The "See how this was worked out" page: one example audit shown in full.

    Pseudocode:
        scenario = the ?scenario= argument (checked by scenario_arg)
        layout   = where the 5 chips were hidden (the ?layout= JSON)
        if ?coins= is given: levels = the steps those coins buy
        else:                levels = today's checks for this scenario
        works = which checks survived development (the ?works= JSON), if given
        data = audit.inspect(scenario, layout, levels, works, seed)
        if any argument is malformed: stop with error 400
        return the inspect.html template filled with data
    """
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
    """Everything the browser needs to draw the game, sent once when the page loads.

    Pseudocode:
        return JSON with:
            the checks, the tricks (without internal variants), the scenarios,
            readiness labels, which checks can catch which tricks,
            each scenario's rules (coins, keys, spies, tampering, insider rates),
            today's checks, chip count, audits per run,
            the pre-computed tracker, risk warnings and the chip counts that trigger them,
            the number of possible hiding plans, and the size strips
    """
    return jsonify({
        "checks": CHECKS, "tricks": [t for t in TRICKS if not t.get("variant_of")], "scenarios": SCENARIOS, "readiness": READINESS, "layers": LAYERS,
        "catchmap": {sc: E.catch_map(sc) for sc in P.SCENARIOS}, "catchhow": E.HOW,
        "rules": {sc: {"coins": s["coins"], "keys": s["keys"], "spies": s["spies"], "tamper": s["tamper"],
                        "leak": s["leak_per_person"], "slip": s["slip_per_person"]} for sc, s in P.SCENARIOS.items()},
        "baseline": P.BASELINE, "hidden_chips": P.HIDDEN_CHIPS, "runs": P.RUNS_PER_AUDIT,
        "slotq": SLOT_Q, "tracker": TRACKER, "risk": RISK, "riskfrom": risk_from(), "layouts": len(E.all_layouts()), "strips": strips(),
    })


def body():
    """Read the JSON a browser posted, and its scenario.

    Pseudocode:
        data = the request's JSON (or {} if there is none)
        scenario = data["scenario"] (default "dom"), checked by scenario_arg
        return data, scenario
    """
    data = request.get_json(silent=True) or {}
    return data, scenario_arg(data.get("scenario", "dom"))


@app.route("/api/estimate", methods=["POST"])
def api_estimate():
    """Instant estimate of how likely today's checks are to catch a hiding plan.

    Pseudocode:
        data, scenario = body()
        layout = number of chips on each trick (missing tricks = 0)
        return estimate.detect(scenario, layout, today's checks) as JSON
    """
    data, sc = body()
    layout = {t: int(data.get("layout", {}).get(t, 0)) for t in TRICK_IDS}
    return jsonify(E.detect(sc, layout, P.BASELINE[sc]))


@app.route("/api/prover", methods=["POST"])
def api_prover():
    """The Developer's turn: score the player's hiding plan against today's checks.

    Pseudocode:
        data, scenario = body()
        try:    return audit.prover_audit(scenario, data["layout"]) as JSON
        except: return the error message with status 400 (e.g. not exactly 5 chips placed)
    """
    data, sc = body()
    try:
        return jsonify(audit.prover_audit(sc, data.get("layout", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/verifier", methods=["POST"])
def api_verifier():
    """The Regulator's turn: run the player's funded checks against the Developer's best response.

    Pseudocode:
        data, scenario = body()
        try:    return audit.verifier_audit(scenario, data["coins"]) as JSON
        except: return the error message with status 400 (e.g. too many coins or keys)
    """
    data, sc = body()
    try:
        return jsonify(audit.verifier_audit(sc, data.get("coins", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/coverage", methods=["POST"])
def api_coverage():
    """The Debrief table: how well each check, alone, catches each trick.

    Pseudocode:
        data, scenario = body()
        return audit.coverage(scenario, data["levels"], data["works"]) as JSON
    """
    data, sc = body()
    levels = data.get("levels")
    works = data.get("works")
    return jsonify(audit.coverage(sc, levels, works))


if __name__ == "__main__":
    app.run(debug=True)
