CREATE TABLE IF NOT EXISTS worlds (
    world_id      TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    theme         TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS world_state (
    world_id         TEXT PRIMARY KEY REFERENCES worlds(world_id) ON DELETE CASCADE,
    phase            TEXT NOT NULL DEFAULT 'calm',      -- calm | tense | conflict | ruins
    tension          DOUBLE PRECISION NOT NULL DEFAULT 0, -- 0..100 (irreversible en modo normal)
    day_count        INTEGER NOT NULL DEFAULT 1,
    external_signal  JSONB,                             -- gancho abierto (IoT, Pub/Sub, clima...)
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS npcs (
    npc_id        TEXT NOT NULL,
    world_id      TEXT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    role          TEXT NOT NULL,
    color         TEXT NOT NULL,
    hunger        DOUBLE PRECISION NOT NULL DEFAULT 25, -- 0 lleno .. 100 hambriento
    energy        DOUBLE PRECISION NOT NULL DEFAULT 80, -- 0 agotado .. 100 lleno
    mood          DOUBLE PRECISION NOT NULL DEFAULT 75, -- 0 enfadado .. 100 feliz
    credits       INTEGER NOT NULL DEFAULT 100,
    x             DOUBLE PRECISION NOT NULL DEFAULT 4,
    y             DOUBLE PRECISION NOT NULL DEFAULT 4,
    current_action TEXT NOT NULL DEFAULT 'idle',
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (world_id, npc_id)
);

CREATE TABLE IF NOT EXISTS npc_events (
    event_id      BIGSERIAL PRIMARY KEY,
    world_id      TEXT NOT NULL REFERENCES worlds(world_id) ON DELETE CASCADE,
    npc_id        TEXT NOT NULL,
    target_npc_id TEXT,
    action        TEXT NOT NULL,   -- eat | sleep | chat | trade | workout | attack | disturb | stimulus
    location      TEXT,
    value         DOUBLE PRECISION,
    payload_json  JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_npc_events_world_ts
    ON npc_events (world_id, created_at DESC);
