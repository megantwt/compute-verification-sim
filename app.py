"""Compute Verification Simulator: a policy war-game about checking AI compute.

Run locally with:  flask run
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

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
    """Check that a scenario name is one the game knows.

    Args:
        value (str): the scenario name sent by the browser, "dom" (local) or "int" (international).
    Returns:
        str: the same name, if valid.
    Uses: params.SCENARIOS (dict keyed by scenario name), flask.abort().

    Pseudocode:
        if value is not a key in the dict params.SCENARIOS:
            call abort(400) to stop the request with a "Bad request" error
        return value
    """
    if value not in P.SCENARIOS:
        abort(400, "Unknown scenario")
    return value


# Which hiding technique each size-sensitive check is shown against on its step tooltips.
STRIP_TRICK = {"pow": "edit", "intel": "hidden", "kyc": "cloud", "ins": "unreg"}


def risk_from():
    """For each trick, find the chip count at which adding one more chip makes it noticeably riskier.

    Used for the red "Riskier the more you do this" warnings on the Developer page.

    Returns:
        dict[str, dict[str, int | None]]: {scenario: {trick id: chip count, or None}}.
    Uses: estimate.detect(), params.BASELINE (today's checks), content.RISK (dict of warning texts).

    Pseudocode:
        band = small function turning a probability (float 0-1) into a band number (int 0-4)
        out = {}                                  # dict that will hold the answer
        for each scenario name in params.SCENARIOS:
            out[scenario] = {}
            for each trick id in TRICK_IDS (list of str):
                ps = list of 6 floats: detect(scenario, {trick: k}, today's checks)["any"] for k = 0..5
                answer = first k from 2 upwards where:
                             the trick has a warning in RISK, and
                             band(ps[k]) >= 2 ("Even chance" or worse), and
                             band(ps[k]) > band(ps[k - 1])  (this chip moved it up a band)
                         or None if no k qualifies (uses next() with a default)
                out[scenario][trick] = answer
        return out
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

    Run once when the app starts; the result is stored in TRACKER.

    Returns:
        dict[str, dict]: {scenario: {"checks": list of check ids, "table": dict[str, list[int]]}}.
    Uses: itertools.product() to list every combination, estimate.detect().

    Pseudocode:
        out = {}
        for each scenario:
            ids = list of check ids available in that scenario (intelligence only internationally)
            table = {}                            # dict: steps string -> list of percentages
            for lv in itertools.product(range(4), repeat=len(ids)):   # every tuple of steps 0-3, one per check
                levels = dict {check id: step} for the checks whose step is above 0
                row = list of ints: round(100 * detect(scenario, {trick: 5}, levels)["any"]) for each trick
                table["".join(steps as text)] = row      # key is a string such as "10203"
            out[scenario] = {"checks": ids, "table": table}
        return out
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

    Returns:
        dict: {scenario: {check id: {step (int 1-3): [p1, p3, p5] (list of 3 floats)}}}.
    Uses: estimate.check_probabilities(), STRIP_TRICK (dict: check id -> the trick it is shown against).

    Pseudocode:
        out = {}
        for each scenario:
            out[scenario] = {}
            for each check c in CHECKS (list of dicts):
                if c["size"] is False (its strength does not depend on chip count): skip it
                trick = STRIP_TRICK[c["id"]]
                out[scenario][c["id"]] = {step: [check_probabilities(scenario, {trick: n}, {c: step}).get(c, 0)
                                                  for n in (1, 3, 5)]
                                          for step in (1, 2, 3)}       # dict comprehension
        return out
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
    """Serve the game page; the game itself is drawn in the browser by static/game.js.

    Returns:
        str: the HTML of templates/game.html, made by flask.render_template().
    """
    return render_template("game.html")


@app.route("/about")
def about():
    """Serve the About page.

    Returns:
        str: the HTML of templates/about.html, made by flask.render_template().
    """
    return render_template("about.html")


@app.route("/methods")
@app.route("/limits")
def old_pages():
    """Send anyone using the old /methods or /limits links to the About page.

    Returns:
        Response: an HTTP 302 redirect to /about (flask.redirect() with url_for("about")).
    """
    return redirect(url_for("about"))


@app.route("/inspect")
def inspect_page():
    """The "See how this was worked out" page: one example audit shown in full.

    Reads from the URL (request.args, a dict of strings):
        scenario (str), layout (JSON text -> dict[str, int] chips per trick),
        coins (optional JSON text -> dict[str, int]), works (optional JSON text -> list[str]), seed (int).
    Returns:
        str: the HTML of templates/inspect.html.
    Uses: scenario_arg(), json.loads(), estimate.levels_from_coins(), audit.inspect(), flask.render_template().

    Pseudocode:
        sc = scenario_arg(request.args.get("scenario", "dom"))
        try:
            layout = json.loads(the layout text)               # str -> dict
            if a coins argument is present:
                levels = levels_from_coins(json.loads(coins))  # dict check -> step
            else:
                levels = params.BASELINE[sc]                   # today's checks
            works = json.loads(works) if given, else None      # list of checks that survived R&D
            seed = int(seed argument, default 0)               # so the same example can be shown again
            data = audit.inspect(sc, layout, levels, works, seed)   # dict of everything the page shows
        except ValueError / TypeError / JSONDecodeError:
            abort(400) with the error message
        return render_template("inspect.html", the data and labels)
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
                           CHECK=CHECK, layout=layout, args=request.args, seed=seed,
                           TRICK=TRICK, as_regulator=bool(request.args.get("coins")), power_share=P.POWER_PER_CHIP)


# JSON API -----------------------------------------------------------------

@app.route("/api/content")
def api_content():
    """Everything the browser needs to draw the game, sent once when the page loads.

    Returns:
        Response: JSON (a dict) made by flask.jsonify(), containing:
            checks (list of dicts), tricks (list of dicts, internal variants removed), scenarios (dict),
            readiness (dict), layers (list), catchmap (dict: scenario -> {trick: [check ids]}),
            catchhow (dict of strings), rules (dict per scenario: coins, keys, spies, tamper, leak, slip),
            baseline (dict), hidden_chips (int 5), runs (int 300), slotq (dict), tracker (dict),
            risk (dict of strings), riskfrom (dict from risk_from()), layouts (int 252), strips (dict).
    Uses: estimate.catch_map(), risk_from(), estimate.all_layouts(), strips().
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

    Returns:
        tuple[dict, str]: (the posted data, the checked scenario name).
    Uses: flask.request.get_json(), scenario_arg().

    Pseudocode:
        data = request.get_json(silent=True) or {}     # dict; {} if the body is empty or not JSON
        return data, scenario_arg(data.get("scenario", "dom"))
    """
    data = request.get_json(silent=True) or {}
    return data, scenario_arg(data.get("scenario", "dom"))


@app.route("/api/estimate", methods=["POST"])
def api_estimate():
    """Instant estimate of how likely today's checks are to catch a hiding plan (POST /api/estimate).

    Returns:
        Response: JSON of the dict from estimate.detect().
    Uses: body(), estimate.detect().

    Pseudocode:
        data, sc = body()
        layout = dict {trick id: int(chips sent for it, default 0)} for every trick
        return jsonify(detect(sc, layout, params.BASELINE[sc]))
    """
    data, sc = body()
    layout = {t: int(data.get("layout", {}).get(t, 0)) for t in TRICK_IDS}
    return jsonify(E.detect(sc, layout, P.BASELINE[sc]))


@app.route("/api/prover", methods=["POST"])
def api_prover():
    """The Developer's turn: score the player's hiding plan against today's checks (POST /api/prover).

    Returns:
        Response: JSON of audit.prover_audit()'s dict, or {"error": str} with status 400.
    Uses: body(), audit.prover_audit().

    Pseudocode:
        data, sc = body()
        try:
            return jsonify(prover_audit(sc, data["layout"]))    # layout: dict trick -> chips
        except ValueError as err:                              # e.g. not exactly 5 chips placed
            return jsonify({"error": str(err)}), 400
    """
    data, sc = body()
    try:
        return jsonify(audit.prover_audit(sc, data.get("layout", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/verifier", methods=["POST"])
def api_verifier():
    """The Regulator's turn: run the funded checks against the Developer's best response (POST /api/verifier).

    Returns:
        Response: JSON of audit.verifier_audit()'s dict, or {"error": str} with status 400.
    Uses: body(), audit.verifier_audit().

    Pseudocode:
        data, sc = body()
        try:
            return jsonify(verifier_audit(sc, data["coins"]))   # coins: dict check id -> int
        except ValueError as err:                              # too many coins or keys, or nothing switched on
            return jsonify({"error": str(err)}), 400
    """
    data, sc = body()
    try:
        return jsonify(audit.verifier_audit(sc, data.get("coins", {})))
    except ValueError as err:
        return jsonify({"error": str(err)}), 400


@app.route("/api/coverage", methods=["POST"])
def api_coverage():
    """The Debrief table: how well each check, alone, catches each trick (POST /api/coverage).

    Returns:
        Response: JSON of audit.coverage()'s dict.
    Uses: body(), audit.coverage().

    Pseudocode:
        data, sc = body()
        levels = data.get("levels")     # dict check -> step from the last audit, or None
        works  = data.get("works")      # list of checks that survived R&D, or None
        return jsonify(coverage(sc, levels, works))
    """
    data, sc = body()
    levels = data.get("levels")
    works = data.get("works")
    return jsonify(audit.coverage(sc, levels, works))


if __name__ == "__main__":
    app.run(debug=True)
