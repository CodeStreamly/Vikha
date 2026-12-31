-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The tasks a workspace pulled from its tracker are kept in the database beside the folder they are pulled into (#235):
-- on a hosted server that folder goes with the machine. Two new tables, no row of any other touched:
-- - tracker_pulls: one row a workspace, the number of its last pull that changed the tasks and what that pull left;
--   how the last pull went stands in small columns of its own, since most pulls change nothing or fail, and none of
--   those is a reason for another server to take the tasks again;
-- - tracker_tasks: one row a task, as the tracker sent it, with the number of the pull that brought it.
-- The first start after the update puts each folder in; the folders stay, so the release before reads them as it did.
-- A body is JSON the app packed by gzip already, so its storage is external: out of the row when it is long, and never
-- compressed again (PostgreSQL 17: 65.2.1). The state is text and not jsonb: it is read whole and never searched, and
-- jsonb refuses a \u0000 a tracker may hold in a name (PostgreSQL 17: 8.14).
-- Each foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces, which lets reads through, until this migration's
-- transaction ends; the checks are made with their tables, empty, so none scans a row. Both go with their workspace.
-- Row level security is on with no policy, which refuses every role but the owner of the tables, the app's role. The
-- way back is supabase/rollbacks/ under the same name.

create table tracker_pulls (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null unique references workspaces (id) on delete cascade,
    pull         integer     not null default 0 check (pull >= 0),
    state        text,
    as_of        text        not null default '',
    is_part      boolean     not null default false,
    failure      text,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    constraint tracker_pulls_state_of_a_pull check ((pull = 0) = (state is null))
);
comment on table tracker_pulls is
    'The pulls of a workspace''s tasks from its tracker: the last that changed them, and how the last of all went.';
comment on column tracker_pulls.pull is
    'The number of the last pull that changed the tasks; 0 while none did.';
comment on column tracker_pulls.state is
    'What that pull left beside the tasks, in JSON: what it read, and when each task last changed; null while none did.';
comment on column tracker_pulls.as_of is
    'When the last pull that was done was, in the team''s time zone, whether or not it changed the tasks; empty before it.';
comment on column tracker_pulls.is_part is
    'Whether that pull read only a part of the projects chosen.';
comment on column tracker_pulls.failure is
    'Why the pulls since then failed, a word of the app''s own list; null when none did.';

create table tracker_tasks (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    task_key     text        not null,
    pull         integer     not null check (pull > 0),
    body         bytea       storage external not null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, task_key)
);
comment on table tracker_tasks is
    'A task of a workspace''s tracker as the tracker sent it, JSON packed by gzip, and the number of the pull that brought it.';

alter table tracker_pulls enable row level security;
alter table tracker_tasks enable row level security;
