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

import hmac

from . import params as P
from .world import entry_hash, head_message, sign


def check_registry(db, rng, level):
    """Registry and inspections: find registered chips that went silent or went missing.

    Pseudocode:
        silent = registered chips that handed in no log
        if any are silent:
            with the step's confirmation chance, inspectors confirm they were not really switched off -> caught
        moved = registered chips not at their registered site
        if any moved:
            with the step's counting chance, inspectors count chips in person and find the gap -> caught
        return (caught?, what the inspectors found)
    """
    notes, hit = [], False
    silent = [r[0] for r in db.execute(
        "SELECT chip_id FROM registry WHERE chip_id NOT IN (SELECT chip_id FROM log_heads)")]
    if silent:
        if rng.random() < P.REGISTRY_CONFIRM[level]:
            hit = True
            notes.append(f"{len(silent)} registered chip(s) sent nothing, and inspectors confirmed they were not switched off.")
        else:
            notes.append(f"{len(silent)} registered chip(s) sent nothing, but inspectors accepted that they were switched off.")
    # Field work: spot checks count chips in person at their registered site.
    moved = db.execute("SELECT COUNT(*) FROM registry r JOIN chips c ON c.id = r.chip_id "
                       "WHERE c.facility_id != r.facility_id").fetchone()[0]
    if moved:
        if rng.random() < P.REGISTRY_FIND_MOVED[level]:
            hit = True
            notes.append(f"Inspectors counted the chips in person and found {moved} missing from the declared site.")
        else:
            notes.append("Inspectors did not count chips in person, so the missing chips went unnoticed.")
    return hit, " ".join(notes) or "Every registered chip handed in its records and is where it should be."


