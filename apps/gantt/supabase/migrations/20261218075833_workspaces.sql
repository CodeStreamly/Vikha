-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A workspace and its settings (#5): what it connects to (the task tracker's site and project, its fields and
-- statuses, the priorities page, the time off calendar) and its team, as a JSON object the server validates, and the
-- tokens it holds, encrypted by the server (AES-256-GCM, with the copy's key, which never enters the database).
-- Moved here from the copy's environment and team file on the first start after this migration; a value set in the
-- environment still wins. A copy holds one workspace today; #11 brings more, and each table with a workspace's data
-- then names it.
-- A new table only; the way back is drop table workspaces, after which the copy reads its environment and team file
-- again as before.

create table workspaces (
    id         uuid        primary key default gen_random_uuid(),
    name       text        not null check (char_length(name) between 1 and 200),
    settings   jsonb       not null default '{}' check (jsonb_typeof(settings) = 'object'),
    secrets    text,
    created_at timestamptz not null default now(),
    updated_at timestamptz
);
comment on table workspaces is 'One row is a workspace: its settings and its tokens, encrypted with the copy''s key.';
comment on column workspaces.secrets is 'The tokens as one encrypted JSON object (AES-256-GCM: iv, tag, text); null when none.';

alter table workspaces enable row level security;
