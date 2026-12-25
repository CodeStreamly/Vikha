-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The switch of the copy's night updates is kept for the whole copy: night_switches, one row, like update_channels. It
-- was a workspace's shared setting (autoUpdate) read from the copy's first workspace alone, so turned off in another
-- workspace it changed nothing.
-- What the first workspace's settings say goes over: autoUpdate false makes the row, off, chosen_by null, since settings
-- never said who turned it. True or none there makes no row, and no row means on, as before. The copy's first workspace
-- is the one its mark names (copy_marks); a copy that has none gets no row.
-- Only reads settings: the autoUpdate keys in them stay, and nothing reads them any more. Creating a table locks only
-- the table made. Row level security is on with no policy, which refuses every role but the owner of the table, the
-- app's role.
-- The way back (rollbacks/): the switch put back into the first workspace's settings, the table dropped.

create table night_switches (
    id         smallint    primary key check (id = 1),
    is_on      boolean     not null,
    chosen_by  text        check (length(chosen_by) between 1 and 320),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table night_switches is
    'The switch of the copy''s night updates: one row, as last turned (is_on), who turned it (chosen_by) and when (updated_at).';
comment on column night_switches.chosen_by is
    'Who last turned the switch; null for one carried over from the settings, which never said who.';

alter table night_switches enable row level security;

insert into night_switches (id, is_on)
select 1, false
from settings
inner join copy_marks on copy_marks.first_workspace_id = settings.workspace_id
where settings.value -> 'autoUpdate' = 'false'::jsonb;