def verify_chain(db, chip_id, key):
    """Check one chip's sealed log; return None if intact, else what is wrong.

    Pseudocode:
        if the chip handed in nothing: return None   (the registry check deals with silence)
        prev = "genesis"
        for each entry in order:
            a gap in the numbering -> "entry is missing"
            previous-hash or own hash does not add up -> "breaks the hash chain"
            seal does not match sign(chip key, hash) -> "does not match the chip's seal"
            prev = this entry's hash
        end marker does not point at the last entry -> "does not end where the chip says"
        end marker's seal does not match -> "entries were removed"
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
            return f"entry {i} is missing"
        if prev_hash != prev or entry_hash(chip_id, seq, week, run_id, flop, prev_hash) != h:
            return f"entry {seq} breaks the hash chain"
        if not sig or not hmac.compare_digest(sig, sign(key, h)):
            return f"entry {seq} (week {week}) does not match the chip's seal"
        prev = h
    last_seq, last_hash, head_sig = head
    if last_seq != len(rows) - 1 or last_hash != prev:
        return "the chain does not end where the chip says it ends"
    if not head_sig or not hmac.compare_digest(head_sig, sign(key, head_message(last_seq, last_hash))):
        return "the chip's sealed end-of-log marker does not match: entries were removed"
    return None


def check_logs(db, rng, level, scenario="dom"):
    """Attested chip logs: verify every sealed log the regulator received.

    Pseudocode:
        bad = chips with signed logging whose verify_chain finds a problem
        if any: return (caught, the first problem and how many chips fail)
        return (not caught, "every log is intact")
    """
    bad = []
    for chip_id, key in db.execute("SELECT id, key FROM chips WHERE has_log_feature = 1").fetchall():
        problem = verify_chain(db, chip_id, key)
        if problem:
            bad.append((chip_id, problem))
    if bad:
        chip_id, problem = bad[0]
        return True, f"Chip {chip_id}: {problem}." + (f" ({len(bad)} chips fail.)" if len(bad) > 1 else "")
    return False, "Every chip with signed logging has an intact, correctly sealed log."


def check_snapshots(db, rng, level):
    """Proof of training: see if a declared "separate" model continues another's training.

    Pseudocode:
        model1 = Model-1's fingerprints
        linked = Model-2 chips whose first fingerprint points at one of Model-1's
        if any are linked: return (caught, "together they used N chips, over the limit")
        return (not caught, "no model links back to another")
    """
    model1 = {r[0] for r in db.execute("SELECT hash FROM snapshots WHERE run_id = 'Model-1'")}
    linked = db.execute("SELECT chip_id FROM snapshots WHERE run_id = 'Model-2'").fetchall()
    linked = [c for (c,) in linked if db.execute(
        "SELECT 1 FROM snapshots WHERE run_id = 'Model-2' AND chip_id = ? AND parent_hash IN (%s)"
        % ",".join("?" * len(model1)), (c, *model1)).fetchone()]
    if linked:
        total = sum(r[0] for r in db.execute("SELECT chips FROM declared_runs"))
        return True, f"Model-2 continues Model-1's training. Together they used {total} chips, over the limit."
    return False, "No declared model's snapshots link back to another."


def check_location(db, rng, level):
    """Location tracking (not used in the current game; kept from an earlier version).

    Pseudocode:
        slow = chips that answered location challenges too slowly
        return (caught if any are slow, explanation)
    """
    slow = [r[0] for r in db.execute("SELECT chip_id FROM pings WHERE answered_in_time = 0")]
    if slow:
        return True, f"{len(slow)} chip(s) answered location challenges too slowly to be at the declared site."
    return False, "Every chip that answers location challenges replied in time."


def check_taps(db, rng, level):
    """Network taps (not used in the current game; kept from an earlier version).

    Pseudocode:
        for each chip the taps saw working:
            if its log claims zero compute during training: flag it
        return (caught if any are flagged, explanation)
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

    Pseudocode:
        if no meter: return (not caught, "no meter")
        excess = measured / expected - 1
        if excess is within the alarm threshold (a set number of noise widths): return (not caught, reading)
        inspectors follow up:
            if hidden chips really run at the declared site: return (caught, reading)
            else: return (not caught, "false alarm")
    """
    row = db.execute("SELECT expected, measured FROM readings").fetchone()
    if row is None:
        return False, "No meter installed."
    expected, measured = row
    excess = measured / expected - 1
    sigma = P.POWER_NOISE[level]
    if excess <= P.POWER_ALARM_SIGMAS * sigma:
        return False, f"Site used {excess:+.0%} versus declared work, within normal ups and downs (alarm above {P.POWER_ALARM_SIGMAS * sigma:.0%})."
    # Field work: an alarm sends inspectors to the site. They find hidden
    # chips only if some are really running there.
    extra = db.execute(
        "SELECT COUNT(*) FROM truth t JOIN chips c ON c.id = t.chip_id "
        "WHERE c.facility_id = 1 AND t.role IN ('edit', 'withhold', 'unreg')").fetchone()[0]
    if extra:
        return True, f"Site used {excess:+.0%} versus declared work. Inspectors followed up and found the extra chips."
    return False, f"Site used {excess:+.0%} versus declared work. Inspectors followed up but found nothing (a false alarm)."


def _people(db, rng, chance):
    """Count the people who know and how many of them give it away.

    Pseudocode:
        knowers = number of staff who know
        hits = how many of them draw under the given chance
        return knowers, hits
    """
    knowers = db.execute("SELECT COUNT(*) FROM staff WHERE knows = 1").fetchone()[0]
    hits = sum(1 for _ in range(knowers) if rng.random() < chance)
    return knowers, hits


def check_insiders(db, rng, level, scenario):
    """Insider reporting: whistleblower programme plus staff interviews.

    Pseudocode:
        knowers, hits = _people(chance one person talks)
        return (caught if anyone talked, how many of how many)
    """
    from .estimate import insider_chance
    knowers, hits = _people(db, rng, insider_chance(P.SCENARIOS[scenario], level))
    if hits:
        return True, f"{hits} of the {knowers} people in on the secret reported it or slipped up in an interview."
    return False, f"All {knowers} people in on the secret stayed quiet and kept their stories straight."


def _rented(db):
    """Rented cloud chips, and whether each has signed logging."""
    return db.execute("SELECT c.id, c.has_log_feature FROM chips c JOIN truth t ON t.chip_id = c.id WHERE t.role = 'cloud'").fetchall()


def check_cloud_customers(db, rng, level):
    """Cloud customer checks (not used in the current game; kept from an earlier version).

    Pseudocode:
        for each rented chip: with the step's chance, its booking is traced to the developer
        return (caught if any are traced, explanation)
    """
    rented = _rented(db)
    traced = sum(1 for _ in rented if rng.random() < P.KYC_PER_CHIP[level])
    if traced:
        return True, f"Cloud providers traced {traced} rented chip(s) back to the developer through its front companies."
    return False, "Cloud providers found no large customers linked to the developer." if not rented else "The front companies passed the providers' customer checks."


def check_intelligence(db, rng, level):
    """National intelligence (international only): suspicion from outside, not shareable proof.

    Pseudocode:
        count the chips at hidden sites, unregistered chips and rented chips
        for each kind present: with a chance that grows with its share of the 5 chips, spies spot it
        return (caught if anything was spotted, what was reported)
    """
    count = lambda role: db.execute("SELECT COUNT(*) FROM truth WHERE role = ?", (role,)).fetchone()[0]
    hidden, unreg, rented = count("hidden") + count("relocate"), count("unreg"), count("cloud")
    found = []
    if rented and rng.random() < P.SPY_CLOUD_CAP[level] * rented / P.HIDDEN_CHIPS:
        found.append("front companies renting cloud compute for the developer")
    if hidden and rng.random() < P.SPY_HIDDEN_CAP[level] * (hidden / P.HIDDEN_CHIPS) ** P.SPY_HIDDEN_EXP:
        found.append(f"a hidden facility with about {hidden} chip(s)")
    if unreg and rng.random() < P.SPY_UNREG_CAP[level] * unreg / P.HIDDEN_CHIPS:
        found.append("unregistered chips at a declared site")
    if found:
        return True, "Spies reported " + " and ".join(found) + ". This cannot be shown without exposing sources."
    return False, "Spies found nothing."


def run_all(db, rng, scenario, levels, works):
    """Run every funded check that survived development; return {check: (caught?, detail)}.

    Pseudocode:
        for each check in game order:
            if its step > 0 and it works:
                out[check] = that check's function(db, ...)
        attested logs also check rented chips: with a chance, they show the workload was the developer's
        intelligence runs only in the international game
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
