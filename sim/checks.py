"""The Verifier's eight checks, each run as code over what it received.

Checks read only what a Verifier could see: the registry, submitted logs
and heads, declared runs, snapshots, tap observations, meter readings,
and reports from people. They never read the `truth` table, except
where noted for the Verifier's own field work (power-alarm follow-up
inspections and intelligence), which is modelled as a chance of finding
what is physically there.
"""

import hmac

from . import params as P
from .world import entry_hash, head_message, sign


def check_registry(db, rng, level):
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
    """Return None if a chip's signed log is intact, else what is wrong."""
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


def check_logs(db, rng, level):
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
    slow = [r[0] for r in db.execute("SELECT chip_id FROM pings WHERE answered_in_time = 0")]
    if slow:
        return True, f"{len(slow)} chip(s) answered location challenges too slowly to be at the declared site."
    return False, "Every chip that answers location challenges replied in time."


def check_taps(db, rng, level):
    """Taps see real activity. Compare with what the logs claim."""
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
        "WHERE c.facility_id = 1 AND t.role IN ('edit', 'delete', 'withhold', 'unreg')").fetchone()[0]
    if extra:
        return True, f"Site used {excess:+.0%} versus declared work. Inspectors followed up and found the extra chips."
    return False, f"Site used {excess:+.0%} versus declared work. Inspectors followed up but found nothing (a false alarm)."


def _people(db, rng, chance):
    knowers = db.execute("SELECT COUNT(*) FROM staff WHERE knows = 1").fetchone()[0]
    hits = sum(1 for _ in range(knowers) if rng.random() < chance)
    return knowers, hits


def check_whistleblowers(db, rng, level, scenario):
    knowers, hits = _people(db, rng, P.SCENARIOS[scenario]["leak_per_person"] * level)
    if hits:
        return True, f"{hits} of the {knowers} people in on the secret reported it."
    return False, f"None of the {knowers} people in on the secret came forward."


def check_interviews(db, rng, level, scenario):
    knowers, hits = _people(db, rng, P.SCENARIOS[scenario]["slip_per_person"] * P.INTERVIEW_MULT[level])
    if hits:
        return True, f"{hits} of the {knowers} people in on the secret gave inconsistent answers."
    return False, f"All {knowers} people in on the secret kept their stories straight."


def check_intelligence(db, rng, level):
    count = lambda role: db.execute("SELECT COUNT(*) FROM truth WHERE role = ?", (role,)).fetchone()[0]
    hidden, unreg = count("hidden") + count("relocate"), count("unreg")
    found = []
    if hidden and rng.random() < P.SPY_HIDDEN_CAP[level] * (hidden / P.HIDDEN_CHIPS) ** P.SPY_HIDDEN_EXP:
        found.append(f"a hidden facility with about {hidden} chip(s)")
    if unreg and rng.random() < P.SPY_UNREG_CAP[level] * unreg / P.HIDDEN_CHIPS:
        found.append("unregistered chips at a declared site")
    if found:
        return True, "Spies reported " + " and ".join(found) + ". This cannot be shown without exposing sources."
    return False, "Spies found nothing."


def run_all(db, rng, scenario, levels, works):
    """Run every funded, working check. Returns {check_id: (fired, detail)}."""
    L = lambda cid: int(levels.get(cid, 0)) if cid in works else 0
    out = {}
    if L("reg"):
        out["reg"] = check_registry(db, rng, L("reg"))
    if L("logs"):
        out["logs"] = check_logs(db, rng, L("logs"))
    if L("snap"):
        out["snap"] = check_snapshots(db, rng, L("snap"))
    if L("loc"):
        out["loc"] = check_location(db, rng, L("loc"))
    if L("taps"):
        out["taps"] = check_taps(db, rng, L("taps"))
    if L("pow"):
        out["pow"] = check_power(db, rng, L("pow"))
    if L("wb"):
        out["wb"] = check_whistleblowers(db, rng, L("wb"), scenario)
    if L("iv"):
        out["iv"] = check_interviews(db, rng, L("iv"), scenario)
    if L("intel") and P.SCENARIOS[scenario]["spies"]:
        out["intel"] = check_intelligence(db, rng, L("intel"))
    return out
