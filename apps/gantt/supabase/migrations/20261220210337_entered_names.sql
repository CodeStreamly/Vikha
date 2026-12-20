-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The names a copy on its own machine was entered by (#379): each name a person of its own, known by its own address,
-- with a workspace of its own; the sign-in page lists them in any browser. The copy's, not a workspace's: no
-- workspace_id, as copy_marks. A name is one person whatever its case or spacing (`name_key`); the first spelling
-- entered is the one shown. The address is derived from the name, unique, except that the first name entered into a
-- copy whose workspace an older version made for `owner@vikha.localhost` keeps that address, so its workspace stays
-- its. A new table only, empty: nothing else is touched. The way back drops it, refusing while it holds a name.

create table entered_names (
    id         uuid        primary key default gen_random_uuid(),
    name_key   text        not null unique,
    name       text        not null check (name <> ''),
    email      text        not null unique check (email = lower(email)),
    created_at timestamptz not null default now()
);
comment on table entered_names is 'One name a person entered this copy by on its own machine, and the address that name is known by.';

alter table entered_names enable row level security;
