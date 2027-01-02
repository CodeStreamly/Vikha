-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A link between two tasks is one row with its kind, who made it and when, and stays when it is taken away, so it can be
-- put back. Until now a link was only the key of a task that waits for another (task_links). One new table, filled from
-- task_links, and five new columns on task_log for the lines that tell of a link, null on every line there.
--
-- An end of a link is a task kept in Vikha, by its id, so a task that gets another key keeps its links with nothing
-- written; or the key of a tracker's task, which has no row here. Exactly one of the two, held by a check.
--
-- What becomes of the rows of task_links: each is a link of the kind startAfterEnd from the task that waits to the one
-- that held it, made by nobody known. A key a task of Vikha has or had becomes that task. Three things a link cannot
-- say are settled so:
-- - a task that waited for itself gets no link;
-- - a task said to wait for another twice, by two of its keys, gets one link;
-- - of two tasks said to wait for each other the one made first holds the other, and the other way round gets no link.
-- A longer circle is carried over as it stands. task_links itself keeps every row and is written no more by saves: it is
-- the way back to the version before.
--
-- The server of the version before must not save tasks any more once this ran: it writes task_links alone, which nobody
-- reads then. `deploy/upgrade.sh` stops it first. Where a host lets both serve for a moment, nobody saves a task in it,
-- and a line of task_log with the field blocks made after this ran names what has to be said again.
--
-- The locks, all until this migration's transaction ends (PostgreSQL 17: 13.3, LOCK), are taken first, in the order a
-- save takes them, so neither ends the other: on workspaces SHARE ROW EXCLUSIVE, which the foreign key needs and which
-- lets reads and saves of tasks reach the next one; on tasks and task_log ACCESS EXCLUSIVE, which holds off their reads
-- too while the links are filled. A save that came before is waited for, so its links are filled as well. The columns of
-- task_log have no default, so nothing is rewritten, and their check reads the log once.
-- Row level security is on with no policy, which refuses every role but the owner of the tables, the app's role. The way
-- back is supabase/rollbacks/ under the same name.

lock table workspaces in share row exclusive mode;
lock table tasks, task_log in access exclusive mode;

create table kept_links (
    id            uuid        primary key default gen_random_uuid(),
    place         bigint      generated always as identity,
    workspace_id  uuid        not null references workspaces (id) on delete cascade,
    kind          text        not null check (kind <> ''),
    from_task_id  uuid,
    from_key      text        check (from_key <> ''),
    to_task_id    uuid,
    to_key        text        check (to_key <> ''),
    made_by       text        check (made_by <> ''),
    made_agent    text        check (made_agent <> ''),
    made_at       timestamp,
    removed_by    text        check (removed_by <> ''),
    removed_agent text        check (removed_agent <> ''),
    removed_at    timestamp,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz,
    foreign key (workspace_id, from_task_id) references tasks (workspace_id, id) on delete cascade,
    foreign key (workspace_id, to_task_id) references tasks (workspace_id, id) on delete cascade,
    constraint kept_links_one_from check (num_nonnulls(from_task_id, from_key) = 1),
    constraint kept_links_one_to check (num_nonnulls(to_task_id, to_key) = 1),
    constraint kept_links_two_tasks check (from_task_id <> to_task_id and from_key <> to_key),
    constraint kept_links_made_known check (made_at is not null or num_nonnulls(made_by, made_agent) = 0),
    constraint kept_links_removed_known check (removed_at is not null or num_nonnulls(removed_by, removed_agent) = 0)
);
comment on table kept_links is 'One link between two tasks, of its kind; one taken away stays.';
comment on column kept_links.place is 'Later links have higher places.';
comment on column kept_links.kind is
    'The id of its kind, said of the task it goes from: startAfterEnd is one that waits for the end of the other.';
comment on column kept_links.from_task_id is 'The task it goes from, kept in Vikha; null for a tracker''s.';
comment on column kept_links.from_key is 'The key of the task it goes from, kept in a tracker; null for one of Vikha''s.';
comment on column kept_links.to_task_id is 'The task it goes to, kept in Vikha; null for a tracker''s.';
comment on column kept_links.to_key is 'The key of the task it goes to, kept in a tracker; null for one of Vikha''s.';
comment on column kept_links.made_by is 'The id on the chart of who made it; null where nobody said.';
comment on column kept_links.made_agent is 'The agent that made it for the person; null when the person did.';
comment on column kept_links.made_at is 'When it was made, in the workspace''s time zone; null where nobody said.';
comment on column kept_links.removed_by is 'The id on the chart of who took it away; null while it is there.';
comment on column kept_links.removed_agent is 'The agent that took it away for the person; null when the person did.';
comment on column kept_links.removed_at is 'When it was taken away, in the workspace''s time zone; null while it is there.';

with said as (
    select former.workspace_id, waits.task_id as from_task_id,
        case when waits.task_id is null then former.blocks_key end as from_key,
        former.task_id as to_task_id, holds.created_at as holder_made, former.position as stood_at
    from task_links as former
    join tasks as holds on holds.workspace_id = former.workspace_id and holds.id = former.task_id
    left join task_keys as waits
        on waits.workspace_id = former.workspace_id and waits.task_key = former.blocks_key
),
-- One row a pair of tasks, whichever of them waits: least and greatest pass over a null, so a tracker's task, which has
-- no id, is told apart by its key.
settled as (
    select distinct on (workspace_id, least(from_task_id, to_task_id), greatest(from_task_id, to_task_id), from_key) *
    from said
    where from_task_id is distinct from to_task_id
    order by workspace_id, least(from_task_id, to_task_id), greatest(from_task_id, to_task_id), from_key,
        holder_made, to_task_id, stood_at
)
insert into kept_links (workspace_id, kind, from_task_id, from_key, to_task_id)
select workspace_id, 'startAfterEnd', from_task_id, from_key, to_task_id
from settled
order by holder_made, to_task_id, stood_at;

-- The same link is there once; how else two tasks may be linked at a time is the app's to judge, by the kinds.
create unique index kept_links_once on kept_links (workspace_id, kind, from_task_id, from_key, to_task_id, to_key)
    nulls not distinct where removed_at is null;
create index kept_links_by_from on kept_links (workspace_id, from_task_id);
create index kept_links_by_to on kept_links (workspace_id, to_task_id);

alter table kept_links enable row level security;

comment on table task_links is
    'One task that waited for a task kept in Vikha, as links were before kept_links: kept for the way back, no more written.';

alter table task_log
    add column link_id uuid,
    add column link_kind text check (link_kind <> ''),
    add column link_name text check (link_name <> ''),
    add column link_side text check (link_side in ('from', 'to')),
    add column stood jsonb,
    add constraint task_log_link_told check (
        num_nonnulls(link_id, link_kind, link_side) = case when field = 'link' then 3 else 0 end
        and (field = 'link' or num_nonnulls(link_name, stood) = 0)
    );
comment on column task_log.link_id is
    'The link the line tells of, by which it is put back; a link goes for good with either task. Null on any other line.';
comment on column task_log.link_kind is 'The id of the link''s kind that day; null on a line of any other field.';
comment on column task_log.link_name is
    'What the kind was called that day; null for a kind Vikha brings and on a line of any other field.';
comment on column task_log.link_side is
    'Which of the two the task is, the one the link goes from or to; null on a line of any other field.';
comment on column task_log.stood is
    'Where the other task of the link stood last, as JSON, by which the line is cut for who reads it; shown to nobody.';
