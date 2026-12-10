# Compute Verification Simulator

**Megan** · Harvard Law School, LL.M. 2027 · CS50, Fall 2026

#### Video Demo: https://youtu.be/EKNerd2zmKY

#### Description:

Compute Verification Simulator is an interactive game about how regulators could check the computing power ("compute") used to train frontier AI models. It is written for policymakers with no technical background, and shows which verification methods available today can catch an AI developer that is trying to evade a compute rule, where the gaps are, and which new methods would close them.

The story: a developer trained a model on 10 chips, but the rule only allows 5 without reporting it. You play both sides. First you are the **Developer** and hide the 5 extra chips. Then you are the **Regulator**, first locally and then between countries, and spend a limited budget on checks while the Developer adapts to whatever you build. A **Debrief** compares the two.

The full technical design is in [DESIGN.md](DESIGN.md).

## Requirements

- Python 3.10 or later (developed and tested on Python 3.13)
- Flask 3.0 or later (tested on Flask 3.1)
- pytest 8 or later, only to run the tests
- A modern web browser (Chrome, Safari, Firefox or Edge)

No database server, API keys or internet connection are needed: every simulated audit runs in memory. (The page loads its fonts from Google Fonts when online, and falls back to system fonts otherwise.)

## Setup

From the project folder:

```
pip install -r requirements.txt
```

## Configuration

None is required. One optional setting:

- `CVS_TUNER=1` shows a design panel (sliders for colours, fonts and spacing) used while designing the site. Players never need it.

## Running

```
flask run
```

Expected output:

```
 * Debug mode: off
 * Running on http://127.0.0.1:5000
```

Open http://127.0.0.1:5000 in your browser.

If you see "Address already in use" (on a Mac, AirPlay often uses port 5000), run `flask run --port 5001` and open http://127.0.0.1:5001 instead.

To run the tests:

```
python -m pytest -q
```

Expected output: `19 passed`.

## Walkthrough

### 1. Briefing
- **What is a data centre**: a zoomable picture. Press **Next →** to go from the whole facility, to a rack, to a server, to a single AI chip and the training run and log it keeps.
- **The Game**: three cards explaining that AI is trained on chips, the 5-chip rule, and why regulators need verification methods.
- **The Actors** and **The Stages**: who the Developer and Regulator are, and the four stages. Press **Play**.

Throughout the game, words with a dotted underline (such as *registry* or *attested chip logs*) show a definition when you hover over them.

### 2. Developer
- **Where you could hide**: the same data centre shows each of the six tricks. Click a number, then switch between **Without** and **With** to see what the trick changes.
- **Place your chips**: drag your 5 chips onto the tricks, or press **+** and **−**. A red warning appears if relying too heavily on one trick makes it easier to catch.
- Press **Face the inspection**. The result shows your chance of being caught on a gauge, the ways the evasion could be caught (most likely first) and what each exposes, and an explanation of why the chance is what it is.
- **See how this was worked out** opens one example audit in full: each chip, what each check found and a chip's sealed log.

### 3. Regulator – local
- A short pre-briefing explains your **budget** (12 coins) and **R&D risk**: checks that are not ready today need development coins first, and may fail (1 time in 6 for nearer-term, 1 time in 3 for longer-term).
- **Build my checks**: the data centre shows what each check looks at. Spend coins on checks by pressing **+** or dragging coins. Each check has 3 steps; hover over a step to see what it does.
- Press **Run the audit**. The Developer tries all 252 ways of hiding its chips and picks the one you are least likely to catch. The result shows the plan it chose, your chance of catching it, and why. Move coins and run again as often as you like.

### 4. Regulator – international
- You are now State B checking State A under a treaty. Inspections inside State A need **permission keys** (6 in total, which coins cannot buy), a state can tamper with its own chips, and **national intelligence** becomes available but gives suspicion rather than evidence that can be shown.

### 5. Debrief
- Your best local and international results side by side.
- A table of how likely each check, working alone, is to catch each trick. Switch between **Local** and **International** with the toggle above it.
- A short list of takeaways, and the plans the Developer used against you in each round.

## About

The **About** page (top right) explains the purpose of the game, the research it draws on (mainly Baker et al., *Verifying International Agreements on AI*, RAND 2025; Ansari, *Hardware-Level Governance of AI Compute*, 2026; and Shavit, *What does it take to catch a Chinchilla?*, 2023, plus the work on compute thresholds listed there) and its built-in assumptions. All numbers are illustrative teaching values, not empirical estimates.
