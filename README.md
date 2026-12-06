# Compute Verification Simulator

#### Video Demo: <ADD YOUTUBE URL>

#### Description:

Compute Verification Simulator is an interactive game about how regulators could check the computing power ("compute") used to train frontier AI models. It is written for policymakers with no technical background. Its purpose is to show which verification methods available today can detect an AI developer that is trying to evade a compute rule, where the gaps are, and which new methods would close them. Political feasibility is deliberately out of scope.

The story is simple: a developer trained a model on 10 chips, but the rule only allows 5 without reporting it. The player takes both sides:

1. **Developer.** Hide the 5 extra chips using six tricks, then see how likely today's checks are to catch you.
2. **Regulator (local).** As a national regulator, spend a limited budget on verification methods. The Developer sees your setup, tries all 252 ways of hiding its chips, and picks the one you are least likely to catch.
3. **Regulator (international).** Do it again as one state checking another under a treaty: inspections inside the other state need its permission, a state can tamper with its own chips, and national intelligence becomes available but only gives suspicion, not shareable proof.
4. **Debrief.** A table shows how likely each check, working alone, is to catch each trick, so the player can see that no single check covers everything and why layering checks matters.

The game draws on Baker, Kulp, Marks, Brundage and Heim, [*Verifying International Agreements on AI*](https://arxiv.org/abs/2507.15916) (RAND, 2025) for its framing and layers of verification (on-chip, off-chip, personnel and intelligence), on Ansari, [*Hardware-Level Governance of AI Compute*](https://arxiv.org/abs/2604.04712) (2026) for how ready each method is, and on Shavit, [*What does it take to catch a Chinchilla?*](https://arxiv.org/abs/2303.11341) (2023) for proof of training. All numbers are illustrative teaching values, not empirical estimates.

## How it works

The game has two halves that talk through a small JSON API:

```
Browser (static/game.js)  -- asks -->  Flask (app.py)  -- calls -->  sim/ package (the model)
        <-- JSON results --                                <-- probabilities --
```

**The tricks** the Developer can use are: split the run (declare one 10-chip run as two 5-chip runs), tamper with or withhold logs, unregistered chips, move chips to a secret site, a hidden data centre, and renting cloud compute through front companies.

**The checks** the Regulator can fund are: inspections and the chip registry, power metering, attested chip logs, proof of training, insider reporting, and (internationally) national intelligence. Each check has three steps bought with coins. Checks that are not ready today first need development coins, and development fails 1 time in 6 (nearer-term) or 1 time in 3 (longer-term). Internationally, steps that work inside the other state also use permission keys, which coins cannot buy.

**The model.** For a hiding plan, `sim/estimate.py` works out each funded check's chance of catching it from a table of catch rates, adjusted for how many chips are involved, for tampering in the international game, and for how many people know about the evasion. The chances are combined assuming checks work independently: the evasion slips through only if every check misses. The adaptive Developer (`best_plan`) scores all 252 plans and picks the least detectable one.

**The simulation.** To check the maths and to show a worked example, `sim/audit.py` also runs 300 simulated audits per result, and `sim/world.py` can build a whole simulated data centre in an in-memory SQLite database. Each chip's log is a hash chain sealed by the chip (an HMAC with a key only the chip holds). The Developer's tricks are applied as real changes to that data (`sim/tricks.py`): an edited log can have its hashes recomputed, but not its seals, so the edit is exposed. The Regulator's checks then run as code over what a regulator could see (`sim/checks.py`). A test confirms that the simulation agrees with the closed-form maths.

**Results are never shown as percentages.** Every chance is shown as one of five bands (Very unlikely, Unlikely, Even chance, Likely, Very likely) with a gauge or a five-step bar, followed by a list of the ways the evasion could be caught and a plain-language explanation of why the chance lands where it does.

## Files

### Top level

- `app.py` — the Flask web server. It serves the pages (`/`, `/about`, `/inspect`) and the JSON API: `/api/content` (all the game's data, sent once when the page loads), `/api/prover` (the Developer's turn), `/api/verifier` (the Regulator's turn), `/api/coverage` (the Debrief table) and `/api/estimate` (a quick estimate). It also works out when each trick becomes risky enough to show a red warning.
- `theme.py` — applies the saved look (`static/theme.json`) as CSS variables on every page, and serves the design panel's save endpoint when the panel is switched on.
- `requirements.txt` — Python packages to install.
- `conftest.py` — empty; lets pytest find the project's modules.

### `sim/` — the simulation model

- `content.py` — the game's content as data: the six checks and six tricks (lists of dictionaries with names, descriptions, costs and steps), scenario wording, readiness labels and risk warnings, plus lookup dictionaries such as `CHECK` and `TRICK`.
- `params.py` — every number in the model in one place: budgets and keys, catch-rate tables by check, trick and step, tampering rates, insider rates and development failure rates.
- `estimate.py` — the core maths: each check's chance of catching a plan (`check_probabilities`), combining them (`combine`), the full result with what each check exposes (`detect`), the adaptive Developer (`best_plan`), and the coin, step and key rules (`level_of`, `validate_coins`).
- `audit.py` — the two turns (`prover_audit`, `verifier_audit`), development rolls, the 300-audit simulation, the Debrief table (`coverage`) and the data for the "how this was worked out" page (`inspect`).
- `world.py` — builds an honest simulated data centre in SQLite and writes each chip's sealed hash-chained log.
- `tricks.py` — applies the Developer's tricks as changes to that data.
- `checks.py` — the Regulator's checks as code over the data, including full log-chain and seal verification. Three checks from an earlier version (location tracking, network taps, cloud customer checks) are kept but not used.
- `schema.sql` — the database tables for one simulated world.

### `templates/` — HTML pages

- `layout.html` — the shared page frame: header, navigation, theme and scripts.
- `game.html` and `_hero.html` — the game page and its animated title; the game itself is drawn into it by `game.js`.
- `about.html` — the purpose of the game, the sources it relies on, its built-in assumptions and what it leaves out.
- `inspect.html` — "See how this was worked out": one example audit with the chips, what each check found and a chip's sealed log.
- `methods.html`, `limits.html` — pages from an earlier version, no longer used (their old addresses redirect to About).

### `static/` — what runs in the browser

- `game.js` — the whole game interface: the game state, drawing each stage (`render`), chip and coin drag-and-drop, calling the API, and writing the results and explanations for both sides.
- `dczoom.js` — the zoomable isometric data centre drawn on a canvas: four zoom levels on the briefing, and one frame per trick or check, each with a Without/With view.
- `illus.js` — the small line illustrations on the briefing cards.
- `isowave.js` — the wave animation beside the title.
- `glow.js` — the soft light that follows the cursor.
- `style.css` — all the styling; `theme.json` holds the chosen look.
- `tuner.js`, `tuner.css` — a design panel used while designing; hidden unless the app is started with `CVS_TUNER=1`.

### `tests/`

- `test_sim.py` — 19 tests: there are 252 hiding plans; sealed logs catch edits; the registry catches withheld logs; proof of training links split runs; intelligence gives suspicion but not proof; the simulation matches the closed-form maths; the adaptive Developer picks the least detectable plan; the coin and key rules hold; and the pages and API work.

Every function in the code has a docstring or comment explaining its arguments, return value and the steps it follows in pseudocode.

## Design decisions

- **Start from the decision.** A detail is included only if it changes what a policymaker would require, fund or ask for. That is why the game shows development costs and failure risk but never mentions FLOP.
- **Allocation is the game.** Both sides place scarce things (chips and coins), so the trade-offs are felt rather than read.
- **Worst case, on purpose.** The Developer sees the Regulator's whole setup and picks the gap. Treaty verification measures are usually written into the agreement, so this is realistic as well as cautious.
- **Permission as a separate limit.** A regulator can legally enter a company's data centre; a foreign state cannot. Modelling permission as keys that money cannot buy captures the central difference between local and international verification.
- **No percentages.** Precise numbers would suggest a precision the model does not have, so every chance is shown as a band.
- **One model, checked two ways.** The fast closed-form maths drives the game, and a full simulation over generated data both checks it and lets the Inspect page show exactly why a check fired.

## Running locally

```
pip install -r requirements.txt
flask run
python -m pytest -q
```

If port 5000 is in use (on a Mac, AirPlay often uses it), run `flask run --port 5001` and open http://127.0.0.1:5001.

## Deploying (PythonAnywhere)

1. Create a PythonAnywhere account and `git clone` this repository in a Bash console.
2. On the Web tab, add a new web app with **Manual configuration** and a recent Python 3.
3. Set the source directory to the project folder, and edit the WSGI file to:
   ```python
   import sys
   sys.path.insert(0, "/home/<username>/compute-verification-sim")
   from app import app as application
   ```
4. Run `pip install --user -r requirements.txt` in a Bash console if Flask is missing, then reload the web app.

Nothing needs to persist between visits, because every simulated world lives in memory.

## AI assistance

<!-- Megan: edit this to match CS50's citation policy and what you did yourself. -->
This project was developed with substantial help from Claude (Anthropic). I set the research framing, audience and design through several rounds of playable prototypes, and Claude wrote much of the code to that design. All player-facing content and parameters were reviewed and edited by me.
