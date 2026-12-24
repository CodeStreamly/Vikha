-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A workspace's owner changes its address, and the old link goes on leading to the workspace until another one takes
-- it (#387). One row per address a workspace had before the one it has now (workspaces.address): which workspace it
-- leads to. The server takes a row out when any workspace takes its address, its own one coming back among them.
-- A new table only; no row is added and nothing kept is read or changed. The foreign key takes a SHARE ROW EXCLUSIVE
-- lock on workspaces, which lets reads through, until this migration's transaction ends; the table is empty, so there
-- is nothing to check. A former address is part of its workspace and goes with it (on delete cascade), so the
-- referencing column is indexed. Row level security is on with no policy, which refuses every role but the owner of the
-- tables, the app's role. The way back (rollbacks/) stops while a former address is kept.

create table workspace_former_addresses (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    address      text        not null unique
                             check (address ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' and address ~ '[a-z]'),
    created_at   timestamptz not null default now()
);

create index workspace_former_addresses_workspace_id on workspace_former_addresses (workspace_id);

comment on table workspace_former_addresses is
    'One address a workspace had before the one it has now, leading to it until a workspace takes that address.';

alter table workspace_former_addresses enable row level security;
