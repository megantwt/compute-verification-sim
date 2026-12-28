"""Player-facing text and game structure: checks, tricks and scenarios.

Wording here is meant to be edited without touching the engine.
Readiness tiers follow Ansari (2026)'s feasibility scale where the paper
rates a comparable mechanism, and Baker et al. (2025) otherwise.
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

READINESS = {
    "today": {"label": "Available today", "long": "Deployable today"},
    "near": {"label": "Nearer-term", "long": "Nearer-term: needs more development", "fails": "1 time in 6", "succeeds": "5 times in 6", "pct": 83},
    "rd": {"label": "R&D required", "long": "R&D required: needs more research and development", "fails": "1 time in 3", "succeeds": "2 times in 3", "pct": 67},
}

# Checks are grouped by the question they answer. Some slots have a version usable today and a future version that needs R&D.
LAYERS = ["Chips", "Activity", "Training", "Cloud", "People"]
SLOT_Q = {
    "Chips": "Where are the chips?",
    "Activity": "What are the chips doing?",
    "Training": "Was the training run what was declared?",
    "Cloud": "Who is renting compute?",
    "People": "Who knows?",
}

CHECKS = [
    {
        "id": "reg", "short": "Registry", "name": "Inspections and chip registry", "icon": "ti-list-details",
        "layer": "Chips", "ready": "today", "dev": 0, "coins": 1, "keys": 1, "size": False,
        "reveals": "A lot",
        "ready_note": "Ansari (2026) rates declarations and physical inspections as currently deployable. A formal chip registry is rated near-term.",
        "source": "Baseline for every layer in Baker et al. (2025); Ansari (2026), V6 and M7",
        "one": "The developer declares information about every high-end AI chip (including its location and the run it is working on), and inspectors visit to check, like vehicle registration with spot checks.",
        "limits": "",
        "steps": ["Not funded", "Chips are declared", "Surprise spot checks", "Full stocktakes"],
        "step_help": [
            "",
            "The developer lists every chip and where it is. If a chip is labelled as \"idle\", inspectors mostly take the developer's word for it, and they never count chips in person.",
            "Inspectors visit a facility in person. \"Idle\" chips are checked, and missing chips are found about half the time.",
            "Every chip is physically accounted for. Chips that are wrongly labelled as \"idle\" rarely go unnoticed.",
        ],
        # Between countries the same check works differently: the state keeps its own registry, so step 1 cross-checks it
        # against chipmakers' shipment records (no visit), and steps 2-3 are treaty inspections.
        "intl": {
            "name": "Registry and shipment records", "short": "Registry",
            "one": "The state declares its imported chips, allowing regulators to cross-check that list against chipmakers' export records without visiting the data centre.",
            "limits": "A count mismatch shows that chips are missing but does not show where the missing chips are. If a state makes its own chips or smuggles them in, the chip shipment records undercount.",
            "steps": ["Not funded", "Shipment cross-check", "Treaty spot inspections", "Treaty stocktakes"],
            "step_help": [
                "",
                "Compare the imported chips the state declares with chipmakers' export records. However, this does not show where the additional chips are or where they come from.",
                "Treaty inspectors visit a sample of declared chips. Chips that have been labelled as \"idle\" are checked. The state might still be able to hide chips in advance since it is informed about spot inspections.",
                "Inspectors count every declared chip. The visit is thorough, so moved and silent chips are usually identified.",
            ],
            "step_keys": [0, 2, 2],
            "reveals": "Little at step 1, a lot at steps 2-3",
        },
        "card": {
            "proves": "Every registered chip is where it should be, and none has gone quiet or gone missing without explanation.",
            "trusts": "That the registry is complete: chips cannot be smuggled in unregistered, and chip IDs cannot be cloned.",
            "exposes": "A lot. Inspectors walk the developer's sites and see its chip inventory.",
            "available": "Today, as declarations plus inspections. A formal registry is near-term.",
            "beaten_by": "Chips that were never registered, and compute rented from someone else.",
        },
    },
    {
        "id": "logs", "short": "Attestation", "name": "Attested chip logs", "icon": "ti-shield-lock",
        "layer": "Activity", "ready": "rd", "dev": 3, "coins": 2, "keys": 1, "size": False,
        "reveals": "Only the claim",
        "ready_note": "Ansari (2026) rates attestation of training runs in trusted execution environments (V1) and FlexHEG guarantee processors (V3) as requiring R&D. Baker et al. (2025) note on-chip mechanisms pose unsolved technical problems.",
        "source": "On-chip layer, Baker et al. (2025); Ansari (2026), V1 and V3",
        "one": "The chip keeps sealed logs of its work and can prove claims in a trusted execution environment, or a FlexHEG guarantee processor. This allows information like total training compute to be reported without revealing the model, its weights or its data.",
        "limits": "Not all chips can do this: only chips with the required hardware can seal their logs. Furthermore, the seals can still be tampered with. An attacker could work out a chip's secret key from physical clues such as its power use (a side-channel attack), or a state could help the developer tamper with its chips. Seals also only help with logs that are submitted to the regulator (in other words, a regulator cannot detect a run that was never disclosed).",
        "steps": ["Not funded", "On 1 in 3 chips", "On 2 in 3 chips", "On every chip"],
        "dev_help": "Pay to build governance-grade attestation into chips. This needs R&D: development fails 1 time in 3, and you only find out when the audit runs.",
        "step_help": [
            "",
            "A third of chips keep sealed, attestable logs. Change or delete one of their logs and the seal breaks.",
            "Two thirds of chips keep sealed logs.",
            "Every chip keeps sealed logs, so altered or missing logs on any chip break a seal.",
        ],
        "card": {
            "proves": "Claims about the work, such as total training compute or that a banned dataset was not used, without showing the model.",
            "trusts": "The chip's secure hardware, the secrecy of its key, and the chipmaker.",
            "exposes": "Very little: only the claim being proved.",
            "available": "Not yet for governance. Confidential computing exists in chips like the NVIDIA H100, but attesting training runs needs R&D.",
            "beaten_by": "Chips without the hardware, side-channel attacks, a state tampering with its own chips, and chips that never report.",
        },
    },
    {
        "id": "snap", "short": "Proof of training", "name": "Proof of training", "icon": "ti-fingerprint",
        "layer": "Training", "ready": "rd", "dev": 4, "coins": 2, "keys": 1, "size": False,
        "reveals": "Only the claim",
        "ready_note": "Ansari (2026) rates proof of training and proof of learning as requiring R&D (V2), building on Shavit (2023).",
        "source": "Shavit (2023); Ansari (2026), V2",
        "one": "During training, chips will log which model they are training and the data they used. This is akin to taking snapshots as the model is being trained. A regulator can rerun small, random parts of the training run to confirm that the declared run matches the snapshots. This also allows the regulator to match up separate runs that actually trained the same model, since the snapshots will show a run that continues from the exact state that a separate run left off.",
        "limits": "The protocols are still nascent, and replaying pieces needs a computer cluster both sides trust.",
        "steps": ["Not funded", "On 1 in 3 chips", "On 2 in 3 chips", "On every chip"],
        "dev_help": "Pay to develop proof of training. This needs R&D: development fails 1 time in 3, and you only find out when the audit runs.",
        "step_help": [
            "",
            "A third of chips record snapshots of the model as it trains. If a \"separate\" run picks up where another left off, the snapshots show it.",
            "Two thirds of chips record snapshots.",
            "Every chip logs snapshots, so a split training run is almost always exposed.",
        ],
        "card": {
            "proves": "A model was trained the way it was declared, including that two \"separate\" runs are really one.",
            "trusts": "Hardware that logs fingerprints during training, and a jointly trusted cluster for the replays.",
            "exposes": "Very little, if the replays run on a jointly trusted cluster rather than the regulator's own machines.",
            "available": "Research stage.",
            "beaten_by": "Hardware tampering, chips without the feature, and distilling into a genuinely fresh model.",
        },
    },
    {
        "id": "pow", "short": "Power", "name": "Power metering", "icon": "ti-bolt",
        "layer": "Activity", "ready": "today", "dev": 0, "coins": 1, "keys": 1, "size": True,
        "reveals": "Little",
        "ready_note": "Ansari (2026): currently deployable for coarse detection; near-term for identifying AI training specifically.",
        "source": "Off-chip layer, Baker et al. (2025); Ansari (2026), M4",
        "one": "Compares how much electricity a registered site uses with the work it declared. In the game, each chip stands for thousands of real ones, so a few extra chips means many megawatts.",
        "limits": "Small amounts of extra power might go unnoticed since they can be reasonably attributed to the fluctuations in power draw.",
        "steps": ["Not funded", "Basic meters", "Calibrated meters", "Precision meters"],
        "step_help": [
            "",
            "Basic meters allow regulators to notice when extra chips draw more power. Since the meters are not as finely calibrated, extra workloads are only discovered if significant. In this simulation, they only pick up on it reliably if 3 undeclared chips are drawing power.",
            "Calibrated meters pick up smaller changes in power drawn. Since precision is higher, 2 undeclared chips can trigger the regulators to pay more attention.",
            "Precision meters allow even 1 undeclared chip to alert regulators.",
        ],
        "card": {
            "proves": "A registered site is not using much more electricity than its declared work needs.",
            "trusts": "The meter, the conversion from energy to compute, and that there are no hidden power feeds.",
            "exposes": "Little. Total energy use only.",
            "available": "Today for coarse detection. Telling AI training apart from other work is near-term.",
            "beaten_by": "Small amounts of hidden work within normal fluctuations, rented cloud compute, and facilities nobody knows about.",
        },
    },
    {
        "id": "ins", "short": "Insiders", "name": "Insider reporting", "icon": "ti-messages",
        "layer": "People", "ready": "today", "dev": 0, "coins": 1, "keys": 2, "size": True,
        "reveals": "A lot",
        "ready_note": "Baker et al. (2025): whistleblower programmes are relatively simple, precedented and implementation-ready; interviews are relatively simple and precedented.",
        "source": "Personnel layer, Baker et al. (2025)",
        "one": "A whistleblower programme and staff interviews will allow inspectors to check for inconsistencies.",
        "limits": "Small, loyal, well-coached teams rarely give themselves away.",
        "steps": ["Not funded", "Hotline and yearly interviews", "Legal protection and quarterly interviews", "Rewards and frequent interviews"],
        "step_help": [
            "",
            "Staff can report anonymously, and inspectors interview them once a year. The more people in on the secret, the more likely someone talks.",
            "Staff are legally protected should they choose to report, and interviews are conducted every quarter.",
            "Staff who report circumvention that can be verified are rewarded, and frequent interviews make it hard for a big team to conceal the story.",
        ],
        "card": {
            "proves": "Nothing directly, but it can surface any kind of violation.",
            "trusts": "That staff are willing to report and are protected, and that interviewers can tell when people lie.",
            "exposes": "A lot. Inspectors inside the organisation, talking to its staff.",
            "available": "Today. Simple and precedented.",
            "beaten_by": "Small, loyal, well-coached teams, and pressure on staff to stay quiet.",
        },
    },
    {
        "id": "intel", "short": "Spies", "name": "National intelligence", "icon": "ti-satellite",
        "layer": "People", "ready": "today", "dev": 0, "coins": 2, "keys": 0, "size": True, "intl_only": True,
        "reveals": "Nothing shared",
        "ready_note": "Baker et al. (2025): precedented and may be feasible unilaterally, but harder for third parties to verify.",
        "source": "Intelligence layer, Baker et al. (2025)",
        "one": "Satellites, cyber and human sources watching from outside.",
        "limits": "Findings cannot be shown without exposing sources, so they count as suspicion, not proof.",
        "steps": ["Not funded", "Satellite watch", "Plus cyber monitoring", "Plus human sources"],
        "step_help": [
            "",
            "Satellites watch for new buildings, power lines and cooling. Big secret facilities are easier to spot than small ones.",
            "State B's intelligence agencies also monitor the digital activity of the developer and its suppliers, such as chip sellers, builders and power companies. This can reveal signs that satellites cannot see, such as large chip orders, payments through shell companies, or messages about an undeclared run.",
            "Adds human sources inside the developer. The strongest coverage, but the hardest evidence to share.",
        ],
        "card": {
            "proves": "Grounds for suspicion, especially about large hidden facilities.",
            "trusts": "Your own agencies. Nobody else can check their work.",
            "exposes": "Nothing to the Developer. But its evidence cannot be shared without giving away sources.",
            "available": "Today, run unilaterally.",
            "beaten_by": "Small facilities and good concealment. Even when it succeeds, it cannot prove anything publicly.",
        },
    },
]

TRICKS = [
    {"id": "split", "short": "Split the run", "name": "Split the run", "icon": "ti-scissors", "subgoal": "1A", "people": 1,
     "one": "Develop the model with the same training run, but declare these chips as separate, smaller runs. No current verification method can tell that two declared runs are actually part of a larger combined run.",
     "green": "Every log for these chips is genuine. The chips really did run, and their logs say so honestly. The trick is in how the work is described: one big training run is declared as two smaller runs.",
     "red": "Nothing deployable today can tell that two declared runs are really one. In the future, proof of training could: chips would fingerprint the model as it trains, showing the second run picks up exactly where the first one stopped. Each chip here also adds one more person who knows.",
     "crowd": 3,
     "why": "The logs are genuine, so only proof of training links the runs."},
    {"id": "edit", "short": "Tamper or withhold logs", "name": "Tamper with or withhold logs", "icon": "ti-pencil", "subgoal": "2A", "people": 2,
     "one": "Run the AI chips at a registered site but edit the logs (or do not submit the logs) such that the additional training runs are not recorded.",
     "green": "The chips sit at a registered site and look normal. Their logs of the extra training are either doctored (with every fingerprint recalculated so the chain still lines up) or not handed over at all, with a claim that the chips were switched off.",
     "red": "These chips still run at a registered site, so they add electricity that power meters notice. Doctored logs break the seal on attested chip logs, and missing logs stand out to registry inspectors. Each chip also needs 2 people who know.",
     "crowd": 3,
     "why": "The chips still draw power at a registered site; attestation catches doctored logs and the registry catches silence."},
    {"id": "withhold", "short": "Withhold logs", "variant_of": "edit", "name": "Withhold logs", "icon": "ti-power", "subgoal": "2A", "people": 2,
     "one": "Hand over no logs for these chips and claim they were switched off.",
     "green": "", "red": "", "crowd": 3,
     "why": "The registry knows these chips exist, so their silence stands out."},
    {"id": "unreg", "short": "Unregistered chips", "name": "Unregistered chips", "icon": "ti-cpu", "subgoal": "2B.1", "people": 4,
     "one": "Use chips that are not on the registry at a registered site, so the regulator does not know these chips exist.",
     "green": "These chips are not on the registry, so the Regulator does not know they exist. They produce no logs, so log-based checks have nothing to look at.",
     "red": "They still run at a registered site, so they add electricity that power meters notice. Each chip needs 4 people who know.",
     "crowd": 3,
     "why": "No logs and not on the registry. Only power meters, people or intelligence reveal them."},
    {"id": "relocate", "short": "Move to a secret site", "name": "Move chips to a secret site", "icon": "ti-truck", "subgoal": "2B.2", "people": 6,
     "one": "Move registered chips to a hidden facility and report them as idle. Their logs say they sat idle, and the hidden site has no power meters.",
     "green": "These are registered chips, moved to a facility the Regulator does not know about. Their logs claim they sat idle at the registered site, and the hidden facility has no meters.",
     "red": "Surprise inspections may find the chips missing, attested chip logs can expose the fake idle logs, and each chip needs 6 people who know.",
     "crowd": 2,
     "why": "The chips are registered, so inspections and attested logs can expose the move."},
    {"id": "hidden", "short": "Hidden data centre", "name": "Hidden data centre", "icon": "ti-building-warehouse", "subgoal": "2B.2", "people": 8,
     "one": "Run unregistered chips in a facility the regulator does not know exists. With no known site and no known chips, there is nothing for any technical check to look at.",
     "green": "Unregistered chips in a facility nobody knows about. There are no logs and no meters, so on-site checks have nothing to look at.",
     "red": "Only people and intelligence can find it. Every chip here needs 8 people who know, so insiders are increasingly likely to give it away as it grows, and a bigger facility is easier for spies to spot from outside.",
     "crowd": 2,
     "why": "Nothing on site to inspect. Only people and intelligence can find it."},
    {"id": "cloud", "short": "Rent cloud compute", "name": "Rent cloud compute through shell companies", "icon": "ti-cloud", "subgoal": "2B.1", "people": 3,
     "one": "Rent chips from a cloud provider under shell companies, so the training is not run on the developer's registered sites or chips.",
     "green": "The extra training runs on a cloud provider's chips, booked by companies that look unrelated to you. Nothing at your own sites changes, so on-site checks see nothing.",
     "red": "Attested chip logs on the provider's chips can tie the training run to its real owner. Otherwise only people in on the secret, or spies, can give it away. Each chip needs 3 people who know.",
     "crowd": 3,
     "why": "Nothing happens at your own sites. Only attestation, people or intelligence can find it."},
]

SCENARIOS = {
    "dom": {
        "name": "Domestic", "prover": "the developer", "Prover": "The developer",
        "verifier": "the regulator", "Verifier": "The regulator",
        "prover_tag": "AI developer", "verifier_tag": "Regulator",
        "rule": "Companies may train an AI model on up to 5 chips without reporting it. Anything of larger scale must be reported to the regulator.",
    },
    "int": {
        "name": "International", "prover": "the developer in State A", "Prover": "The developer in State A",
        "verifier": "State B", "Verifier": "State B",
        "prover_tag": "State A", "verifier_tag": "State B",
        "rule": "State A and State B agreed that neither will let its developers train an AI model on more than 5 chips without declaring it. State B checks State A.",
    },
}

ON_SITE = ("edit", "withhold", "unreg")      # hidden chips running at the declared, metered site
SECRET_SITE = ("relocate", "hidden")                     # hidden chips at the unregistered facility
CHECKS.sort(key=lambda c: (LAYERS.index(c["layer"]), c["ready"] != "today"))   # today's version first in each slot
CHECK_IDS = [c["id"] for c in CHECKS]
# Tricks the player sees. "withhold" is a variant of "edit": the Developer uses whichever the checks are worse at.
TRICK_IDS = [t["id"] for t in TRICKS if not t.get("variant_of")]

# Shown on the Developer page only once doing more of a technique really does make it easier to catch.
RISK = {
    "edit": "Hidden work at a registered site still draws electricity. If you rely too much on this, the inflated power meter readings will be suspicious.",
    "unreg": "Unregistered chips still draw electricity at a registered site. Hence, running too many can cause suspicion since the power readings become inflated.",
    "relocate": "Moving more chips involves more people, and every extra person increases the risk that the developer is exposed.",
    "hidden": "A bigger hidden site needs more people to build and run it, and every extra person increases the risk that the developer is exposed.",
}
ALL_TRICK_IDS = [t["id"] for t in TRICKS]
CHECK = {c["id"]: c for c in CHECKS}
TRICK = {t["id"]: t for t in TRICKS}
