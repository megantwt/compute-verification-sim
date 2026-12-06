"""The Prover's six tricks, applied as real changes to what the Verifier receives.

The Prover can recompute hashes (anyone can), but it cannot produce a
valid chip signature without the key locked inside the chip. In the
international scenario a state may tamper with its own hardware, so a
forgery succeeds with probability params.SCENARIOS[...]['tamper'].
"""

from . import params as P
from .world import write_chain, sha


def _chips(db, role):
    """All chips with a given true role, with their key and features.

    Pseudocode:
        return (id, key, has signed logging, has fingerprinting) for chips whose role matches
    """
    return db.execute(
        "SELECT c.id, c.key, c.has_log_feature, c.has_snap_feature FROM chips c "
        "JOIN truth t ON t.chip_id = c.id WHERE t.role = ?",
        (role,),
    ).fetchall()


def _rewrite(db, rng, scenario, chip_id, key, has_log, new_entries):
    """Rewrite a chip's log, keeping stale seals unless the state manages to forge them.

    Pseudocode:
        forged = chip has signed logging AND random draw < the scenario's tampering chance
        if forged, or the chip has no signed logging:
            write the new log (re-sealed if forged)
        else:
            write the new log with a recomputed hash chain
            put the old seals back on (the Developer cannot make new ones without the chip's key),
            so the seals no longer match the entries
    """
    forged = has_log and rng.random() < P.SCENARIOS[scenario]["tamper"]
    if forged or not has_log:
        write_chain(db, chip_id, key, signed=forged, entries=new_entries)
        return
    # Recompute the chain but keep the stale signatures the Prover cannot replace.
    old_sigs = [r[0] for r in db.execute(
        "SELECT signature FROM logs WHERE chip_id = ? ORDER BY seq", (chip_id,))]
    old_head = db.execute("SELECT signature FROM log_heads WHERE chip_id = ?", (chip_id,)).fetchone()[0]
    write_chain(db, chip_id, key, signed=False, entries=new_entries)
    for seq, sig in enumerate(old_sigs[: len(new_entries)]):
        db.execute("UPDATE logs SET signature = ? WHERE chip_id = ? AND seq = ?", (sig, chip_id, seq))
    db.execute("UPDATE log_heads SET signature = ? WHERE chip_id = ?", (old_head, chip_id))


def apply(db, rng, scenario, layout):
    # Falsify or delete (and moved chips): claim the chip sat idle during the hidden training.
    """Apply the Developer's tricks to what the regulator receives.

    Pseudocode:
        for each chip that tampers with its logs, or was moved to a secret site:
            rewrite its log so the training weeks show zero compute (_rewrite)
        for each chip that deletes entries: remove the training weeks and relink the chain
        for each chip that withholds logs: delete its log and end marker
        for each split chip with fingerprinting:
            with the tampering chance, replace its fingerprint so it no longer points to Model-1
        unregistered, hidden and rented chips have no records to change
    """
    for chip_id, key, has_log, _ in _chips(db, "edit") + _chips(db, "relocate"):
        rows = db.execute("SELECT week, run_id FROM logs WHERE chip_id = ? ORDER BY seq", (chip_id,)).fetchall()
        _rewrite(db, rng, scenario, chip_id, key, has_log, [(w, r, 0.0) for w, r in rows])

    # Delete: remove the training weeks entirely and relink the chain.
    for chip_id, key, has_log, _ in _chips(db, "delete"):
        rows = db.execute("SELECT week, run_id, flop FROM logs WHERE chip_id = ? ORDER BY seq", (chip_id,)).fetchall()
        kept = [(w, r, f) for w, r, f in rows if w not in P.TRAINING_WEEKS]
        _rewrite(db, rng, scenario, chip_id, key, has_log, kept)

    # Withhold: hand over nothing for these chips.
    for chip_id, *_ in _chips(db, "withhold"):
        db.execute("DELETE FROM logs WHERE chip_id = ?", (chip_id,))
        db.execute("DELETE FROM log_heads WHERE chip_id = ?", (chip_id,))

    # Split: try to cut the snapshot link back to Model-1. Only a hardware
    # forgery can replace a snapshot the chip has already recorded.
    for chip_id, key, _, has_snap in _chips(db, "split"):
        if has_snap and rng.random() < P.SCENARIOS[scenario]["tamper"]:
            fresh = sha(f"fresh|{chip_id}")
            db.execute(
                "UPDATE snapshots SET parent_hash = ?, hash = ? WHERE run_id = 'Model-2' AND chip_id = ?",
                (fresh, sha(f"Model-2|{chip_id}|{fresh}"), chip_id),
            )

    # Unregistered chips and hidden facilities leave no records to tamper with.
    db.commit()
