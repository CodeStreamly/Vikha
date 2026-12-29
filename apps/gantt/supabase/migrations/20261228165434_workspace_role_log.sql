-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The history of a workspace's roles: one row per role made, changed, brought back or removed, append only, with the
-- role as it was before and who had one that was removed, so that it can be brought back by hand.
-- A new table only; no row is added and nothing else is touched. Its foreign key takes a SHARE ROW EXCLUSIVE lock on
-- workspaces until this file's transaction ends (PostgreSQL 17: CREATE TABLE). The way back is supabase/rollbacks/
-- under the same name, which refuses while a line is kept.

create table workspace_role_log (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    role         text        not null check (char_length(role) between 1 and 64),
    by_person    text        not null check (char_length(by_person) between 1 and 320),
    agent        text        check (agent <> ''),
    action       text        not null check (action in ('role.add', 'role.edit', 'role.back', 'role.remove')),
    summary      text        not null check (char_length(summary) between 1 and 4000),
    comment      text        not null default '' check (char_length(comment) <= 2000),
    role_before  jsonb       check (jsonb_typeof(role_before) = 'object'),
    moved_to     text        check (char_length(moved_to) between 1 and 64),
    holders      jsonb       check (jsonb_typeof(holders) = 'array'),
    created_at   timestamptz not null default now(),
    constraint workspace_role_log_before_known check ((role_before is null) = (action = 'role.add')),
    constraint workspace_role_log_removal_told check (
        (holders is not null) = (action = 'role.remove') and (moved_to is null or action = 'role.remove')
    )
);
comment on table workspace_role_log is 'One change of a role of a workspace: who made it, when, what it changed and why.';
comment on column workspace_role_log.role is 'The role''s id, as workspace_roles.key.';
comment on column workspace_role_log.agent is 'The agent that made the change for by_person; null when that person did.';
comment on column workspace_role_log.role_before is 'The role as it was before this line, as JSON; null on the line that made it.';
comment on column workspace_role_log.moved_to is 'The id of the role that those who had a removed one got; null when nobody had it, and on any other line.';
comment on column workspace_role_log.holders is 'The addresses of those who had a removed role, as JSON; null on any other line.';

create index workspace_role_log_workspace on workspace_role_log (workspace_id, created_at);

alter table workspace_role_log enable row level security;
