"""Every tunable number in the simulation, in one place.

These values are teaching placeholders chosen so the game shows the
qualitative lessons of the verification literature. They are not
empirical estimates. The Limits page renders this file so players can
see exactly what the model assumes.
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

# The story: the Prover trained on 10 chips, the rule allows 5.
LEGAL_CHIPS = 5
HIDDEN_CHIPS = 5

# Monte Carlo
RUNS_PER_AUDIT = 300

# Weeks of logs per chip in a simulated world
WEEKS = 8
# Weeks during which the hidden training ran (logs for these weeks are tampered)
TRAINING_WEEKS = range(2, 8)

SCENARIOS = {
    "dom": {
        "coins": 12,
        "keys": None,          # a regulator can legally enter
        "tamper": 0.0,         # chance a forged chip seal passes
        "leak_per_person": 0.008,     # whistleblower chance per person, per step
        "slip_per_person": 0.01,      # interview slip chance per person at step 1
        "spies": False,
    },
    "int": {
        "coins": 12,
        "keys": 6,             # what the treaty lets the Verifier do inside the Prover
        "tamper": 0.5,
        "leak_per_person": 0.003,
        "slip_per_person": 0.005,
        "spies": True,
    },
}

# Detection parameters by step (index 0 = not funded)
REGISTRY_CONFIRM = [0, 0.60, 0.85, 0.98]   # chance inspectors confirm a "switched off" claim is false
REGISTRY_FIND_MOVED = [0, 0.0, 0.50, 0.90] # chance spot checks / stocktakes notice registered chips are missing
FEATURE_COVERAGE = [0, 0.33, 0.66, 1.0]    # share of chips with signed logs / snapshots / location tracking
TAP_COVERAGE = [0, 0.40, 0.70, 0.90]       # share of cables tapped
TAP_UNREG_FACTOR = 0.5                     # unregistered chips are often on separate cabling
POWER_NOISE = [0, 0.10, 0.06, 0.04]        # meter noise (share of site load)
POWER_PER_CHIP = 0.10                      # each hidden chip adds this share of site load
POWER_ALARM_SIGMAS = 2.0                   # alarm when excess > this many noise units
INTERVIEW_MULT = [0, 1.0, 1.8, 2.5]          # insider reporting: interview part, by step
SPY_HIDDEN_CAP = [0, 0.45, 0.65, 0.80]     # chance of spotting a 5-chip hidden facility
SPY_HIDDEN_EXP = 1.5                       # bigger facilities are disproportionately visible
SPY_UNREG_CAP = [0, 0.15, 0.25, 0.35]      # chance of spotting 5 unregistered chips
SPY_CLOUD_CAP = [0, 0.10, 0.20, 0.30]      # chance of spotting 5 chips rented through front companies
KYC_PER_CHIP = [0, 0.15, 0.30, 0.45]       # chance customer checks flag each rented chip (bigger rentals draw attention)
CLOUD_ATTEST_FACTOR = 0.5                  # attestation ties a rented chip's workload to its real owner this often

# Development failure chance by readiness tier (Ansari 2026's scale)
DEV_FAIL = {"near": 1 / 6, "rd": 1 / 3}

# Checks in place before the Verifier invests (the Prover's turn)
# Every method rated deployable today, at its first step.
BASELINE = {"dom": {"reg": 1, "pow": 1, "ins": 1}, "int": {"reg": 1, "pow": 1, "ins": 1, "intel": 1}}


# ---- Catch strength (replaces per-chip compounding) ----
# A chip on the Developer page is a share of the hidden training: 5 chips = all of it.
# Each check has a plain catch strength against each hiding technique at steps 1-3.
# Size only matters for power meters, insiders and intelligence (more hidden work is easier to notice).
CATCH = {
    "reg":  {"withhold": [.35, .75, .95], "relocate": [0, .50, .90]},           # silent chips / missing chips stand out (declarations alone never count chips)
    "logs": {"edit": [.33, .66, 1.0], "relocate": [.33, .66, 1.0],      # on every chip, any edit breaks a seal            # doctored or fake-idle logs break the seal
             "cloud": [.15, .30, .45]},                                       # attestation on a provider's chips names the owner
    "snap": {"split": [.33, .66, .95]},                                       # fingerprints link the "separate" runs
    "pow":  {"site": [.75, .90, .97]},                                        # extra power at the registered site
    "intel": {"hidden": [.30, .50, .70], "relocate": [.30, .50, .70], "unreg": [.15, .25, .35], "cloud": [.10, .20, .30]},
}
POWER_FULL_AT = [0, 3, 2, 1]        # power meters reach full strength once this many chips' worth of extra work is on site
SEALED = ("logs", "snap")           # (kept for reference; see TAMPERED)

# Between countries (scenario "int"), some checks change:
#  - the registry is the state's own list: step 1 cross-checks it against chipmakers' shipment records, which shows a
#    count mismatch for unregistered chips (bigger stockpiles show more); steps 2-3 are treaty inspections, weaker
#    than at home because the state prepares for visits.
#  - power meters belong to the state, so readings can be faked (scaled by the scenario's "tamper").
CATCH_INT = {
    "reg": {"withhold": [0, .55, .85], "relocate": [0, .35, .75], "unreg": [.6, .6, .6], "hidden": [.6, .6, .6]},
}
SHIPMENT_SIZED = ("unreg", "hidden")   # a count mismatch grows with the number of hidden chips
TAMPERED = ("logs", "snap", "pow")     # a state can attack its own seals and meters
