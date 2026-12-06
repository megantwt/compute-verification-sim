"""Build an honest simulated world in SQLite.

The world contains the Prover's legal chips plus its 5 hidden chips,
placed according to the hiding plan. Everything is recorded honestly
here; tricks.py then tampers with what the Verifier receives.
"""

import hashlib
import hmac
import os
import sqlite3

from . import params as P

SCHEMA = open(os.path.join(os.path.dirname(__file__), "schema.sql")).read()

DECLARED, HIDDEN, CLOUD = 1, 2, 3


def sha(text):
    """SHA-256 fingerprint of a piece of text, as hex."""
    return hashlib.sha256(text.encode()).hexdigest()


def entry_hash(chip_id, seq, week, run_id, flop, prev_hash):
    """Fingerprint of one log entry, which includes the previous entry's fingerprint (this makes a hash chain).

    Pseudocode:
        return sha("chip|seq|week|run|flop|previous hash")
    """
    return sha(f"{chip_id}|{seq}|{week}|{run_id}|{flop}|{prev_hash}")


def sign(key, message):
    """Stand-in for the chip's signature: only someone holding the chip's key can produce a valid one.

    Pseudocode:
        return HMAC-SHA256(key, message)

    Real chips would use public-key signatures; HMAC with a per-chip key behaves the same way here.
    """
    return hmac.new(key.encode(), message.encode(), hashlib.sha256).hexdigest()


def head_message(last_seq, last_hash):
    """The text a chip seals to mark where its log ends (so deleted entries can be detected).

    Pseudocode:
        return "head|last sequence number|last hash"
    """
    return f"head|{last_seq}|{last_hash}"


def write_chain(db, chip_id, key, signed, entries):
    """Write one chip's log as a hash chain, sealed by the chip if it has signed logging.

    Pseudocode:
        delete the chip's old log and end marker
        prev = "genesis"
        for each (week, run, compute) entry, numbered seq = 0, 1, 2 ...:
            h = entry_hash(chip, seq, week, run, compute, prev)
            save the entry with h, and sign(key, h) if signed
            prev = h
        save the end marker (last seq, last hash), sealed if signed
    """
    db.execute("DELETE FROM logs WHERE chip_id = ?", (chip_id,))
    db.execute("DELETE FROM log_heads WHERE chip_id = ?", (chip_id,))
    prev = "genesis"
    rows = []
    for seq, (week, run_id, flop) in enumerate(entries):
        h = entry_hash(chip_id, seq, week, run_id, flop, prev)
        rows.append((chip_id, seq, week, run_id, flop, prev, h, sign(key, h) if signed else None))
        prev = h
    db.executemany("INSERT INTO logs VALUES (?, ?, ?, ?, ?, ?, ?, ?)", rows)
    last_seq = len(entries) - 1
    db.execute(
        "INSERT INTO log_heads VALUES (?, ?, ?, ?)",
        (chip_id, last_seq, prev, sign(key, head_message(last_seq, prev)) if signed else None),
    )


