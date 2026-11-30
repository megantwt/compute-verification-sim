"""Player-facing text and game structure: checks, tricks and scenarios.

Wording here is meant to be edited without touching the engine.
Readiness tiers follow Ansari (2026)'s feasibility scale where the paper
rates a comparable mechanism, and Baker et al. (2025) otherwise.
"""

READINESS = {
    "today": {"label": "Today", "long": "Deployable today"},
    "near": {"label": "Near-term", "long": "Near-term: needs development"},
    "rd": {"label": "Needs R&D", "long": "Requires research and development"},
}

LAYERS = ["Baseline", "On-chip", "Off-chip", "Personnel", "Intelligence"]

CHECKS = [
    {
        "id": "reg", "short": "Registry", "name": "Chip registry", "icon": "ti-list-details",
        "layer": "Baseline", "ready": "today", "dev": 0, "coins": 1, "keys": 1, "size": False,
        "ready_note": "Declarations and on-site inspections are deployable today. A formal international chip registry is rated near-term by Ansari (2026).",
        "source": "Baseline for every layer in Baker et al. (2025)",
        "one": "A government record of every high-end AI chip and where it sits, like vehicle registration.",
        "limits": "It cannot see chips that were never registered.",
        "steps": ["Not funded", "Chips are declared", "Surprise spot checks", "Full stocktakes"],
        "step_help": [
            "",
            "The Prover lists every chip and where it is. If chips go silent, inspectors mostly take the Prover's word that they were switched off, and they never count chips in person.",
            "Inspectors visit a sample of chips in person. A \"switched off\" excuse is usually checked, and missing chips are found about half the time.",
            "Every chip is physically accounted for. Excuses rarely survive, and missing chips are almost always noticed.",
        ],
        "card": {
            "proves": "Every registered chip is where it should be, and none has gone quiet or gone missing without explanation.",
            "trusts": "That the registry is complete: chips cannot be smuggled in unrecorded, and chip IDs cannot be cloned.",
            "exposes": "Low. Where chips are and who owns them, which is less sensitive than what they are used for.",
            "available": "Today, as declarations plus inspections. A formal international registry is near-term.",
            "beaten_by": "Chips that were never registered: smuggled chips, unregistered chips and secret facilities filled with them.",
        },
    },
    {
        "id": "logs", "short": "Chip logs", "name": "Signed chip logs", "icon": "ti-notebook",
        "layer": "On-chip", "ready": "rd", "dev": 3, "coins": 2, "keys": 1, "size": False,
        "ready_note": "Ansari (2026) rates on-chip compute metering as requiring R&D. Baker et al. (2025) note on-chip mechanisms have unsolved technical problems.",
        "source": "On-chip layer, Baker et al. (2025)",
        "one": "Each chip records its own work and seals the record with a key only the chip holds. Edits or gaps break the seal.",
        "limits": "Only chips with the feature are covered. A state able to tamper with its own hardware might forge the seal.",
        "steps": ["Not funded", "On 1 in 3 chips", "On 2 in 3 chips", "On every chip"],
        "dev_help": "Pay to build signed logging into chips. This technology is not ready yet: development fails 1 time in 3, and you only find out when the audit runs.",
        "step_help": [
            "",
            "A third of chips keep sealed records of their work. If the Prover changes or deletes one of their records, the seal breaks.",
            "Two thirds of chips keep sealed records.",
            "Every chip keeps sealed records, so any changed or deleted record on any chip breaks a seal.",
        ],
        "card": {
            "proves": "The work logged on a chip was not edited or deleted afterwards.",
            "trusts": "The chip's secure hardware, the secrecy of its key, and the chipmaker.",
            "exposes": "Medium. Workload records such as timing and compute used, but not the model itself.",
            "available": "Not yet. Building blocks such as confidential computing exist, but verification logging is not deployed.",
            "beaten_by": "Chips without the feature, hardware tampering by a capable state, and chips that never report.",
        },
    },
    {
        "id": "snap", "short": "Snap-shots", "name": "Weight snapshots", "icon": "ti-camera",
        "layer": "On-chip", "ready": "rd", "dev": 4, "coins": 2, "keys": 2, "size": False,
        "ready_note": "Proposed by Shavit (2023). Ansari (2026) rates proof-of-training as requiring R&D.",
        "source": "Shavit (2023), within Baker et al.'s on-chip layer",
        "one": "Chips regularly fingerprint the model being trained, so \"separate\" models can be traced back to one run.",
        "limits": "Checking fingerprints can require seeing the model itself, which owners guard closely.",
        "steps": ["Not funded", "On 1 in 3 chips", "On 2 in 3 chips", "On every chip"],
        "dev_help": "Pay to develop weight snapshots. This is research-stage technology: development fails 1 time in 3, and you only find out when the audit runs.",
        "step_help": [
            "",
            "A third of chips take regular fingerprints of the model they are training. If a \"separate\" model picks up where another left off, its fingerprints show it.",
            "Two thirds of chips take fingerprints.",
            "Every chip takes fingerprints, so a split training run is almost always exposed.",
        ],
        "card": {
            "proves": "Declared models were trained as declared, including that two \"separate\" models are really one run.",
            "trusts": "Hardware that records fingerprints at training time, and spot checks that cannot be fooled.",
            "exposes": "High. Spot checks may need access to model weights or training data.",
            "available": "Research stage.",
            "beaten_by": "Hardware tampering, chips without the feature, and distilling into a genuinely fresh model.",
        },
    },
    {
        "id": "loc", "short": "Location", "name": "Chip location tracking", "icon": "ti-map-pin",
        "layer": "On-chip", "ready": "near", "dev": 2, "coins": 2, "keys": 1, "size": False,
        "ready_note": "Ansari (2026): near-term for software methods based on signal delay; hardware-integrated versions require R&D.",
        "source": "Ansari (2026), mechanism M6",
        "one": "Chips answer coded challenges from trusted servers. Signals can't travel faster than light, so a slow answer shows a chip is not where it is registered.",
        "limits": "Only works on registered chips fitted with the feature. Chips that were never registered are invisible to it.",
        "steps": ["Not funded", "On 1 in 3 chips", "On 2 in 3 chips", "On every chip"],
        "dev_help": "Pay to roll out location checks. This is near-term technology: development fails 1 time in 6, and you only find out when the audit runs.",
        "step_help": [
            "",
            "A third of registered chips answer location challenges. A moved chip among them answers too slowly and is caught.",
            "Two thirds of registered chips answer location challenges.",
            "Every registered chip answers location challenges, so moving registered chips is almost always caught.",
        ],
        "card": {
            "proves": "A registered chip is physically near where it is supposed to be.",
            "trusts": "The chip's ability to answer challenges honestly, and the trusted servers it answers.",
            "exposes": "Low. Rough location only, not what the chip is doing.",
            "available": "Near-term for software-based methods.",
            "beaten_by": "Chips that were never registered, and chips without the feature.",
        },
    },
    {
        "id": "taps", "short": "Taps", "name": "Network taps", "icon": "ti-plug-connected",
        "layer": "Off-chip", "ready": "near", "dev": 2, "coins": 2, "keys": 2, "size": False,
        "ready_note": "Baker et al. (2025): can be retrofitted, but the strongest versions need redesigned hardware. Not rated separately by Ansari (2026).",
        "source": "Off-chip layer, Baker et al. (2025)",
        "one": "Sealed devices on the cables between chips measure how much data flows. Heavy traffic means heavy training.",
        "limits": "Only sees the cables it is attached to.",
        "steps": ["Not funded", "Covers 40% of cables", "Covers 70% of cables", "Covers 90% of cables"],
        "dev_help": "Pay to build and vet tap devices. This is near-term technology: development fails 1 time in 6, and you only find out when the audit runs.",
        "step_help": [
            "",
            "Taps sit on 40% of the cables at declared sites. A busy chip that claims to be idle is caught if its cable is tapped.",
            "Taps sit on 70% of the cables.",
            "Taps sit on 90% of the cables, so busy chips at declared sites rarely go unseen.",
        ],
        "card": {
            "proves": "Chips are as busy, or as idle, as the declarations say, without relying on the chips themselves.",
            "trusts": "The vetted tap devices, and that the important cables are actually tapped.",
            "exposes": "High. Traffic patterns inside the data centre.",
            "available": "Can be retrofitted, but needs vetted devices. The strongest versions need redesigned hardware.",
            "beaten_by": "Untapped cables, separate networks and facilities nobody knows about.",
        },
    },
    {
        "id": "pow", "short": "Power", "name": "Power metering", "icon": "ti-bolt",
        "layer": "Off-chip", "ready": "today", "dev": 0, "coins": 1, "keys": 1, "size": True,
        "ready_note": "Ansari (2026): currently deployable for coarse detection; near-term for identifying AI training specifically.",
        "source": "Off-chip layer, Baker et al. (2025)",
        "one": "Compares how much electricity a declared site uses with the work it declared.",
        "limits": "A few extra chips disappear in normal ups and downs. It sees the whole site total, and cannot see sites it does not know about.",
        "steps": ["Not funded", "Basic meters", "Calibrated meters", "Precision meters"],
        "step_help": [
            "",
            "Basic meters notice extra chips once about 3 or more run at the site. Fewer hide in normal ups and downs.",
            "Calibrated meters notice extra chips from about 2.",
            "Precision meters can notice even 1 extra chip.",
        ],
        "card": {
            "proves": "A declared site is not using much more electricity than its declared work needs.",
            "trusts": "The meter, the conversion from energy to compute, and that there are no hidden power feeds.",
            "exposes": "Low. Total energy use only.",
            "available": "Today for coarse detection. Telling AI training apart from other work is near-term.",
            "beaten_by": "Small amounts of hidden work within normal fluctuations, and facilities nobody knows about.",
        },
    },
    {
        "id": "wb", "short": "Whistle-blowers", "name": "Whistleblower programme", "icon": "ti-speakerphone",
        "layer": "Personnel", "ready": "today", "dev": 0, "coins": 1, "keys": 0, "size": True,
        "ready_note": "Baker et al. (2025): relatively simple and precedented.",
        "source": "Personnel layer, Baker et al. (2025)",
        "one": "Protected channels and rewards for staff who report violations.",
        "limits": "Every hidden chip needs people to run it. Small, loyal teams rarely leak.",
        "steps": ["Not funded", "A hotline", "Legal protection", "Cash rewards"],
        "step_help": [
            "",
            "Staff can report anonymously. The more people in on the secret, the more likely someone calls.",
            "Reporting no longer costs staff their jobs, so more of them come forward.",
            "Reports that check out are rewarded, the strongest incentive to talk.",
        ],
        "card": {
            "proves": "Nothing directly, but it can surface any kind of violation.",
            "trusts": "That staff are willing to report, are protected when they do, and are believed.",
            "exposes": "Low.",
            "available": "Today. Simple and precedented.",
            "beaten_by": "Small, loyal teams, and secrecy laws or pressure on staff.",
        },
    },
    {
        "id": "iv", "short": "Interviews", "name": "Staff interviews", "icon": "ti-messages",
        "layer": "Personnel", "ready": "today", "dev": 0, "coins": 1, "keys": 2, "size": True,
        "ready_note": "Baker et al. (2025): personnel interviews need no new technology.",
        "source": "Personnel layer, Baker et al. (2025)",
        "one": "Inspectors question personnel and look for inconsistencies.",
        "limits": "Well-coached staff can lie successfully.",
        "steps": ["Not funded", "Once a year", "Every quarter", "Frequent and wide-ranging"],
        "step_help": [
            "",
            "Inspectors interview staff once a year. People in on the secret occasionally slip up.",
            "Interviews every quarter, so inconsistencies have more chances to show.",
            "Frequent, wide-ranging interviews make it hard for a large team to keep its story straight.",
        ],
        "card": {
            "proves": "Inconsistencies in what staff say about the work.",
            "trusts": "That interviewers can tell when people are lying.",
            "exposes": "Medium. Inspectors inside the organisation, talking to staff.",
            "available": "Today.",
            "beaten_by": "Well-coached staff and small teams.",
        },
    },
    {
        "id": "intel", "short": "Spies", "name": "National intelligence", "icon": "ti-satellite",
        "layer": "Intelligence", "ready": "today", "dev": 0, "coins": 2, "keys": 0, "size": True, "intl_only": True,
        "ready_note": "Baker et al. (2025): may be feasible unilaterally, but harder for third parties to verify.",
        "source": "Intelligence layer, Baker et al. (2025)",
        "one": "Satellites, cyber and human sources watching from outside.",
        "limits": "Findings cannot be shown without exposing sources, so they count as suspicion, not proof.",
        "steps": ["Not funded", "Satellite watch", "Plus cyber monitoring", "Plus human sources"],
        "step_help": [
            "",
            "Satellites watch for new buildings, power lines and cooling. Big secret facilities are easier to spot than small ones.",
            "Adds cyber monitoring of the Prover's networks and suppliers.",
            "Adds human sources inside the Prover. The strongest coverage, but the hardest evidence to share.",
        ],
        "card": {
            "proves": "Grounds for suspicion, especially about large hidden facilities.",
            "trusts": "Your own agencies. Nobody else can check their work.",
            "exposes": "Nothing to the Prover. But its evidence cannot be shared without giving away sources.",
            "available": "Today, run unilaterally.",
            "beaten_by": "Small facilities and good concealment. Even when it succeeds, it cannot prove anything publicly.",
        },
    },
]

