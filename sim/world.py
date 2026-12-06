"""Build an honest simulated world in SQLite.

The world contains the Prover's legal chips plus its 5 hidden chips,
placed according to the hiding plan. Everything is recorded honestly
here; tricks.py then tampers with what the Verifier receives.
"""
# AI assistance: written with help from Claude (Anthropic), as allowed for the CS50 final project.

import hashlib
import hmac
import os
import sqlite3

from . import params as P

SCHEMA = open(os.path.join(os.path.dirname(__file__), "schema.sql")).read()

DECLARED, HIDDEN, CLOUD = 1, 2, 3


def sha(text):
    """SHA-256 fingerprint of a piece of text.

    Args:
        text (str).
    Returns:
        str: 64-character hexadecimal hash.
    Uses: hashlib.sha256().
    """
    return hashlib.sha256(text.encode()).hexdigest()


def entry_hash(chip_id, seq, week, run_id, flop, prev_hash):
    """Fingerprint of one log entry, including the previous entry's fingerprint (this makes a hash chain).

    Args:
        chip_id (int), seq (int, position in the log), week (int), run_id (str), flop (float, compute used),
        prev_hash (str).
    Returns:
        str: sha() of all the fields joined with "|".
    """
    return sha(f"{chip_id}|{seq}|{week}|{run_id}|{flop}|{prev_hash}")


def sign(key, message):
    """Stand-in for the chip's signature: only someone holding the chip's key can produce a valid one.

    Args:
        key (str): the chip's secret key.
        message (str): what is being sealed.
    Returns:
        str: hexadecimal HMAC-SHA256 of the message.
    Uses: hmac.new(), hashlib.sha256.

    Real chips would use public-key signatures; HMAC with a per-chip key behaves the same way here.
    """
    return hmac.new(key.encode(), message.encode(), hashlib.sha256).hexdigest()


def head_message(last_seq, last_hash):
    """The text a chip seals to mark where its log ends, so deleted entries can be detected.

    Args:
        last_seq (int), last_hash (str).
    Returns:
        str: "head|<last_seq>|<last_hash>".
    """
    return f"head|{last_seq}|{last_hash}"


def write_chain(db, chip_id, key, signed, entries):
    """Write one chip's log as a hash chain, sealed by the chip if it has signed logging.

    Args:
        db (sqlite3.Connection), chip_id (int), key (str), signed (bool),
        entries (list of tuples (week: int, run_id: str, flop: float)).
    Returns:
        None (writes rows to the logs and log_heads tables).
    Uses: entry_hash(), sign(), head_message(), db.execute(), db.executemany().

    Pseudocode:
        DELETE the chip's old rows from logs and log_heads
        prev = "genesis"; rows = []                      # list of tuples to insert
        for seq, (week, run_id, flop) in enumerate(entries):
            h = entry_hash(chip_id, seq, week, run_id, flop, prev)
            rows.append((chip_id, seq, week, run_id, flop, prev, h, sign(key, h) if signed else None))
            prev = h
        INSERT all rows into logs (executemany)
        INSERT the end marker (last seq, last hash, sealed if signed) into log_heads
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

    Args:
        rng (random.Random), scenario (str), layout (dict[str, int]), levels (dict[str, int]).
    Returns:
        sqlite3.Connection: the database (tables from schema.sql).
    Uses: sqlite3.connect(":memory:"), write_chain(), sha(), estimate.people(), rng.random(), rng.gauss().

    Pseudocode:
        db = sqlite3.connect(":memory:"); create the tables from schema.sql
        INSERT the declared site (metered if power metering is funded); a hidden site and a cloud
            provider only if the plan uses them
        roles = ["legal"] * 5 + one role string per hidden chip, from the plan   # list of str
        for chip_id, role in enumerate(roles, start=1):
            registered = role is not unreg, hidden or cloud              # bool
            facility = hidden site, cloud or declared site, by role      # int constant
            features (bool each) = random draws against the step's coverage
            key = random 128-bit hex string
            INSERT the chip and its true role
            if registered: INSERT into registry at the declared site, and write_chain() its honest log
        INSERT declared runs: Model-1, plus Model-2 if the plan splits the run
        INSERT Model-1's fingerprints; split chips' first fingerprint points back to Model-1's last
        if power metering is funded: INSERT expected 1.0 and measured 1.0 + 0.10 * on-site chips + random noise
        INSERT one staff row per person who knows (people(layout))
        db.commit(); return db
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
