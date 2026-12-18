-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The history of a workspace's settings (#294): one row per change saved from the workspace's settings window (its
-- name, tracker, calendar, time zone, AI and automations), saying who made it, what it changed and why, the way
-- payment_log does for a payment. The settings themselves stay in workspaces; a row here is never changed.
-- A new table only; no row is added and nothing else is touched. Its foreign key takes a SHARE ROW EXCLUSIVE lock on
-- workspaces for the moment of this file (PostgreSQL 17: CREATE TABLE). The way back is drop table workspace_log,
-- which loses the history; its rollback refuses while a row is kept.

create table workspace_log (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    by_person    text        not null check (char_length(by_person) between 1 and 320),
    action       text        not null check (action = 'workspace.edit'),
    summary      text        not null check (char_length(summary) between 1 and 2000),
    comment      text        not null default '' check (char_length(comment) <= 2000),
    created_at   timestamptz not null default now()
);
comment on table workspace_log is 'One change to a workspace''s settings: who made it, what it changed and why.';

create index workspace_log_workspace on workspace_log (workspace_id, created_at);

alter table workspace_log enable row level security;
