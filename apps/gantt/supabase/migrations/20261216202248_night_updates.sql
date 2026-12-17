-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The last update the copy started by itself at night, so Settings can say «Updated at night to X, at HH:MM» after the
-- app restarts on the new version. One row for the copy, like settings: it is the copy's, not a workspace's.
-- A new table only; the way back is DROP TABLE night_updates, which loses nothing but this line in Settings.

CREATE TABLE night_updates (
    id         smallint    PRIMARY KEY CHECK (id = 1),
    version    text        NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
    started_at text        NOT NULL CHECK (started_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'),
    updated_at timestamptz NOT NULL DEFAULT now()
);
