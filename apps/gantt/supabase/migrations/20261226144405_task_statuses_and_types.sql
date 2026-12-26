-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A workspace keeps its own task statuses and types (#241): it adds, renames and removes them, so they are its rows and
-- no longer words of the code. Three new tables:
-- - task_statuses: one row a status, with what it means;
-- - task_types: one row a type, with the level it stands on;
-- - task_type_statuses: one row a status a type goes through, for a type that does not go through every one.
-- Every workspace gets the six statuses and five types Vikha always had, unnamed; a workspace made later gets them from
-- the app as it is made. From then on they are its own like any other: a removed one never comes back.
-- Nothing kept is changed. Each foreign key to workspaces takes a SHARE ROW EXCLUSIVE lock on it, which lets reads
-- through, until this migration's transaction ends. All three go with their workspace (on delete cascade). The unique
-- key on the workspace and the id lets a foreign key name both, so a type never goes through a status of another
-- workspace, and a task will name its status and its type the same way. A status still named by a type cannot be
-- deleted (no action): the app takes it off the types first. A name is once in its list as
-- it is written, compared byte by byte; that two names also differ by more than their letters' case is the app's rule,
-- asked under a lock on the workspace's lists, since which letters are one depends on the database's locale. Row level
-- security is on with no policy, which refuses every role but the owner of the tables, the app's role. The way back
-- (rollbacks/) stops while a workspace changed its lists.

create table task_statuses (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    position     integer     not null check (position >= 0),
    word         text        check (word <> ''),
    name         text        check (btrim(name) <> ''),
    means        text        not null check (
        means in ('backlog', 'todo', 'progress', 'review', 'waiting', 'blocked', 'done', 'canceled')
    ),
    is_example   boolean     not null default false,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, id),
    unique (workspace_id, position),
    unique (workspace_id, word),
    unique (workspace_id, name),
    constraint task_statuses_called_somehow check (word is not null or name is not null)
);
comment on table task_statuses is 'One status the tasks of a workspace stand in.';
comment on column task_statuses.position is 'Its place among the workspace''s statuses that mean the same.';
comment on column task_statuses.word is
    'The word a status the workspace started with is known by; null for one it added.';
comment on column task_statuses.name is
    'What the workspace calls it; null for one it never renamed, which the page names in its reader''s language.';
comment on column task_statuses.means is 'What it means to the rules, whatever it is called.';
comment on column task_statuses.is_example is
    'Whether the example the workspace started from added it and nobody changed it since: it goes with the example.';

create table task_types (
    id                 uuid        primary key default gen_random_uuid(),
    workspace_id       uuid        not null references workspaces (id) on delete cascade,
    position           integer     not null check (position >= 0),
    word               text        check (word <> ''),
    name               text        check (btrim(name) <> ''),
    level              text        not null check (level in ('over', 'task', 'sub')),
    takes_every_status boolean     not null,
    is_example         boolean     not null default false,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz,
    unique (workspace_id, id),
    unique (workspace_id, position),
    unique (workspace_id, word),
    unique (workspace_id, name),
    constraint task_types_called_somehow check (word is not null or name is not null)
);
comment on table task_types is 'One type the tasks of a workspace are of.';
comment on column task_types.position is 'Its place among the workspace''s types of its level.';
comment on column task_types.word is 'The word a type the workspace started with is known by; null for one it added.';
comment on column task_types.name is
    'What the workspace calls it; null for one it never renamed, which the page names in its reader''s language.';
comment on column task_types.level is 'Where it stands: over the tasks, a task, or under a task.';
comment on column task_types.takes_every_status is
    'Whether its tasks go through every status of the workspace; when not, through those of task_type_statuses.';
comment on column task_types.is_example is
    'Whether the example the workspace started from added it and nobody changed it since: it goes with the example.';

create table task_type_statuses (
    id             uuid        primary key default gen_random_uuid(),
    workspace_id   uuid        not null references workspaces (id) on delete cascade,
    task_type_id   uuid        not null,
    task_status_id uuid        not null,
    created_at     timestamptz not null default now(),
    unique (workspace_id, task_type_id, task_status_id),
    foreign key (workspace_id, task_type_id) references task_types (workspace_id, id) on delete cascade,
    foreign key (workspace_id, task_status_id) references task_statuses (workspace_id, id)
);
comment on table task_type_statuses is 'One status the tasks of a type go through, for a type that does not take every one.';
create index task_type_statuses_by_status on task_type_statuses (workspace_id, task_status_id);

alter table task_statuses enable row level security;
alter table task_types enable row level security;
alter table task_type_statuses enable row level security;

insert into task_statuses (workspace_id, position, word, means)
select workspaces.id, usual.position, usual.word, usual.word
from workspaces
cross join (
    values (0, 'todo'), (1, 'progress'), (2, 'review'), (3, 'blocked'), (4, 'done'), (5, 'canceled')
) as usual (position, word);

insert into task_types (workspace_id, position, word, level, takes_every_status)
select workspaces.id, usual.position, usual.word, usual.level, true
from workspaces
cross join (
    values (0, 'epic', 'over'), (1, 'story', 'task'), (2, 'task', 'task'), (3, 'bug', 'task'), (4, 'subtask', 'sub')
) as usual (position, word, level);
