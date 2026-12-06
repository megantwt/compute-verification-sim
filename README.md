# Compute Verification Simulator

#### Video Demo: <ADD YOUTUBE URL>

#### Description

Compute Verification Simulator is a policy war-game about how regulators and governments could check the computing power used to train frontier AI models. It is built for policymakers with no technical background. Players take both sides of verification: first the **Prover**, which secretly trained a model on more chips than the rule allows and must hide the extra ones, then the **Verifier**, which has a limited budget to build checks while the Prover adapts to whatever it builds.

The game is grounded in Baker, Kulp, Marks, Brundage and Heim, [*Verifying International Agreements on AI*](https://arxiv.org/abs/2507.15916) (RAND, 2025). It borrows the paper's Prover/Verifier vocabulary, its split of verification into subgoals (are declared uses accurate, and is anything undeclared), and its layers of verification mechanisms: on-chip, off-chip, personnel and intelligence. Readiness ratings for each check follow Samar Ansari, [*Hardware-Level Governance of AI Compute*](https://arxiv.org/abs/2604.04712) (2026), which rates 20 hardware governance mechanisms on a four-point feasibility scale; chip location tracking is taken from that paper, and weight snapshots from Shavit (2023).

## How to play

1. **Briefing.** Plain-language cards explain who the Prover and Verifier are, what chips and compute are, the rule, and what verification means. A scenario switch chooses between **domestic** (a regulator checking a company) and **international** (State B checking State A under a treaty).
2. **Prover's turn.** The Prover trained on 10 chips; the rule allows 5. The player drags the 5 extra chips onto seven tricks (split the run, falsify logs, delete logs, withhold logs, unregistered chips, move chips to a secret site, undeclared data centre). Each trick card explains in plain sentences why it is hard to catch and what could catch it. Then the result is worked out step by step against today's checks.
3. **Verifier's resources.** One card per resource: coins (budget), steps, checks that are not built yet, size-sensitive checks, and, internationally, permission keys.
4. **Verifier's turn.** The player drags coins onto nine checks, grouped by layer and tagged with their readiness. Each check has three steps; hovering a step explains what it buys and costs. Checks that are not ready today need development coins first, and development fails one time in six (near-term) or one time in three (needs R&D). Internationally, checks that work inside State A also use permission keys, which are used up automatically and cannot be bought with coins. When the audit runs, the Prover tries all 462 ways of hiding its chips and picks the one this setup is least likely to catch. The result is shown as a step-by-step calculation (each check's chance, the chance they all miss, the final chance), split into proven and suspected-only detections when spies are involved, and checked against 300 simulated audits.
5. **Debrief.** A coverage table answers "If the Prover hides all 5 chips with this trick, will this check catch it?", with auto-written takeaways and the plans the Prover used against the player.

Every result links to a **"how this was worked out"** page showing one example audit: the chips drawn in their facilities with what each was fitted with, a card for what each funded check found, the step-by-step calculation, one hidden chip's records drawn as diary pages with their seals, and the model snapshots.

The lessons the game is designed to surface: no single check catches every trick, so a determined Prover always finds the gap in a thin setup; splitting a run across "separate" models is only reliably caught by technology that does not exist yet; and between states, the checks a state cannot refuse (intelligence) are the ones whose evidence cannot be shown.

## How the simulation works

Every audit builds a small world in an **in-memory SQLite database** (`sim/schema.sql`): facilities, chips, a registry, weekly log chains, declared models, weight snapshots, tap observations, meter readings and a staff roster. Each chip's log is a **hash chain**: every entry stores the SHA-256 hash of the previous one, and chips fitted with signed logging also seal each entry and an end-of-log marker with an **HMAC** keyed by a secret held in the chip (a stand-in for the public-key signatures real hardware would use).

The Prover's tricks are applied as **real changes to that data** (`sim/tricks.py`). Falsifying lowers the recorded work and recomputes the hashes, which anyone can do, but cannot re-create the seals without the chip's key. Moving registered chips to a secret site falsifies their records the same way, and their answers to location challenges arrive too slowly for their registered site. Deleting removes entries and relinks the chain, which breaks the sealed end marker. Withholding drops a chip's records entirely. A split run is declared as a second model whose snapshots secretly chain to the first. In the international scenario a state can tamper with its own hardware, so a forged seal passes half the time.

