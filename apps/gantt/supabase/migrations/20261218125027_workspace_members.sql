-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Who is in a workspace with which rights (#11): one row per person and workspace, by their sign-in email, kept for a
-- person whose role or rights were set, who was invited or who left. A person of the team without a row is a member
-- (the owner's decision in #11); the owner stays where #54 keeps it, in the workspace's settings, so the owner has no
-- row here. The role is a template of rights (the design system's GanttAccess.ROLES); `access` holds the areas and
-- projects changed by hand over it. Each row says who changed it last and why.
-- A new table only; no row is added and nothing else is touched. Adding the foreign key takes a SHARE ROW EXCLUSIVE
-- lock on workspaces for the moment of this file. The way back is drop table workspace_members.

create table workspace_members (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    email        text        not null check (email = lower(email) and char_length(email) between 3 and 320),
    person       text        check (person is null or char_length(person) between 1 and 200),
    role         text        not null check (role in ('manager', 'member', 'finance', 'client')),
    access       jsonb       not null default '{}' check (jsonb_typeof(access) = 'object'),
    state        text        not null default 'active' check (state in ('invited', 'active', 'left')),
    invited_at   timestamptz,
    joined_at    timestamptz,
    left_at      timestamptz,
    changed_by   text,
    change_note  text        not null default '',
    created_at   timestamptz not null default now(),
    updated_at   timestamptz
);
comment on table workspace_members is 'One person in one workspace whose role or rights were set, who was invited or who left.';
comment on column workspace_members.person is 'The person of the team this is, by their id there; null for one not on the team.';
comment on column workspace_members.access is 'The areas and projects changed by hand over the role: {"areas": {...}, "projects": "all" | [...]}.';

create unique index workspace_members_email_key on workspace_members (workspace_id, email);

alter table workspace_members enable row level security;
