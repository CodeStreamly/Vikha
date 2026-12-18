-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- What the copy itself remembers across a deleted workspace (#54): one row, kept once the copy has had a workspace.
-- A start drafts a workspace from the environment only while the copy never had one, so a restart or an upgrade
-- after the owner deleted the workspace leaves the copy empty; only a sign-in to the empty copy makes the next one.
-- A new table, and its one row added when the copy already holds a workspace (made before this file); nothing else
-- is touched. The way back is drop table copy_marks, after which a start drafts a workspace again whenever none is
-- kept.

create table copy_marks (
    id                 smallint    primary key default 1 check (id = 1),
    first_workspace_at timestamptz not null default now()
);
comment on table copy_marks is 'One row at most: the copy has had a workspace since then; kept when a workspace is deleted.';

alter table copy_marks enable row level security;

insert into copy_marks (id, first_workspace_at)
select 1, min(created_at) from workspaces having count(*) > 0;
