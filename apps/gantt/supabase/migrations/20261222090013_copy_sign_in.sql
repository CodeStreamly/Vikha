-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A copy signs in with an OAuth client of its own (#237), so it keeps the client and the sessions it gives. Three new
-- tables, all the copy's and not a workspace's (no workspace_id, as entered_names):
-- * copy_sign_in: the client, one row; its secret only sealed with the copy's key, which is never in the database.
--   audience is the company (the provider's `hd`) whose accounts alone may sign in, null for any account.
-- * sign_in_accounts: which account an address belongs to. The provider's `sub` is the person and never changes hands;
--   an address may, so it stays with the first account that came with it. Nothing else in a copy keeps a `sub` (owners
--   and members are known by their address), and signing out deletes the session, so it needs a row of its own.
-- * sign_in_sessions: who is signed in. Only the token's SHA-256 is kept, so a dump opens no session.
-- Nothing kept is read or changed. Creating a table locks only the table made, and every migration runs in one
-- transaction. The sessions are part of their account and go with it (on delete cascade), so the referencing column is
-- indexed; expired ones are found by their moment.
-- Row level security is on with no policy, which refuses every role but the owner of the tables, the app's role; no
-- other role is granted anything. The way back (rollbacks/) stops while a client or an account is kept.

create table copy_sign_in (
    id            smallint    primary key check (id = 1),
    client_id     text        not null check (client_id <> ''),
    sealed_secret text        not null check (sealed_secret ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
    audience      text        check (audience = lower(audience) and audience <> ''),
    set_by        text        not null check (length(set_by) between 1 and 320),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

comment on table copy_sign_in is
    'The copy''s own sign-in client: one row, its secret sealed, the company whose accounts alone may sign in (null: any), who set it and when.';

alter table copy_sign_in enable row level security;

create table sign_in_accounts (
    id         uuid        primary key default gen_random_uuid(),
    sub        text        not null unique check (sub <> ''),
    email      text        not null unique check (email = lower(email) and email <> ''),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table sign_in_accounts is
    'One account that signed in to the copy: the provider''s sub, and the address only that account may come with.';

alter table sign_in_accounts enable row level security;

create table sign_in_sessions (
    id         uuid        primary key default gen_random_uuid(),
    token_hash text        not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
    sub        text        not null references sign_in_accounts (sub) on delete cascade,
    email      text        not null check (email <> ''),
    name       text        not null,
    photo      text,
    hd         text,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
);

create index sign_in_sessions_sub on sign_in_sessions (sub);
create index sign_in_sessions_expires_at on sign_in_sessions (expires_at);

comment on table sign_in_sessions is
    'One browser signed in to the copy: the SHA-256 of its token, the person as the provider named them, when it ends unless used.';

alter table sign_in_sessions enable row level security;
