"""The Regulator's checks, each run as code over what it received (used for the Inspect page).

The game uses six: registry, power metering, attested logs, proof of training,
insider reporting and (internationally) intelligence. Location tracking, network
taps and cloud customer checks are kept from an earlier version but are not used.

Checks read only what a regulator could see: the registry, submitted logs
and heads, declared runs, snapshots, meter readings and reports from people. They never read the `truth` table, except
where noted for the Verifier's own field work (power-alarm follow-up
inspections and intelligence), which is modelled as a chance of finding
what is physically there.
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

import hmac

from . import params as P
from .world import entry_hash, head_message, sign


def check_registry(db, rng, level):
    """Registry and inspections: find registered chips that went silent or went missing.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int 1-3).
    Returns:
        tuple[bool, str]: (caught?, what the inspectors found).
    Uses: SQL SELECTs on registry, log_heads and chips; params.REGISTRY_CONFIRM and REGISTRY_FIND_MOVED (lists by step).

    Pseudocode:
        notes = []; hit = False                          # list of sentences, and a flag
        silent = registered chip ids with no end marker (handed in no log)
        if silent:
            if rng.random() < REGISTRY_CONFIRM[level]: hit = True; note "confirmed they were not switched off"
            else: note "accepted that they were switched off"
        moved = count of registered chips not at their registered site (int)
        if moved:
            if rng.random() < REGISTRY_FIND_MOVED[level]: hit = True; note "found N missing"
            else: note "did not count chips in person"
        return hit, " ".join(notes) or "Every registered chip ... is where it should be."
    """
    notes, hit = [], False
    silent = [r[0] for r in db.execute(
        "SELECT chip_id FROM registry WHERE chip_id NOT IN (SELECT chip_id FROM log_heads)")]
    if silent:
        if rng.random() < P.REGISTRY_CONFIRM[level]:
            hit = True
            notes.append(f"{chips_n(len(silent))} sent no logs, and inspectors confirmed that they were not idle.")
        else:
            notes.append(f"{chips_n(len(silent))} sent no logs, but inspectors accepted that they were idle.")
    # Field work: spot checks count chips in person at their registered site.
    moved = db.execute("SELECT COUNT(*) FROM registry r JOIN chips c ON c.id = r.chip_id "
                       "WHERE c.facility_id != r.facility_id").fetchone()[0]
    if moved:
        if rng.random() < P.REGISTRY_FIND_MOVED[level]:
            hit = True
            notes.append(f"Inspectors counted the chips in person and found {moved} missing.")
        else:
            notes.append("Inspectors did not count the chips in person, so nobody noticed that some were missing.")
    return hit, " ".join(notes) or "Every registered chip sent its logs and is where it should be."


def chips_n(n):
    """Write a number of chips in words, e.g. "1 registered chip" or "2 registered chips"."""
    return f"{n} registered chip{'s' if n != 1 else ''}"


def verify_chain(db, chip_id, key):
    """Check one chip's sealed log.

    Args:
        db (sqlite3.Connection), chip_id (int), key (str): the chip's secret key.
    Returns:
        str | None: None if intact (or nothing was handed in), else a description of the problem.
    Uses: world.entry_hash(), world.sign(), world.head_message(), hmac.compare_digest() (safe string comparison).

    Pseudocode:
        head = SELECT the chip's end marker; if none: return None   # the registry check handles silence
        rows = SELECT its log entries ORDER BY seq                   # list of tuples
        prev = "genesis"
        for i, entry in enumerate(rows):
            if entry.seq != i: return "entry i is missing"
            if entry.prev_hash != prev or entry_hash(...) != entry.hash: return "breaks the hash chain"
            if no signature, or signature != sign(key, entry.hash): return "does not match the chip's seal"
            prev = entry.hash
        if the end marker does not point at the last entry: return "does not end where the chip says"
        if the end marker's seal is wrong: return "entries were removed"
        return None
    """
    head = db.execute("SELECT last_seq, last_hash, signature FROM log_heads WHERE chip_id = ?", (chip_id,)).fetchone()
    if head is None:
        return None  # nothing submitted: the registry check deals with silence
    rows = db.execute(
        "SELECT seq, week, run_id, flop, prev_hash, entry_hash, signature FROM logs WHERE chip_id = ? ORDER BY seq",
        (chip_id,),
    ).fetchall()
    prev = "genesis"
    for i, (seq, week, run_id, flop, prev_hash, h, sig) in enumerate(rows):
        if seq != i:
            return "was partly removed, which broke its final seal"
        if prev_hash != prev or entry_hash(chip_id, seq, week, run_id, flop, prev_hash) != h:
            return f"for week {week} was changed, which broke the link between its pages"
        if not sig or not hmac.compare_digest(sig, sign(key, h)):
            return f"for week {week} was changed, which broke its seal"
        prev = h
    last_seq, last_hash, head_sig = head
    if last_seq != len(rows) - 1 or last_hash != prev:
        return "was partly removed, which broke its final seal"
    if not head_sig or not hmac.compare_digest(head_sig, sign(key, head_message(last_seq, last_hash))):
        return "was partly removed, which broke its final seal"
    return None


def check_logs(db, rng, level, scenario="dom"):
    """Attested chip logs: verify every sealed log the regulator received.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int), scenario (str).
    Returns:
        tuple[bool, str]: (caught?, detail).
    Uses: verify_chain().

    Pseudocode:
        bad = []                                         # list of (chip id, problem) tuples
        for each (chip id, key) with signed logging: if verify_chain() returns a problem: bad.append(...)
        if bad: return True, "Chip <id>: <problem>." (+ how many chips fail)
        return False, "Every chip with signed logging has an intact, correctly sealed log."
    """
    bad = []
    for chip_id, key in db.execute("SELECT id, key FROM chips WHERE has_log_feature = 1").fetchall():
        problem = verify_chain(db, chip_id, key)
        if problem:
            bad.append((chip_id, problem))
    if bad:
        chip_id, problem = bad[0]
        return True, f"Chip {chip_id}'s log {problem}." + (f" The seals on {len(bad)} chips were broken in total." if len(bad) > 1 else "")
    return False, "Every chip with attested logs has its seals intact."


def check_snapshots(db, rng, level):
    """Proof of training: see if a declared "separate" model continues another's training.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int).
    Returns:
        tuple[bool, str]: (caught?, detail).
    Uses: SQL SELECTs on snapshots and declared_runs.

    Pseudocode:
        model1 = set of Model-1's fingerprint hashes (set of str)
        linked = Model-2 chips whose parent hash is IN model1
        if linked: return True, "Model-2 continues Model-1's training ... N chips, over the limit"
        return False, "No declared model's snapshots link back to another."
    """
    model1 = {r[0] for r in db.execute("SELECT hash FROM snapshots WHERE run_id = 'Model-1'")}
    linked = db.execute("SELECT chip_id FROM snapshots WHERE run_id = 'Model-2'").fetchall()
    linked = [c for (c,) in linked if db.execute(
        "SELECT 1 FROM snapshots WHERE run_id = 'Model-2' AND chip_id = ? AND parent_hash IN (%s)"
        % ",".join("?" * len(model1)), (c, *model1)).fetchone()]
    if linked:
        total = sum(r[0] for r in db.execute("SELECT chips FROM declared_runs"))
        return True, f"Run 2 continues training the model from Run 1. Together they used {total} chips, which is over the threshold."
    return False, "No snapshots show that one declared run continues from another."


def check_location(db, rng, level):
    """Location tracking (not used in the current game; kept from an earlier version).

    Returns:
        tuple[bool, str]: caught if any chip answered location pings too slowly.
    """
    slow = [r[0] for r in db.execute("SELECT chip_id FROM pings WHERE answered_in_time = 0")]
    if slow:
        return True, f"{len(slow)} chip(s) answered location challenges too slowly to be at the declared site."
    return False, "Every chip that answers location challenges replied in time."


def check_taps(db, rng, level):
    """Network taps (not used in the current game; kept from an earlier version).

    Returns:
        tuple[bool, str]: caught if a tapped chip was working while its log claims zero compute.
    """
    flagged = []
    for (chip_id,) in db.execute("SELECT chip_id FROM traffic WHERE active = 1").fetchall():
        claimed = db.execute(
            "SELECT COALESCE(SUM(flop), 0) FROM logs WHERE chip_id = ? AND week >= ?",
            (chip_id, min(P.TRAINING_WEEKS)),
        ).fetchone()[0]
        if claimed == 0:
            flagged.append(chip_id)
    if flagged:
        return True, f"Taps saw {len(flagged)} chip(s) working that the records say were idle or do not exist."
    return False, "Every tapped chip's traffic matches its records."


def check_power(db, rng, level):
    """Power metering: compare the site's electricity use with its declared work.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int).
    Returns:
        tuple[bool, str]: (caught?, the reading and what followed).
    Uses: SQL SELECTs on readings, truth and chips; params.POWER_NOISE (list), POWER_ALARM_SIGMAS (float).

    Pseudocode:
        row = (expected, measured) from readings; if none: return False, "No meter installed."
        excess = measured / expected - 1                 # e.g. 0.13 means 13% above declared
        if excess <= POWER_ALARM_SIGMAS * POWER_NOISE[level]: return False, "within normal ups and downs"
        extra = count of hidden chips really running at the declared site (int)
        if extra: return True, "Inspectors followed up and found the extra chips."
        return False, "... found nothing (a false alarm)."
    """
    row = db.execute("SELECT expected, measured FROM readings").fetchone()
    if row is None:
        return False, "No meter installed."
    expected, measured = row
    excess = measured / expected - 1
    sigma = P.POWER_NOISE[level]
    used = f"The site used {abs(excess):.0%} {'more' if excess >= 0 else 'less'} power than the declared runs needed."
    if excess <= P.POWER_ALARM_SIGMAS * sigma:
        return False, f"{used} This is within normal fluctuations, so nobody followed up."
    # Field work: an alarm sends inspectors to the site. They find hidden
    # chips only if some are really running there.
    extra = db.execute(
        "SELECT COUNT(*) FROM truth t JOIN chips c ON c.id = t.chip_id "
        "WHERE c.facility_id = 1 AND t.role IN ('edit', 'withhold', 'unreg')").fetchone()[0]
    if extra:
        return True, f"{used} Regulators would have followed up and found the extra chips."
    return False, f"{used} Inspectors followed up but found nothing, so this was a false alarm."


def _people(db, rng, chance):
    """Count the people who know and how many of them give it away.

    Args:
        db (sqlite3.Connection), rng (random.Random), chance (float): chance one person talks.
    Returns:
        tuple[int, int]: (people who know, people who talked).

    Pseudocode:
        knowers = SELECT COUNT(*) FROM staff WHERE knows = 1
        hits = number of knowers whose rng.random() < chance        # a counter
        return knowers, hits
    """
    knowers = db.execute("SELECT COUNT(*) FROM staff WHERE knows = 1").fetchone()[0]
    hits = sum(1 for _ in range(knowers) if rng.random() < chance)
    return knowers, hits


def check_insiders(db, rng, level, scenario):
    """Insider reporting: whistleblower programme plus staff interviews.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int), scenario (str).
    Returns:
        tuple[bool, str]: (caught?, how many of how many talked).
    Uses: _people(), estimate.insider_chance().
    """
    from .estimate import insider_chance
    knowers, hits = _people(db, rng, insider_chance(P.SCENARIOS[scenario], level))
    if hits:
        return True, f"{hits} of the {knowers} people who knew reported it or slipped up in an interview."
    return False, f"None of the {knowers} people who knew gave it away."


def _rented(db):
    """Rented cloud chips.

    Returns:
        list of tuples (chip id: int, has_log_feature: int 0/1).
    """
    return db.execute("SELECT c.id, c.has_log_feature FROM chips c JOIN truth t ON t.chip_id = c.id WHERE t.role = 'cloud'").fetchall()


def check_cloud_customers(db, rng, level):
    """Cloud customer checks (not used in the current game; kept from an earlier version).

    Returns:
        tuple[bool, str]: caught if any rented chip's booking is traced to the developer.
    """
    rented = _rented(db)
    traced = sum(1 for _ in rented if rng.random() < P.KYC_PER_CHIP[level])
    if traced:
        return True, f"Cloud providers traced {traced} rented chip(s) back to the developer through its front companies."
    return False, "Cloud providers found no large customers linked to the developer." if not rented else "The front companies passed the providers' customer checks."


def check_intelligence(db, rng, level):
    """National intelligence (international only): suspicion from outside, not shareable proof.

    Args:
        db (sqlite3.Connection), rng (random.Random), level (int).
    Returns:
        tuple[bool, str]: (spotted?, what spies reported).
    Uses: SQL counts on truth; params.SPY_* caps (lists by step).

    Pseudocode:
        count(role) = number of chips with that true role
        found = []                                       # list of findings (str)
        for each kind present (rented, hidden-site, unregistered chips):
            if rng.random() < cap[level] * (chips of that kind / 5): found.append(description)
        if found: return True, "Spies reported ... cannot be shown without exposing sources."
        return False, "Spies found nothing."
    """
    count = lambda role: db.execute("SELECT COUNT(*) FROM truth WHERE role = ?", (role,)).fetchone()[0]
    hidden, unreg, rented = count("hidden") + count("relocate"), count("unreg"), count("cloud")
    found = []
    if rented and rng.random() < P.SPY_CLOUD_CAP[level] * rented / P.HIDDEN_CHIPS:
        found.append("shell companies renting cloud compute for the developer")
    if hidden and rng.random() < P.SPY_HIDDEN_CAP[level] * (hidden / P.HIDDEN_CHIPS) ** P.SPY_HIDDEN_EXP:
        found.append(f"a hidden data centre with about {hidden} chip{'s' if hidden != 1 else ''}")
    if unreg and rng.random() < P.SPY_UNREG_CAP[level] * unreg / P.HIDDEN_CHIPS:
        found.append("unregistered chips at a registered site")
    if found:
        return True, "Intelligence agencies found signs of " + " and ".join(found) + ". This evidence cannot be shown without exposing sources."
    return False, "Intelligence agencies found nothing."


def run_all(db, rng, scenario, levels, works):
    """Run every funded check that survived development.

    Args:
        db (sqlite3.Connection), rng (random.Random), scenario (str), levels (dict[str, int]), works (list[str]).
    Returns:
        dict[str, tuple[bool, str]]: {check id: (caught?, detail)}.
    Uses: each check_* function above, _rented().

    Pseudocode:
        L(check) = step if the check is in works, else 0
        out = {}
        if L("reg"): out["reg"] = check_registry(...)
        if L("logs"): out["logs"] = check_logs(...); also, for rented chips with logging,
            attestation may show the workload was the developer's (random draw)
        if L("snap"): out["snap"] = check_snapshots(...)
        if L("pow"): out["pow"] = check_power(...)
        if L("ins"): out["ins"] = check_insiders(...)
        if L("intel") and the scenario has spies: out["intel"] = check_intelligence(...)
        (unused checks are skipped because they are never funded)
        return out
    """
    L = lambda cid: int(levels.get(cid, 0)) if cid in works else 0
    out = {}
    if L("reg"):
        out["reg"] = check_registry(db, rng, L("reg"))
    if L("logs"):
        out["logs"] = check_logs(db, rng, L("logs"), scenario)
        # On a cloud provider's chips, attestation can also show whose workload ran.
        owners = sum(1 for _, has in _rented(db) if has and rng.random() < P.CLOUD_ATTEST_FACTOR * (1 - P.SCENARIOS[scenario]["tamper"]))
        if owners:
            out["logs"] = (True, (out["logs"][1] + " " if out["logs"][0] else "") + f"Attestation on {owners} rented chip(s) showed the workload belonged to the developer.")
    if L("snap"):
        out["snap"] = check_snapshots(db, rng, L("snap"))
    if L("loc"):
        out["loc"] = check_location(db, rng, L("loc"))
    if L("taps"):
        out["taps"] = check_taps(db, rng, L("taps"))
    if L("pow"):
        out["pow"] = check_power(db, rng, L("pow"))
    if L("ins"):
        out["ins"] = check_insiders(db, rng, L("ins"), scenario)
    if L("kyc"):
        out["kyc"] = check_cloud_customers(db, rng, L("kyc"))
    if L("intel") and P.SCENARIOS[scenario]["spies"]:
        out["intel"] = check_intelligence(db, rng, L("intel"))
    return out
