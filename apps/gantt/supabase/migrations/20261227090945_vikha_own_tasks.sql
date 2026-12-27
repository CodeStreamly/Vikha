-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The tasks of a project made in Vikha are kept in Vikha (#28). Six new tables, no row of any other touched:
-- - tasks: one row a task, as it is now;
-- - task_keys: every key a task ever had, the present one marked, so an old one still opens it;
-- - task_numbers: the workspace's own prefix and the number its next key takes;
-- - task_links: the key of each task a task blocks, one of a tracker's too, which has no row here;
-- - task_log: one row a field changed, never changed or deleted by itself;
-- - task_comments: what was said on a task, only added to.
-- Each key between them names the workspace too, so a row never points into another one: a task's type, status and
-- project are its workspace's, and one still named by a task cannot be deleted (no action), so the app moves the tasks
-- first. The number is a row and no sequence, since a sequence is never rolled back with a save that is refused
-- (PostgreSQL 17: 9.17). A comment answers only one on its own task.
-- Each foreign key takes a SHARE ROW EXCLUSIVE lock on the table it names (workspaces, projects, task_types,
-- task_statuses), which lets reads through, until this migration's transaction ends. All six go with their workspace.
-- Row level security is on with no policy, which refuses every role but the owner of the tables, the app's role. The way
-- back is supabase/rollbacks/ under the same name; it stops while any task or number was given.

create table tasks (
    id             uuid        primary key default gen_random_uuid(),
    workspace_id   uuid        not null references workspaces (id) on delete cascade,
    project        text        not null,
    task_type_id   uuid        not null,
    task_status_id uuid        not null,
    parent_id      uuid        check (parent_id <> id),
    title          text        not null check (btrim(title) <> ''),
    blocked_note   text        check (blocked_note <> ''),
    assignee       text        check (assignee <> ''),
    answers_for    text        check (answers_for <> ''),
    starts_on      date,
    due_on         date,
    not_before     date,
    not_after      date,
    estimate       numeric     check (estimate >= 0),
    estimated_on   date,
    remaining      numeric     check (remaining >= 0),
    with_ai        boolean     not null default false,
    description    text        check (description <> ''),
    criteria       text[],
    repo           text        check (repo <> ''),
    components     text[],
    agents_off_by  text,
    agents_off_at  timestamp,
    closed_on      date,
    made_by        text        not null,
    made_at        timestamp   not null,
    made_comment   text        check (made_comment <> ''),
    asked_as       uuid,
    changed_at     timestamp   not null,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz,
    unique (workspace_id, id),
    unique (workspace_id, asked_as),
    foreign key (workspace_id, project) references projects (workspace_id, project),
    foreign key (workspace_id, task_type_id) references task_types (workspace_id, id),
    foreign key (workspace_id, task_status_id) references task_statuses (workspace_id, id),
    foreign key (workspace_id, parent_id) references tasks (workspace_id, id),
    constraint tasks_due_after_start check (due_on >= starts_on),
    constraint tasks_latest_after_earliest check (not_after >= not_before),
    constraint tasks_agents_off_known check (agents_off_by is null or agents_off_at is not null)
);
comment on table tasks is 'One task of a project kept in Vikha, as it is now.';
comment on column tasks.project is 'The id on the chart of the project it is of.';
comment on column tasks.parent_id is 'The task it stands under; null for one that stands alone.';
comment on column tasks.blocked_note is 'What blocks it, while its status means blocked; null when nothing is said.';
comment on column tasks.assignee is 'The id on the chart of the person who does it.';
comment on column tasks.answers_for is 'The id on the chart of the person who answers for it.';
comment on column tasks.not_before is 'The earliest day it may start.';
comment on column tasks.not_after is 'The latest day it may finish.';
comment on column tasks.estimate is 'Hours.';
comment on column tasks.estimated_on is
    'The day from which its estimate changes no more: the work started with it, or was given it while going on.';
comment on column tasks.remaining is 'Hours left as somebody said; null while nobody did.';
comment on column tasks.agents_off_by is 'Who said it is not for coding agents; null while nobody did.';
comment on column tasks.agents_off_at is
    'When it was said not to be for coding agents, in the workspace''s time zone; null while it is for them.';
comment on column tasks.closed_on is 'The day its status came to mean finished or cancelled; null while it is open.';
comment on column tasks.made_at is 'When it was made, in the workspace''s time zone.';
comment on column tasks.made_comment is 'What was said as it was made.';
comment on column tasks.asked_as is
    'The id its making was asked with: one asked again finds it here and makes no other; null when none was said.';
comment on column tasks.changed_at is
    'When anything of it last changed or was said on it, in the workspace''s time zone.';
create index tasks_by_project on tasks (workspace_id, project);
create index tasks_by_type on tasks (workspace_id, task_type_id);
create index tasks_by_status on tasks (workspace_id, task_status_id);
create index tasks_by_parent on tasks (workspace_id, parent_id);

create table task_keys (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    task_id      uuid        not null,
    task_key     text        not null check (task_key <> ''),
    is_present   boolean     not null,
    created_at   timestamptz not null default now(),
    unique (workspace_id, task_key),
    foreign key (workspace_id, task_id) references tasks (workspace_id, id) on delete cascade
);
comment on table task_keys is 'One key a task has or had: it opens the task for good.';
comment on column task_keys.is_present is 'Whether it is the key the task is called by now.';
create index task_keys_by_task on task_keys (workspace_id, task_id);
create unique index task_keys_one_present on task_keys (workspace_id, task_id) where is_present;

create table task_numbers (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null unique references workspaces (id) on delete cascade,
    prefix       text        not null check (prefix ~ '^[A-Z]{2,10}$'),
    next_number  integer     not null default 1 check (next_number > 0),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz
);
comment on table task_numbers is 'What the keys of a workspace''s own tasks are made of.';
comment on column task_numbers.prefix is 'The letters before the number, taken with the first task and never changed.';
comment on column task_numbers.next_number is 'The number the next task takes; one given is never given again.';

create table task_links (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    task_id      uuid        not null,
    blocks_key   text        not null check (blocks_key <> ''),
    position     integer     not null check (position >= 0),
    created_at   timestamptz not null default now(),
    unique (workspace_id, task_id, blocks_key),
    foreign key (workspace_id, task_id) references tasks (workspace_id, id) on delete cascade
);
comment on table task_links is 'One task that waits for a task kept in Vikha.';
comment on column task_links.blocks_key is 'The key of the task that waits, kept in Vikha or in a tracker.';
create index task_links_by_blocked on task_links (workspace_id, blocks_key);

create table task_log (
    id            uuid        primary key default gen_random_uuid(),
    place         bigint      generated always as identity,
    workspace_id  uuid        not null references workspaces (id) on delete cascade,
    task_id       uuid        not null,
    field         text        not null check (field <> ''),
    was           jsonb       not null,
    becomes       jsonb       not null,
    was_means     text        check (
        was_means in ('backlog', 'todo', 'progress', 'review', 'waiting', 'blocked', 'done', 'canceled')
    ),
    becomes_means text        check (
        becomes_means in ('backlog', 'todo', 'progress', 'review', 'waiting', 'blocked', 'done', 'canceled')
    ),
    by_person     text        check (by_person <> ''),
    agent         text        check (agent <> ''),
    at            timestamp   not null,
    comment       text        check (comment <> ''),
    created_at    timestamptz not null default now(),
    foreign key (workspace_id, task_id) references tasks (workspace_id, id) on delete cascade,
    constraint task_log_meanings_of_status check (
        (was_means is not null) = (field = 'status') and (becomes_means is not null) = (field = 'status')
    )
);
comment on table task_log is 'One field of a task changed: from what, to what, by whom, when and why.';
comment on column task_log.place is 'Later changes have higher places.';
comment on column task_log.was is 'What it was, as JSON; a status and a type by what they were called that day.';
comment on column task_log.becomes is 'What it became, as JSON.';
comment on column task_log.was_means is 'What the status before meant that day; null on a line of any other field.';
comment on column task_log.becomes_means is 'What the status after meant that day; null on a line of any other field.';
comment on column task_log.by_person is
    'The id on the chart of who changed it; null for one it does not name, who changed the workspace''s lists.';
comment on column task_log.agent is 'The agent that made the change for the person; null when the person did.';
comment on column task_log.at is 'When, in the workspace''s time zone.';
create index task_log_by_task on task_log (workspace_id, task_id, place);

create table task_comments (
    id           uuid        primary key default gen_random_uuid(),
    place        bigint      generated always as identity,
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    task_id      uuid        not null,
    thread_id    uuid        check (thread_id <> id),
    said         text        not null check (btrim(said) <> ''),
    by_person    text        not null,
    agent        text        check (agent <> ''),
    at           timestamp   not null,
    created_at   timestamptz not null default now(),
    unique (workspace_id, task_id, id),
    foreign key (workspace_id, task_id) references tasks (workspace_id, id) on delete cascade,
    foreign key (workspace_id, task_id, thread_id) references task_comments (workspace_id, task_id, id)
);
comment on table task_comments is 'One comment on a task, never changed afterwards.';
comment on column task_comments.place is 'Later comments have higher places.';
comment on column task_comments.thread_id is 'The first comment of the thread it answers in; null when it starts one.';
comment on column task_comments.agent is 'The agent that wrote it for the person; null when the person did.';
comment on column task_comments.at is 'When, in the workspace''s time zone.';
create index task_comments_by_task on task_comments (workspace_id, task_id, place);
create index task_comments_by_thread on task_comments (workspace_id, task_id, thread_id);

alter table tasks enable row level security;
alter table task_keys enable row level security;
alter table task_numbers enable row level security;
alter table task_links enable row level security;
alter table task_log enable row level security;
alter table task_comments enable row level security;
