-- One simulated world. Built fresh, in memory, for every audit.

-- Physical reality ------------------------------------------------------

CREATE TABLE facilities (
    id        INTEGER PRIMARY KEY,
    name      TEXT NOT NULL,
    declared  INTEGER NOT NULL,     -- 1 if the Verifier knows the site exists
    metered   INTEGER NOT NULL      -- 1 if a Verifier power meter is installed
);

CREATE TABLE chips (
    id              INTEGER PRIMARY KEY,
    facility_id     INTEGER NOT NULL REFERENCES facilities(id),
    registered      INTEGER NOT NULL,
    has_log_feature INTEGER NOT NULL,   -- signed logging hardware fitted
    has_snap_feature INTEGER NOT NULL,  -- weight-snapshot hardware fitted
    has_loc_feature INTEGER NOT NULL,   -- answers location challenges
    tapped          INTEGER NOT NULL,   -- this chip's cables carry a Verifier tap
    key             TEXT NOT NULL       -- secret signing key inside the chip
);

-- Ground truth: what each chip is really doing. Checks never read this.
CREATE TABLE truth (
    chip_id  INTEGER PRIMARY KEY REFERENCES chips(id),
    role     TEXT NOT NULL              -- 'legal' or the trick used to hide it
);

CREATE TABLE staff (
    id     INTEGER PRIMARY KEY,
    knows  INTEGER NOT NULL             -- 1 if this person knows about the hidden chips
);

-- What the Verifier receives -------------------------------------------

CREATE TABLE registry (
    chip_id     INTEGER PRIMARY KEY REFERENCES chips(id),
    facility_id INTEGER NOT NULL
);

CREATE TABLE declared_runs (
    run_id  TEXT PRIMARY KEY,
    chips   INTEGER NOT NULL
);

CREATE TABLE logs (
    chip_id    INTEGER NOT NULL,
    seq        INTEGER NOT NULL,
    week       INTEGER NOT NULL,
    run_id     TEXT,
    flop       REAL NOT NULL,          -- work done that week, in game units
    prev_hash  TEXT NOT NULL,
    entry_hash TEXT NOT NULL,
    signature  TEXT,                    -- NULL when the chip has no signing hardware
    PRIMARY KEY (chip_id, seq)
);

CREATE TABLE log_heads (
    chip_id    INTEGER PRIMARY KEY,
    last_seq   INTEGER NOT NULL,
    last_hash  TEXT NOT NULL,
    signature  TEXT
);

CREATE TABLE snapshots (
    run_id      TEXT NOT NULL,
    chip_id     INTEGER,
    step        INTEGER NOT NULL,
    parent_hash TEXT NOT NULL,
    hash        TEXT NOT NULL
);

CREATE TABLE traffic (
    chip_id   INTEGER PRIMARY KEY,
    active    INTEGER NOT NULL          -- what the tap observed
);

CREATE TABLE pings (
    chip_id        INTEGER PRIMARY KEY,
    answered_in_time INTEGER NOT NULL   -- 0 if the reply was too slow for the registered location
);

CREATE TABLE readings (
    facility_id INTEGER PRIMARY KEY,
    expected    REAL NOT NULL,
    measured    REAL NOT NULL
);
