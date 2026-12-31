-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A currency nobody gave a planning rate for gets the official one of the day it is first used, and keeps it (#791).
-- Touches finance; no row is changed or deleted.
-- - finance.rate_sources: whose each rate taken so is and of which day. A rate there already was given by the
--   workspace's payments file, so it has no entry: the default says that of every row.
-- - finance.since may be null: a workspace whose only money is what it buys keeps rates before it has a payment.
-- Adding a column with a constant default and dropping NOT NULL rewrite nothing; the check scans the table under the
-- ACCESS EXCLUSIVE lock ALTER TABLE holds until this migration's transaction ends (PostgreSQL 17): one row a workspace.
-- The way back: supabase/rollbacks/ under the same name; it stops while anything of this is in use.

alter table finance
    add column rate_sources jsonb not null default '{}',
    add constraint finance_rate_sources_check check (jsonb_typeof(rate_sources) = 'object'),
    alter column since drop not null;

comment on column finance.rates is
    'The planning rates, by currency: dollars for one unit. Given by the first payments file, or taken when a currency is first used.';
comment on column finance.rate_sources is
    'Whose each rate taken from a source of rates is, by currency: {"PLN": {"name": "National Bank of Ukraine", "day": "2026-12-30"}}; a rate the payments file gave has no entry.';
comment on column finance.since is
    'When the workspace got its first payments, in the team''s time zone; null while it has none and only its rates are kept.';
