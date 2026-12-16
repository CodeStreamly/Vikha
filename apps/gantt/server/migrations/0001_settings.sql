-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The viewer's settings, one set for everyone who opens the Gantt (there is no login). The design system owns
-- their meaning and normalizes them (GanttSettings.clamp); the server keeps the document as given.
CREATE TABLE settings (
    id         smallint    PRIMARY KEY CHECK (id = 1),
    value      jsonb       NOT NULL CHECK (jsonb_typeof(value) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now()
);
