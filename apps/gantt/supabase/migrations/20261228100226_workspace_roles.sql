-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The roles a workspace keeps: the ready ones it changed and those of its own, each with the kinds of data ticked in
-- it, what is done with each and whose records it reaches. A workspace with no row here has the ready roles as they
-- come with Vikha.
-- A new table only; no row is added and no member is touched. Its foreign key takes a SHARE ROW EXCLUSIVE lock on
-- workspaces until this file's transaction ends (PostgreSQL 17: CREATE TABLE). The way back is supabase/rollbacks/
-- under the same name, which refuses while a role is kept.

create table workspace_roles (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    key          text        not null check (char_length(key) between 1 and 64 and key <> 'owner'),
    name         text        check (char_length(name) between 1 and 200),
    can          jsonb       not null default '{}'::jsonb check (jsonb_typeof(can) = 'object'),
    is_client    boolean     not null default false,
    made_from    text        check (char_length(made_from) between 1 and 64),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, key)
);
comment on table workspace_roles is 'One role a workspace changed or made: what whoever has it may do, by the kind of data.';
comment on column workspace_roles.key is 'The role''s id, which its members name: a ready role''s word, or that of a role of the workspace''s own. The owner is no role.';
comment on column workspace_roles.name is 'What the workspace calls the role; null for a ready one, named in the reader''s language.';
comment on column workspace_roles.can is 'By the kind of data: what is done with it (do) and whose records it reaches (whose). A kind not named is closed.';
comment on column workspace_roles.is_client is 'Whether the role is a client''s, which opens only what can be opened to a client.';
comment on column workspace_roles.made_from is 'The key of the role it was copied from; null for one made or changed by itself.';

alter table workspace_roles enable row level security;
