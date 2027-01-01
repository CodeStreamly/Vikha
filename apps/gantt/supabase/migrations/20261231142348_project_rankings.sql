-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- What the page that ranks a workspace's projects said when it was last read is kept in the database (VH-840): only the
-- server that pulled the tasks knew it, so another one, or the same one started again, drew the projects by name.
-- One new table, no row of any other touched: one row a workspace, of the page it reads now. It is empty until the next
-- pull reads the page.
-- The foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces, which lets reads through, until this migration's
-- transaction ends (PostgreSQL 17: ALTER TABLE, Explicit Locking); the table is made empty, so nothing is scanned. A row
-- goes with its workspace. The ranking is JSON as text, its keys in order, so two readings are compared as they are
-- kept: jsonb would refuse a name with a character it cannot hold (PostgreSQL 17: 8.14).
-- Row level security is on with no policy, which refuses every role but the owner of the table, the app's role. The way
-- back is supabase/rollbacks/ under the same name.

create table project_rankings (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null unique references workspaces (id) on delete cascade,
    page         text        not null,
    ranking      text        not null,
    read_moment  timestamptz not null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz
);
comment on table project_rankings is
    'The order a page gave the projects of a workspace when any server last read it: one row a workspace.';
comment on column project_rankings.page is
    'The address of the page; what another page said is not read.';
comment on column project_rankings.ranking is
    'Project name to priority, 10 first, as JSON with its keys in order.';
comment on column project_rankings.read_moment is
    'When the page was read for it; a reading older than that is not kept.';

alter table project_rankings enable row level security;
