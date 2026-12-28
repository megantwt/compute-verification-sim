# Design

A technical overview of Compute Verification Simulator for a fellow CS50 student. How to install and play it is in [README.md](README.md). Every function in the code also has a docstring or comment with its arguments, return value and pseudocode.

## Project structure

The project is a Flask app. The browser draws the game; Python does the maths. They talk through a small JSON API.

```
Browser (static/game.js)  -- POST /api/... -->  Flask (app.py)  -- calls -->  sim/ (the model)
        <-- JSON results --                                      <-- probabilities --
```

```
app.py              Flask routes: pages (/, /about, /inspect) and the JSON API
theme.py            Applies the saved look (static/theme.json) as CSS variables
sim/
  content.py        The checks, techniques ("tricks" in the code) and scenario wording, as lists of dictionaries
  params.py         Every number in the model (budgets, catch-rate tables, failure rates)
  estimate.py       The closed-form model, the adaptive Developer, coin/step/key rules
  audit.py          The Developer's and Regulator's turns, the 300-audit simulation, the Debrief table
  world.py          Builds one simulated data centre in an in-memory SQLite database
  tricks.py         Applies the Developer's tricks to that data
  checks.py         The Regulator's checks, run as code over that data
  schema.sql        The database tables
templates/          layout.html (shared frame), game.html (front page and game), about.html, inspect.html
static/
  game.js           The game interface: state, the introduction, rendering each stage, drag and drop, results
  dczoom.js         The zoomable isometric data centre, drawn on a canvas
  illus.js, isowave.js, glow.js   Line illustrations, the front page's interactive wave, cursor glow
  style.css, theme.json           Styling and the chosen look
tests/test_sim.py   19 tests of the model, the rules and the API
```

**How one click flows through the code.** When the player presses *Face the inspection*:

