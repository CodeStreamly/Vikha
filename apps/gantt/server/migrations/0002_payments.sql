-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Payments: our database is the master of amounts and money received (the PO, 3 Dec 2026). Imported once from
-- the PM's payments file; afterwards the page records money received, each change with its author and a comment.
-- Money never goes into git: only this schema does.

CREATE TABLE finance (
    id         smallint      PRIMARY KEY CHECK (id = 1),
    reporting  text          NOT NULL,
    rates      jsonb         NOT NULL CHECK (jsonb_typeof(rates) = 'object'),  -- planning rates to USD
    paid_share numeric(4, 3) NOT NULL CHECK (paid_share > 0 AND paid_share <= 1),
    since      timestamp     NOT NULL  -- when the payments were imported, in the team's time zone
);

CREATE TABLE payments (
    id              text           PRIMARY KEY,
    project         text,          -- the chart's project id; NULL when no Jira project matched at import
    label           text           NOT NULL DEFAULT '',  -- the project or client name it was filed under
    title           text           NOT NULL,
    epic            text,
    task            text,
    amount          numeric(14, 2) NOT NULL CHECK (amount >= 0),
    currency        text           NOT NULL,
    due_by_contract date           NOT NULL,
    terms_days      integer        NOT NULL DEFAULT 0 CHECK (terms_days >= 0),
    trigger         text           NOT NULL DEFAULT 'after' CHECK (trigger IN ('before', 'after'))
);

CREATE TABLE invoices (
    payment_id text           NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
    position   integer        NOT NULL,
    number     text           NOT NULL,
    day        date           NOT NULL,
    amount     numeric(14, 2) NOT NULL,
    PRIMARY KEY (payment_id, position)
);

CREATE TABLE receipts (
    payment_id  text           NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
    position    integer        NOT NULL,
    day         date           NOT NULL,
    amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
    invoice     text,
    rate        numeric(18, 8) CHECK (rate > 0),        -- USD per one unit of the contract currency
    rate_source text           CHECK (rate_source IN ('nbu', 'manual')),
    rate_asked  boolean        NOT NULL DEFAULT false,  -- a rate applies but is not known: the chart asks (noRate)
    PRIMARY KEY (payment_id, position)
);

CREATE TABLE payment_log (
    id         bigint    GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    payment_id text      NOT NULL REFERENCES payments (id) ON DELETE CASCADE,
    at         timestamp NOT NULL,  -- in the team's time zone, as the page shows it
    by_person  text      NOT NULL,
    action     text      NOT NULL CHECK (action IN ('receipt.add', 'receipt.edit', 'receipt.delete')),
    summary    text      NOT NULL CHECK (summary <> ''),
    comment    text      NOT NULL CHECK (comment <> '')
);
CREATE INDEX payment_log_payment ON payment_log (payment_id, at);

-- The NBU's official rates once fetched: hryvnias per one unit. An official rate of a past day never changes.
CREATE TABLE nbu_rates (
    day          date           NOT NULL,
    currency     text           NOT NULL,
    uah_per_unit numeric(18, 8) NOT NULL CHECK (uah_per_unit > 0),
    fetched_at   timestamptz    NOT NULL DEFAULT now(),
    PRIMARY KEY (day, currency)
);