The Verifier's checks run **as code over what a Verifier could see** (`sim/checks.py`): SQL for registered chips that went silent, full chain and seal verification, snapshot lineage across declared models, tap traffic compared with what the logs claim, meter readings against a noise threshold, and per-person draws for whistleblowers and interviews. Ground truth lives in a separate table that checks never read.

Because simulating 462 hiding plans × 300 audits on every click would be slow, `sim/estimate.py` holds a **closed-form version** of the same model. It scores every plan for the adaptive Prover, drives the live risk readout and fills the debrief table. A test checks that it agrees with the Monte Carlo simulation to within 5 percentage points; in practice they agree to about 1.

## Files

- `app.py` — Flask routes for the game and reference pages, plus a small JSON API (`/api/content`, `/api/estimate`, `/api/prover`, `/api/verifier`, `/api/coverage`).
- `sim/params.py` — every tunable number in one place. These are teaching placeholders, not empirical estimates, and the Limits page renders them.
- `sim/content.py` — all player-facing names and text for checks, tricks and scenarios, including the five-field description of each check.
- `sim/schema.sql` — tables for one simulated world.
- `sim/world.py` — builds an honest world and writes signed hash chains.
- `sim/tricks.py` — the seven tricks as data changes.
- `sim/checks.py` — the nine checks as code.
- `sim/estimate.py` — the closed-form model, the adaptive Prover, and coin/step/key rules.
- `sim/audit.py` — Monte Carlo audits, development rolls, the Prover's and Verifier's turns, the debrief table and the Inspect view.
- `templates/` — `game.html` (shell for the five-step game), `inspect.html` (how a result was worked out, drawn visually), `methods.html` (each check explained with five questions, its readiness and its source), `limits.html` (what the model leaves out and every parameter).
- `static/game.js` — the game interface: drag-and-drop chips and coins, results, debrief.
- `static/style.css` — the mission-control theme (amber for the Prover, blue for the Verifier).
- `tests/test_sim.py` — tests for each check, the coin rules, the adaptive Prover, the API, and agreement between simulation and estimate.

## Design decisions

- **Start from the decision.** A detail is included only if it changes a policymaker's choice: what to require now, what research to fund, or what to demand of chipmakers. That is why the game shows development costs and failure risk but never mentions FLOP.
- **Allocation is the game.** Both sides place scarce things (chips and coins), so the trade-offs are felt rather than read.
- **Worst case, on purpose.** The Prover sees the Verifier's whole setup. Treaty verification measures are usually written into the agreement, so this is realistic as well as cautious.
- **Permission as a separate limit.** A regulator can legally enter a company's data centre; a foreign state cannot. Modelling permission as keys that money cannot buy captures the central difference between domestic and international verification.
- **Results from simulation, not lookup.** Detection rates come out of running checks on generated data, so the Inspect page can show exactly why a check fired.

## Running locally

```
pip install -r requirements.txt
flask run
python -m pytest -q
```

## Deploying (PythonAnywhere)

1. Create a PythonAnywhere account and upload this folder (or `git clone` it from GitHub in a Bash console).
2. On the Web tab, add a new web app with **Manual configuration** and a recent Python 3.
3. Set the source directory to the project folder, and edit the WSGI file to:
   ```python
   import sys
   sys.path.insert(0, "/home/<username>/compute-verification-sim")
   from app import app as application
   ```
4. Flask is usually preinstalled; if not, run `pip install --user flask` in a Bash console. Reload the web app.

Nothing needs to persist between visits, because every simulated world lives in memory.

## AI assistance

<!-- Megan: edit this to match CS50's citation policy and what you did yourself. -->
This project was developed with substantial help from Claude (Anthropic). I set the research framing, audience and design through several rounds of playable prototypes, and Claude wrote much of the code to that design. All player-facing content and parameters were reviewed and edited by me.

## Tuning the design

Every visual value (colours, corners, spacing, fonts, texture, illustrations, animation) is a design token in `static/style.css`. When you run the site on your own computer, a **Design** button appears in the bottom-right corner (or press Cmd + .). It opens a panel of sliders that change the page live.

- **Starting points** load a whole look at once. Tweak from there.
- **Snapshots** keep versions to compare, and **Before / after** flips between your changes and the saved design.
- **Notes for Claude** is a place to write what you like and what feels off.
- **Save to project** writes everything to `static/theme.json`. That file is what ships: the server applies it on every page. Commit it so it is shared.

The panel only appears on `localhost`, so visitors to the deployed site never see it. Set the `CVS_TUNER` environment variable to show it elsewhere.
