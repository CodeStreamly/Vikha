-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The copy's update channel (#374): Stable follows the released versions, Edge every build of the main line. One
-- row (update_channels) for the copy, like night_updates: the channel is the copy's, never a workspace's. It keeps
-- who chose it and when; before anyone chose, there is no row and the copy follows Stable.
-- A night update may now bring an edge build, published as edge-<short commit>, so night_updates' version check also
-- takes that tag. The check is dropped and added again under its name on its table, in the one transaction every
-- migration runs in: it widens, every row kept already holds (a release's version), and the one-row table is
-- scanned under the ACCESS EXCLUSIVE lock held until the commit (PostgreSQL 17: ALTER TABLE, ADD table_constraint).
-- Row level security is on for the new table, as for every table in public: the app's role owns it and is not held
-- by policies; no other role is granted anything on it.
-- The way back (rollbacks/): the table dropped, the check narrowed again; it stops while a choice is kept or a night
-- update of an edge build is recorded, naming it.

create table update_channels (
    id         smallint    primary key check (id = 1),
    channel    text        not null check (channel in ('stable', 'edge')),
    chosen_by  text        not null check (length(chosen_by) between 1 and 320),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table update_channels is
    'The copy''s update channel: one row, the last choice, who made it (chosen_by) and when (updated_at).';

alter table update_channels enable row level security;

alter table night_updates drop constraint night_updates_version_check;
alter table night_updates add constraint night_updates_version_check
    check (version ~ '^([0-9]+\.[0-9]+\.[0-9]+|edge-[0-9a-f]{7,40})$');
