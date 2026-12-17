-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Procurements and referral fees (the design system's «Procurements»; GanttApp onCostSave): kept here, each change with
-- its author and a comment. A deleted procurement leaves its log (cost_log has no foreign key to costs).
-- Money never goes into git: only this schema does.

CREATE TABLE costs (
    id          text           PRIMARY KEY CHECK (id ~ '^CO-[0-9]{3,}$'),
    kind        text           NOT NULL CHECK (kind IN ('tool', 'contractor', 'other', 'fee')),
    title       text           NOT NULL CHECK (title <> ''),
    vendor      text           NOT NULL DEFAULT '',
    project     text,          -- the chart's project id; NULL: shared by the company
    amount      numeric(14, 2) NOT NULL CHECK (amount >= 0),
    currency    text           NOT NULL,
    billing     text           NOT NULL CHECK (billing IN ('month', 'year', 'once')),
    from_day    date           NOT NULL,
    to_day      date           CHECK (to_day IS NULL OR to_day >= from_day),
    seats       integer        CHECK (seats IS NULL OR seats >= 1),
    owner       text,
    note        text           NOT NULL DEFAULT '',
    rate        numeric(18, 8) CHECK (rate > 0),       -- USD per one unit, a one-off in another currency
    rate_source text           CHECK (rate_source IN ('nbu', 'manual')),
    CHECK (kind <> 'fee' OR billing = 'once')
);

-- A fee's client payments: what it was paid for (its cost goes to their projects by the money each brought).
CREATE TABLE cost_payments (
    cost_id    text    NOT NULL REFERENCES costs (id) ON DELETE CASCADE,
    position   integer NOT NULL,
    payment_id text    NOT NULL REFERENCES payments (id),
    PRIMARY KEY (cost_id, position)
);

CREATE TABLE cost_log (
    id        bigint    GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cost_id   text      NOT NULL,
    at        timestamp NOT NULL,  -- in the team's time zone, as the page shows it
    by_person text      NOT NULL,
    action    text      NOT NULL CHECK (action IN ('cost.add', 'cost.edit', 'cost.delete')),
    summary   text      NOT NULL CHECK (summary <> ''),
    comment   text      NOT NULL CHECK (comment <> '')
);
CREATE INDEX cost_log_cost ON cost_log (cost_id, at);