1. `runRed()` in `game.js` sends the hiding plan (a dictionary of chips per trick) to `POST /api/prover`.
2. `api_prover()` in `app.py` calls `audit.prover_audit()`.
3. That calls `estimate.detect()`, which calls `check_probabilities()` (each check's chance) and `combine()` (the overall chance), and `audit.simulate()` runs 300 audits as a check.
4. The result comes back as JSON, and `render()` draws it with `caughtList()`.

The Regulator's turn is the same, except that `audit.verifier_audit()` first checks the coins against the rules, rolls whether each check that needs R&D works, and then asks `estimate.best_plan()` for the Developer's best response before scoring it.

## Key design decisions

### 1. A closed-form model, checked by a simulation

**Decision.** The game's numbers come from a closed-form model (`sim/estimate.py`): each check's chance of catching a plan is looked up in a table of catch rates and adjusted for how many chips are involved, for tampering, and for how many people know. Checks are assumed independent, so the evasion slips through only if every check misses: `1 - product(1 - p)`. A separate simulation (`sim/world.py`, `tricks.py`, `checks.py`) builds real data in SQLite, with hash-chained logs sealed by each chip, applies the tricks as real changes, and runs the checks as code.

**Alternatives.** (a) Use only the simulation. (b) Use only a lookup table.

**Trade-offs.** The adaptive Developer has to score all 252 hiding plans on every audit. Simulating each plan 300 times on every click would be far too slow, so the closed form drives the game. But a lookup alone cannot show *why* a check fired, and it is easy to get wrong. The simulation gives the Inspect page a real worked example, and `test_simulation_matches_closed_form_estimate` checks that the two agree to within 5 percentage points. The cost is maintaining the same model twice.

### 2. A worst-case, adaptive Developer

**Decision.** When the Regulator runs an audit, the Developer sees the whole setup and picks the plan it is least likely to be caught with (`best_plan()` uses `min()` over all 252 plans, with fixed tie-breaks so the same setup always gives the same answer).

**Alternatives.** A random Developer, or a fixed plan.

**Trade-offs.** A random Developer would reward setups that only look strong on average, which is the wrong lesson for policy: a determined evader looks for the gap. The worst case teaches that layering checks matters, and is realistic because treaty verification measures are usually written into the agreement. The downside is that results can feel harsh, so every result explains why the Developer chose its plan.

### 3. Bands instead of percentages

**Decision.** Every chance is shown as one of five bands (Very unlikely, Unlikely, Even chance, Likely, Very likely) with a gauge or a five-step bar, never as a number.

**Alternatives.** Show exact percentages; show a single score.

**Trade-offs.** The parameters are illustrative, so a figure like "37%" would suggest a precision the model does not have, and policymakers tend to anchor on numbers. Bands keep attention on comparisons between setups. The cost is less detail: two setups in the same band look the same, so the explanation text says what drives the result.

### 4. Permission keys as a separate limit

**Decision.** In the international game, steps that work inside the other state also use permission keys (6 in total), which coins cannot buy.

**Alternatives.** Make international checks simply cost more coins.

**Trade-offs.** A regulator can legally enter a company's data centre; a foreign state cannot. If permission were just money, a richer verifier could buy its way in, which misses the point. A second, unbuyable resource makes the player choose checks that work from outside, such as intelligence or the registry's shipment cross-check. It adds one more rule to learn, so the international pre-briefing explains it.

### 5. Vanilla JavaScript and a canvas, not a framework

**Decision.** The interface is plain JavaScript that rebuilds the page as an HTML string in `render()`, and the data centre is drawn by hand on a canvas (`dczoom.js`) as a display list sorted back to front.

**Alternatives.** React, or ready-made images and SVG files.

**Trade-offs.** Plain JavaScript keeps the project close to what CS50 teaches and needs no build step. Redrawing the whole stage on each change is simple and fast enough at this size, though it would not scale to a much bigger app. Drawing the scene in code lets the camera zoom from the whole facility down to one chip with crisp lines, and lets each trick change the same scene (racks driven away, a chip losing its ID). The cost is more code than static images.

### 6. An introduction that shows one idea at a time

**Decision.** The game opens with a front page (title, one question, Start) and then an introduction in three parts, Basics, Context and Game, with one idea per screen and Back/Next fixed to the bottom of the screen. `introShow()` in `game.js` draws the current screen (`st.intro`, 1 to 11) and `introSwap()` slides the old screen out and the new one in. The first part is a single canvas: `dczoom.js` has a "network" camera stop in front of the four data centre stops, so going from the network to the facility is the same picture zooming in rather than two pictures swapped.

**Alternatives.** (a) One long briefing page with everything on it and Play at the bottom, which is what an earlier version had. (b) No introduction: start in the Developer stage and explain as you go.

**Trade-offs.** The long page made a new player scroll past a lot of text before anything happened, and the Play button was easy to miss. Dropping the introduction altogether would lose the policymaker audience, who need to know what a chip and a training run are before the Developer stage makes sense. One idea per screen costs more clicks (eleven screens), so the front page has a Skip link, the three dots at the top jump between parts, and the introduction stays available from the Briefing tab. On a laptop the Context part keeps its three cards on one page and moves a highlight between them, because they are read as one argument; on a phone, where three cards do not fit, it shows one card per screen so the progress line stays in view.

### 7. One page for laptops and phones

**Decision.** The same pages serve phones through a section of `style.css` behind `@media (max-width: 760px)` and two `matchMedia` checks in the JavaScript (`PHONE`, `TOUCH`). On a phone the canvas is too small for text boxes, so `dczoom.js` collects its labels in a list and hands them to `zoomPanel()`, which shows them as normal text under the picture; a bar fixed to the bottom of the screen holds the main button.

**Alternatives.** A separate mobile site, or shrinking the desktop layout.

**Trade-offs.** One code base is easier to keep correct, and nothing changes for laptop users. The cost is that every new screen has to be checked at two sizes, and some introduction screens scroll on a phone because the text is longer than the screen.

## A challenge I overcame

**Keeping the explanations true for every plan.** The Developer's result explains in words why the chance is what it is. Early versions used a few hand-written paragraphs, and some plans got an explanation that did not match them. For example, a plan that used only unregistered chips and a hidden data centre got no explanation at all, and one wording said "the only real risk is an insider" for plans where power meters also added risk. I fixed this in two steps. First, `detect()` now returns, for each check, which tricks it would expose on its own (`exposes()`), and which tricks nothing except insiders can see (`unseen`). The explanation is then built from that data: the most likely check, any second one, and what nothing sees. Second, I generated the result for all 252 plans, grouped the distinct explanations (8 versions of the opening), and reviewed every one before shipping.

A second challenge was the prototype showing the same recorded result whatever chips you placed. I fixed it by pre-computing the result for all 252 plans, so the prototype always matched the real app.

## What I would change or add

- **Calibrate the numbers.** The catch rates are teaching placeholders. With expert input they could be grounded in published estimates, with ranges instead of single values.
- **More than one hidden run.** The model assumes one developer and one 10-chip run. Real evasion could involve many smaller runs over time.
- **Saved results.** Results are lost when the page reloads. Storing them would let a class compare setups.
- **Accessibility.** The canvas picture has text alternatives in its captions, but keyboard-only play of drag and drop could be smoother.
- **Remove old code.** Three checks from an earlier version are still in `sim/checks.py` and two old templates remain, although none are used.

## AI disclosure

**Tools used.** Claude (Anthropic), used in chat and as a coding agent, plus Claude-generated design prototypes.

**How I used it.**
- I set the research question, audience and scope (which verification methods can catch evasion today), chose the sources, and decided the game's structure, the six tricks and six checks, and the lessons it should teach.
- Claude wrote much of the code to that design. I iterated through many rounds of playable prototypes, giving feedback on layout, wording and behaviour, and decided what to keep.
- I wrote or rewrote most of the player-facing text myself, for example the explanations of each technique and check, the result explanations and the briefing cards. I edited them on a whiteboard of every variant, and later line by line in a shared document of all the wording, before they went into the code. Claude applied the wording, flagged factual and grammatical corrections for me to accept or reject, and drafted a few short passages that I then edited or approved (the network caption, the scenario cards and some button and label text).
- I designed the opening (front page, then Basics, Context and Game) by reviewing a clickable prototype and directing changes to its order, wording, colours and transitions over many rounds; Claude built each round.

**Examples.**
1. The zoomable data-centre picture (`static/dczoom.js`) was substantially generated by Claude from my descriptions and sketches of four zoom layers, and refined over many rounds of my feedback.
2. The closed-form detection model and the adaptive Developer (`sim/estimate.py`) were written with Claude, based on my choice of which checks catch which tricks and the bands I wanted to show.
3. The pseudocode documentation in every function was generated by Claude and reviewed by me, so that I can explain each part of the code.
4. The introduction (`introShow()`, `introSwap()` and `sceneModel()` in `static/game.js`, the network stop in `static/dczoom.js` and the wave in `static/isowave.js`) was written by Claude to the flow and look I chose from the prototype.

**Substantially AI-generated parts.** Most of `static/dczoom.js`, `static/game.js`, `static/isowave.js`, `sim/estimate.py`, `sim/audit.py` and the styling in `static/style.css`. Each code file carries a comment citing this.
