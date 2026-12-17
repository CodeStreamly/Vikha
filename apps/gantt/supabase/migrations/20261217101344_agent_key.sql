-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The key an agent connects to the copy's MCP entry with, kept as its SHA-256 in hex only: the key is shown once,
-- when the command `agent-key` issues it, and a new one replaces it. One row for the copy, like night_updates.
-- A new table only; the way back is DROP TABLE agent_key, after which no agent connects until a key is issued again.

CREATE TABLE agent_key (
    id         smallint    PRIMARY KEY CHECK (id = 1),
    digest     text        NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
    updated_at timestamptz NOT NULL DEFAULT now()
);
