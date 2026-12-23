-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The projects a workspace knows (#129): until now a project's id was made from its name on every read, so a rename in
-- the tracker made another project and left its payments behind. One row keeps the id a project was first seen under,
-- its name now, the ids its sources give it, which stay through a rename, and the names it had.
-- A new table only: no row is added and no other table is touched. The server fills it when it reads the tasks after
-- their next pull, giving each project the id its name makes today, so what is kept under that id stays on it.
-- Its foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces until this transaction ends (PostgreSQL 17: CREATE
-- TABLE). The unique key serves the reads by workspace and the upsert.
-- The way back is supabase/rollbacks/ under the same name.

create table projects (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    project      text        not null check (project ~ '^[a-z0-9]+$'),
    name         text        not null check (name <> ''),
    sources      jsonb       not null default '[]' check (jsonb_typeof(sources) = 'array'),
    former_names jsonb       not null default '[]' check (jsonb_typeof(former_names) = 'array'),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, project)
);
comment on table projects is 'One project of a workspace: its id on the chart, its name now, its sources and the names it had.';
comment on column projects.project is 'The project''s id on the chart, which payments, procurements and access name.';
comment on column projects.sources is 'What the task sources call it: each source''s own id, which stays through a rename, and its name when last read.';
comment on column projects.former_names is 'The names it had, each with the day it stopped, or null when it was never the project''s own.';

alter table projects enable row level security;
