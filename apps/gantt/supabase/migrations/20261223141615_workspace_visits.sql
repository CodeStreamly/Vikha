-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The day each person last came into each of their workspaces is kept (#388), so the start page says when they last
-- signed in there. One new table, one row a person in a workspace, by the address they sign in with; a person who never
-- came in has none. Somebody who came in before this migration has none either, until they next come in.
-- No row is added and nothing kept is read or changed. The foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces,
-- which lets reads through, until this migration's transaction ends; the table is empty, so there is nothing to check. A
-- row goes with its workspace (on delete cascade); the primary key begins with the workspace, so it serves that and every
-- read. Row level security is on with no policy, which refuses every role but the owner of the table, the app's role.
-- The way back (rollbacks/) stops while any day is kept.

create table workspace_visits (
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    email        text        not null check (email <> '' and email = lower(email)),
    last_on      date        not null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    primary key (workspace_id, email)
);
comment on table workspace_visits is 'The day one person last came into one workspace.';
comment on column workspace_visits.email is 'The address they sign in with, in lower case; a name''s own address on a local copy.';
comment on column workspace_visits.last_on is 'The day, in the workspace''s time zone.';

alter table workspace_visits enable row level security;
