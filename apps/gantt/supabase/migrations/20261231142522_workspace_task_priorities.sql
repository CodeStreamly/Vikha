-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A workspace keeps its own task priorities, and a project may work with some of them only: until now there were three,
-- words of the code. Two new tables:
-- - task_priorities: one row a priority, in the workspace's own order. A workspace with no row works with the three
--   Vikha always had, so none is made here; its whole list is written with its first change.
-- - project_priorities: one row a priority a project works with. A project with no row works with all of them.
-- And one check of tasks: tasks.priority holds the id a priority is known by, the word of a starting one or the id of
-- its row, so a word is no longer refused for being none of the three. The app keeps it one that is there, under the
-- lock of the workspace's lists, which a task's save shares; there is no foreign key, since a workspace that changed
-- nothing has no row to name. No row is changed, a task's least of all.
-- The foreign keys take a SHARE ROW EXCLUSIVE lock on workspaces and on projects, which lets reads through; the check
-- scans tasks under an ACCESS EXCLUSIVE lock, which does not, until this migration's transaction ends (PostgreSQL 17:
-- CREATE TABLE, ALTER TABLE). Every row passes the new check, which asks less than the old one.
-- The places change together in one statement, so their unique key is checked at its end (DEFERRABLE INITIALLY
-- IMMEDIATE). Row level security is on with no policy, which refuses every role but the owner of the tables, the app's
-- role. The way back is supabase/rollbacks/ under the same name; it stops while a workspace keeps a list of its own.

create table task_priorities (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    position     integer     not null check (position >= 0),
    word         text        check (word <> ''),
    name         text        check (btrim(name) <> ''),
    color        text        not null check (color in ('red', 'amber', 'green', 'blue', 'grey')),
    note         text        check (btrim(note) <> ''),
    is_first     boolean     not null default false,
    is_example   boolean     not null default false,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, position) deferrable initially immediate,
    unique (workspace_id, word),
    unique (workspace_id, name),
    constraint task_priorities_called_somehow check (word is not null or name is not null)
);
comment on table task_priorities is 'One priority the tasks of a workspace may have, once it changed the usual three.';
comment on column task_priorities.position is 'Its place in the workspace''s order, the most urgent first.';
comment on column task_priorities.word is
    'The word a priority the workspace started with is known by; null for one it added.';
comment on column task_priorities.name is
    'What the workspace calls it; null for one it never renamed, which the page names in its reader''s language.';
comment on column task_priorities.note is 'When to choose it, in the workspace''s words; null for none.';
comment on column task_priorities.is_first is 'Whether a new task gets it: one of the workspace''s.';
comment on column task_priorities.is_example is
    'Whether the example the workspace started from added it and nobody changed it since: it goes with the example.';
create unique index task_priorities_one_first on task_priorities (workspace_id) where is_first;

create table project_priorities (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    project      text        not null,
    priority     text        not null check (priority <> ''),
    is_first     boolean     not null,
    note         text        check (btrim(note) <> ''),
    created_at   timestamptz not null default now(),
    unique (workspace_id, project, priority),
    foreign key (workspace_id, project) references projects (workspace_id, project) on delete cascade
);
comment on table project_priorities is
    'One priority the tasks of a project may have, for a project that does not work with every one.';
comment on column project_priorities.priority is
    'The id it is known by: the word of a starting one, else the id of its row in task_priorities.';
comment on column project_priorities.is_first is 'Whether a new task of the project gets it: one of the project''s.';
comment on column project_priorities.note is
    'When to choose it in this project; null where the workspace''s own words are read.';
create unique index project_priorities_one_first on project_priorities (workspace_id, project) where is_first;

alter table task_priorities enable row level security;
alter table project_priorities enable row level security;

alter table tasks
    drop constraint tasks_priority_check,
    add constraint tasks_priority_check check (priority <> '');
comment on column tasks.priority is
    'The id of its priority; null reads as the one a new task of its project gets, and a type over or under the tasks has none.';
