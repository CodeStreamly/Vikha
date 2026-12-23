-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person is invited into a workspace by a link (#246). One row per link sent: whose address it is for, who sent it,
-- until when it works, when somebody joined with it, when a newer one took its place. Only the SHA-256 of the link's
-- token is kept, so a dump opens no workspace. The role is not here: it stays with the invited member
-- (workspace_members, state invited), so a role changed before they join is the one they join with.
-- A partial unique index allows one open link per address and workspace; it counts only the rows its predicate holds.
-- A new table only; no row is added and nothing kept is read or changed. The foreign key takes a SHARE ROW EXCLUSIVE
-- lock on workspaces, which lets reads through, until this migration's transaction ends; the table is empty, so there
-- is nothing to check. An invitation is part of its workspace and goes with it (on delete cascade), so the referencing
-- column is indexed. Row level security is on with no policy, which refuses every role but the owner of the tables,
-- the app's role. The way back (rollbacks/) stops while an invitation is kept.

create table workspace_invitations (
    id              uuid        primary key default gen_random_uuid(),
    workspace_id    uuid        not null references workspaces (id) on delete cascade,
    token_hash      text        not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
    email           text        not null check (email = lower(email) and char_length(email) between 3 and 320),
    name            text        not null check (char_length(name) between 1 and 200),
    invited_by      text        not null check (char_length(invited_by) between 1 and 320),
    invited_by_name text        not null,
    expires_at      timestamptz not null,
    used_at         timestamptz,
    withdrawn_at    timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz,
    check (used_at is null or withdrawn_at is null)
);

create index workspace_invitations_workspace_id on workspace_invitations (workspace_id);
create unique index workspace_invitations_open_key on workspace_invitations (workspace_id, email)
    where used_at is null and withdrawn_at is null;

comment on table workspace_invitations is
    'One link sent to one address into one workspace: the SHA-256 of its token, who sent it, when it runs out, was used or was replaced.';
comment on column workspace_invitations.name is 'The name typed for the invited person, before they sign in.';
comment on column workspace_invitations.withdrawn_at is 'When a newer invitation of the same address took its place; null for none.';

alter table workspace_invitations enable row level security;