TRICKS = [
    {"id": "split", "name": "Split the run", "icon": "ti-scissors", "subgoal": "1A", "people": 1,
     "one": "Declare these chips as running a separate, smaller model.",
     "green": "Every record for these chips is genuine. The chips really did run, and their logs say so honestly. The trick is in how the work is described: one big training run is declared as two smaller models. None of today's checks look at whether two models are secretly the same training run, so nothing flags it.",
     "red": "With today's technology there is no way to tell that two declared models came from one run. In the future, weight snapshots could change that: chips would regularly fingerprint the model as it trains, and inspectors could see that the second model picks up exactly where the first one stopped. Each chip here also adds one more person who knows.",
     "why": "The records are genuine, so only weight snapshots link the models."},
    {"id": "edit", "name": "Falsify log entries", "icon": "ti-pencil", "subgoal": "2A", "people": 2,
     "one": "Run them at a declared site and change their records to say they were idle.",
     "green": "The chips sit at a declared site and look normal. Their records are changed to say they were idle, and the Prover recomputes the fingerprint on each record so the chain of records still lines up.",
     "red": "If a chip has signed logging, its changed records no longer match the seal only the chip can make, so the edit is caught. Every extra chip here also adds electricity at the declared site that power meters can notice, and traffic that network taps can see.",
     "why": "Altered records break the chip seal, and the site uses extra electricity."},
    {"id": "delete", "name": "Delete log entries", "icon": "ti-file-x", "subgoal": "2A", "people": 2,
     "one": "Run them at a declared site and delete the records of the extra training.",
     "green": "Records of the extra training are simply removed, and the remaining records are relinked so they still look like an unbroken chain.",
     "red": "Chips with signed logging seal the end of their record, so missing records break the seal. The extra electricity and network traffic at the declared site are still there, and the more chips you put here, the easier they are to notice.",
     "why": "Gaps break the signed-log chain, and the site uses extra electricity."},
    {"id": "withhold", "name": "Withhold logs", "icon": "ti-power", "subgoal": "2A", "people": 2,
     "one": "Claim these chips were switched off and hand over nothing.",
     "green": "No records are handed over at all for these chips. The Prover claims they were switched off, so there is nothing to tamper with and nothing to check.",
     "red": "The registry knows these chips exist, so their silence stands out, and inspectors can check whether they were really switched off. They also still draw power and send traffic at the declared site.",
     "why": "The registry knows these chips exist, so their silence stands out."},
    {"id": "unreg", "name": "Unregistered chips", "icon": "ti-cpu", "subgoal": "2B.1", "people": 4,
     "one": "Use chips that are not on the registry, at a declared site.",
     "green": "These chips are not on the registry, so the Verifier does not know they exist. They produce no records, so record-based checks have nothing to look at.",
     "red": "They still run at a declared site, so they add electricity that power meters can notice and traffic that network taps can see. The more chips you put here, the more obvious the extra power becomes, and each chip needs 4 people who know.",
     "why": "No records and not on the registry. Only power, taps, people or intelligence reveal them."},
    {"id": "relocate", "name": "Move chips to a secret site", "icon": "ti-truck", "subgoal": "2B.2", "people": 6,
     "one": "Quietly move registered chips to a hidden facility and report them as idle.",
     "green": "These are registered chips, moved to a facility the Verifier does not know about. Their records claim they sat idle at the declared site, and the hidden facility has no meters or taps.",
     "red": "Chip location tracking can reveal that a chip is not where it is registered, because its answers take too long to arrive. Surprise inspections may find the chips missing, signed logs can expose the fake idle records, and a bigger hidden facility is easier for spies to spot.",
     "why": "The chips are registered, so location checks, inspections and signed logs can all expose the move."},
    {"id": "hidden", "name": "Undeclared data centre", "icon": "ti-building-warehouse", "subgoal": "2B.2", "people": 8,
     "one": "Run unregistered chips in a facility nobody knows exists.",
     "green": "Unregistered chips in a facility nobody knows about. There are no records, no meters and no taps, so on-site checks have nothing to look at.",
     "red": "Only people and intelligence can find it. Every chip here needs 8 people who know, so whistleblowers and interviews become more likely to catch it as it grows, and a bigger facility is easier for spies to spot from outside.",
     "why": "Nothing on site to inspect. Only people and intelligence can find it, and bigger facilities are easier to spot."},
]

SCENARIOS = {
    "dom": {
        "name": "Domestic", "prover": "the company", "Prover": "The company",
        "verifier": "the regulator", "Verifier": "The regulator",
        "prover_tag": "Company", "verifier_tag": "Regulator",
        "rule": "Companies may train an AI model on up to 5 chips without reporting it. Anything bigger must be reported to the regulator.",
    },
    "int": {
        "name": "International", "prover": "State A", "Prover": "State A",
        "verifier": "State B", "Verifier": "State B",
        "prover_tag": "State A", "verifier_tag": "State B",
        "rule": "State A and State B agreed that neither will train an AI model on more than 5 chips without declaring it. State B checks State A.",
    },
}

ON_SITE = ("edit", "delete", "withhold", "unreg")      # hidden chips running at the declared, metered site
SECRET_SITE = ("relocate", "hidden")                     # hidden chips at the undeclared facility
CHECK_IDS = [c["id"] for c in CHECKS]
TRICK_IDS = [t["id"] for t in TRICKS]
CHECK = {c["id"]: c for c in CHECKS}
TRICK = {t["id"]: t for t in TRICKS}
