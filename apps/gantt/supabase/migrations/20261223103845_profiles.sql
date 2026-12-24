-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- What a person is known by in one workspace is kept (#393, #434): the name and the photo they chose, which neither
-- their account nor the tracker is told of, and their account's photo until they choose. One new table, one row a person at most, by the address they sign in with:
-- - name: null until they chose one.
-- - picture_choice: whose photo is shown. 'account': they never chose, or went back to their account's; 'none': they
--   took it away; 'own': the one kept in this row, already cut to its visible square.
-- - account_picture: the address of their account's photo, as of the last time they came in; null when it has none.
-- No row is added and nothing kept is read or changed. The foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces,
-- which lets reads through, until this migration's transaction ends; the table is empty, so there is nothing to check. A
-- row goes with its workspace (on delete cascade); the primary key begins with the workspace, so it serves that and every
-- read. Row level security is on with no policy, which refuses every role but the owner of the table, the app's role.
-- The way back (rollbacks/) stops while anybody chose anything; an account's photo is told again at the next sign-in.

create table profiles (
    workspace_id    uuid        not null references workspaces (id) on delete cascade,
    email           text        not null check (email <> '' and email = lower(email)),
    name            text        check (name <> ''),
    picture_choice  text        not null default 'account' check (picture_choice in ('account', 'none', 'own')),
    picture         bytea       check (octet_length(picture) between 1 and 1048576),
    picture_type    text        check (picture_type in ('image/png', 'image/jpeg', 'image/webp')),
    picture_version text        check (picture_version <> ''),
    account_picture text        check (account_picture like 'https://%' and length(account_picture) <= 2048),
    created_at      timestamptz not null default now(),
    updated_at      timestamptz,
    primary key (workspace_id, email),
    constraint profiles_own_picture check (
        num_nonnulls(picture, picture_type, picture_version) = case when picture_choice = 'own' then 3 else 0 end
    )
);
comment on table profiles is
    'What one person is known by in one workspace: their name and photo, as their teammates see them.';
comment on column profiles.email is 'The address they sign in with, in lower case.';
comment on column profiles.name is 'The name they chose; null until they chose one, their name on the team is shown then.';
comment on column profiles.picture_choice is
    'account: never chosen, or their account''s again; none: taken away; own: the photo of this row.';
comment on column profiles.account_picture is
    'The address of their account''s photo when they last came in, shown while picture_choice is account.';
comment on column profiles.picture_version is 'The start of the photo''s SHA-256, which its address carries.';

alter table profiles enable row level security;
