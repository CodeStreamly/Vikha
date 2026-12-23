-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A project is renamed in Vikha, gets a code and former names by hand, and any step is put back from its history
-- (#129). Adds one column and one table; no row is changed or deleted.
-- - projects.code: the project's short code, null when it has none. A nullable column with no default needs no rewrite
--   of the table. Two projects of a workspace never have one code; nulls do not clash (PostgreSQL 17: 5.5.3).
-- - project_log: one row per change people made, append only, at its place in the project's history, with what the
--   project was called before it. The unique key on the place keeps two changes from taking one, and serves the reads
--   by workspace and the foreign key.
-- Both keys build their index under a lock on projects that ends with this transaction; a workspace has a few dozen
-- projects. The way back is supabase/rollbacks/ under the same name.

alter table projects add column code text check (char_length(code) between 1 and 10);
alter table projects add constraint projects_workspace_id_code_key unique (workspace_id, code);
comment on column projects.code is 'The project''s short code, unique in its workspace; null when it has none.';

create table project_log (
    id            uuid        primary key default gen_random_uuid(),
    workspace_id  uuid        not null references workspaces (id) on delete cascade,
    project       text        not null,
    position      integer     not null check (position >= 0),
    at            timestamp   not null,
    by_person     text        not null check (by_person <> ''),
    action        text        not null check (action in ('project.edit', 'project.restore')),
    summary       text        not null check (summary <> ''),
    comment       text        not null check (comment <> ''),
    naming_before jsonb       not null check (jsonb_typeof(naming_before) = 'object'),
    created_at    timestamptz not null default now(),
    unique (workspace_id, project, position),
    foreign key (workspace_id, project) references projects (workspace_id, project) on delete cascade
);
comment on table project_log is 'One change of what a project is called, made in Vikha: who, when, why, and what it was called before.';
comment on column project_log.project is 'The project''s id on the chart, as projects.project.';
comment on column project_log.position is 'The line''s place in the project''s history, from 0.';
comment on column project_log.at is 'When, in the team''s time zone, to the minute.';
comment on column project_log.naming_before is 'The name, code and former names the project had before this line, as JSON.';

alter table project_log enable row level security;
