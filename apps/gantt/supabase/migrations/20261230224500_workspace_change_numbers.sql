-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Every change of a workspace gets the next number, so that a server knows, by one small question at a read, that
-- another server over the same database saved something since it drew the plan, and draws it again; a notification
-- alone does not do, since one told while a server slept, or not heard of yet, leaves it showing what was before.
-- One new table, workspace_changes, one row a workspace; no row of any other touched.
-- - The number goes up in the transaction that makes the change and tells of it, so it is seen with the change or not
--   at all, and a change undone leaves it as it was.
-- - The row of each workspace there is comes with the table. A row made by the first change instead would have its
--   foreign key checked then, waiting for whoever holds the workspace's row, who may wait for that change in turn; a
--   workspace made later gets its row by its first change, which has written a row of the workspace's before.
-- The foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces, which lets reads through and has writes wait, until
-- this migration's transaction ends (PostgreSQL 17: CREATE TABLE); the rows put in are one a workspace. The row goes
-- with its workspace. Row level security is on with no policy, which refuses every role but the owner of the table, the
-- app's role. The way back is supabase/rollbacks/ under the same name.

create table workspace_changes (
    id            uuid        primary key default gen_random_uuid(),
    workspace_id  uuid        not null unique references workspaces (id) on delete cascade,
    change_number bigint      not null default 0 check (change_number >= 0),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz
);
comment on table workspace_changes is
    'How many changes of what its pages show were made in a workspace: a server draws the plan again once it grew.';
comment on column workspace_changes.change_number is
    'The number of the last change; it goes up in the transaction of each, and is 0 while none was made.';

alter table workspace_changes enable row level security;

insert into workspace_changes (workspace_id) select id from workspaces;