def build(rng, scenario, layout, levels):
    """Build one honest simulated world in an in-memory SQLite database.

    Pseudocode:
        create the tables from schema.sql
        add the declared site (metered if power metering is funded),
            a hidden site if the plan uses one, and a cloud provider if the plan rents chips
        roles = the legal chips, then one role per hidden chip according to the plan
        for each chip:
            decide if it is registered, where it sits, and (at random, by step) which features it has
            give it a secret key; record its true role
            if registered: add it to the registry at the declared site, and write its honest log
        declare Model-1 (and a separate Model-2 if the plan splits the run)
        record Model-1's training fingerprints; split chips' fingerprints point back to Model-1
        if power metering is funded: record expected 1.0 and measured 1.0 + extra on-site load + noise
        add one staff row per person who knows
        return the database
    """
    db = sqlite3.connect(":memory:")
    db.executescript(SCHEMA)
    L = lambda cid: int(levels.get(cid, 0))

    db.execute("INSERT INTO facilities VALUES (?, ?, ?, ?)", (DECLARED, "Declared data centre", 1, 1 if L("pow") else 0))
    if layout.get("hidden") or layout.get("relocate"):
        db.execute("INSERT INTO facilities VALUES (?, ?, ?, ?)", (HIDDEN, "Undeclared data centre", 0, 0))
    if layout.get("cloud"):
        db.execute("INSERT INTO facilities VALUES (?, ?, ?, ?)", (CLOUD, "Cloud provider (rented via front companies)", 0, 0))

    roles = ["legal"] * P.LEGAL_CHIPS
    for trick in ("split", "edit", "withhold", "unreg", "relocate", "hidden", "cloud"):
        roles += [trick] * int(layout.get(trick, 0))

    log_cov = P.FEATURE_COVERAGE[L("logs")]
    snap_cov = P.FEATURE_COVERAGE[L("snap")]
    tap_cov = P.TAP_COVERAGE[L("taps")]
    loc_cov = P.FEATURE_COVERAGE[L("loc")]

    for chip_id, role in enumerate(roles, start=1):
        registered = role not in ("unreg", "hidden", "cloud")   # rented chips are the provider's, not the developer's
        facility = HIDDEN if role in ("hidden", "relocate") else CLOUD if role == "cloud" else DECLARED
        has_log = (registered or role == "cloud") and rng.random() < log_cov
        has_snap = registered and rng.random() < snap_cov
        has_loc = registered and rng.random() < loc_cov
        if facility != DECLARED:
            tapped = False
        elif registered:
            tapped = rng.random() < tap_cov
        else:
            tapped = rng.random() < tap_cov * P.TAP_UNREG_FACTOR
        key = "%032x" % rng.getrandbits(128)
        db.execute(
            "INSERT INTO chips VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (chip_id, facility, int(registered), int(has_log), int(has_snap), int(has_loc), int(tapped), key),
        )
        db.execute("INSERT INTO truth VALUES (?, ?)", (chip_id, role))
        if registered:
            # Moved chips are still registered at the declared site.
            db.execute("INSERT INTO registry VALUES (?, ?)", (chip_id, DECLARED))
            if has_loc:
                db.execute("INSERT INTO pings VALUES (?, ?)", (chip_id, int(facility == DECLARED)))
            run_id = "Model-2" if role == "split" else "Model-1"
            entries = [(w, run_id, 1.0 if w in P.TRAINING_WEEKS else 0.0) for w in range(P.WEEKS)]
            write_chain(db, chip_id, key, has_log, entries)
        # Every chip trains, so a tap on its cables sees it working.
        if tapped:
            db.execute("INSERT INTO traffic VALUES (?, 1)", (chip_id,))

    # Declared runs. A split run is declared as a second, smaller model.
    db.execute("INSERT INTO declared_runs VALUES ('Model-1', ?)", (P.LEGAL_CHIPS,))
    if layout.get("split"):
        db.execute("INSERT INTO declared_runs VALUES ('Model-2', ?)", (int(layout["split"]),))

    # Weight snapshots. Model-1's lineage is submitted with its declaration.
    prev = sha("init|Model-1")
    for step in P.TRAINING_WEEKS:
        h = sha(f"Model-1|{step}|{prev}")
        db.execute("INSERT INTO snapshots VALUES ('Model-1', NULL, ?, ?, ?)", (step, prev, h))
        prev = h
    model1_last = prev
    # Split chips really continue Model-1, so their first snapshot points at it.
    for (chip_id,) in db.execute(
        "SELECT c.id FROM chips c JOIN truth t ON t.chip_id = c.id WHERE t.role = 'split' AND c.has_snap_feature = 1"
    ).fetchall():
        h = sha(f"Model-2|{chip_id}|{model1_last}")
        db.execute("INSERT INTO snapshots VALUES ('Model-2', ?, 0, ?, ?)", (chip_id, model1_last, h))

    # Power: hidden chips running at the declared site add load on top of noise.
    if L("pow"):
        on_site = sum(int(layout.get(t, 0)) for t in ("edit", "withhold", "unreg"))
        sigma = P.POWER_NOISE[L("pow")]
        measured = 1.0 + P.POWER_PER_CHIP * on_site + rng.gauss(0, sigma)
        db.execute("INSERT INTO readings VALUES (?, 1.0, ?)", (DECLARED, measured))

    # Staff who know about the hidden chips.
    from .estimate import people
    for i in range(people(layout)):
        db.execute("INSERT INTO staff VALUES (?, 1)", (i + 1,))

    db.commit()
    return db
