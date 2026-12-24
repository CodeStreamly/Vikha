-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- What people decide about the problems is kept (#444), so what is listed is only what needs action. Three new tables,
-- each only ever added to; the last row about a thing counts, and its place, an identity column, says which is last:
-- - problem_checks: a check switched off, on again or kept, for one project or (null) the whole workspace.
-- - problem_dismissals: a problem said not to be one, with the facts it rested on, or taken back.
-- - item_marks: what is said of a task so that a check leaves it alone.
-- No row is added and nothing kept is read or changed. Each foreign key takes a SHARE ROW EXCLUSIVE lock on workspaces,
-- which lets reads through, until this migration's transaction ends; the tables are empty, so there is nothing to
-- check. A decision goes with its workspace (on delete cascade); the index on the workspace and the place serves that
-- and the reads in order. Row level security is on with no policy, which refuses every role but the owner of the tables,
-- the app's role. The way back (rollbacks/) stops while any decision is kept.

create table problem_checks (
    id           uuid        primary key default gen_random_uuid(),
    place        bigint      not null generated always as identity,
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    rule         text        not null check (rule <> ''),
    project      text        check (project <> ''),
    at           timestamp   not null,
    by_person    text        not null check (by_person <> ''),
    action       text        not null check (action in ('check.off', 'check.on', 'check.keep')),
    summary      text        not null check (summary <> ''),
    comment      text        not null,
    created_at   timestamptz not null default now()
);
create index problem_checks_workspace_id on problem_checks (workspace_id, place);
comment on table problem_checks is
    'One decision about a check of the problems: switched off, on again or kept, by whom, when and why.';
comment on column problem_checks.project is 'The project''s id on the chart; null for the whole workspace.';
comment on column problem_checks.at is 'When, in the team''s time zone, to the minute.';

create table problem_dismissals (
    id           uuid        primary key default gen_random_uuid(),
    place        bigint      not null generated always as identity,
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    problem      text        not null check (problem <> ''),
    rule         text        not null check (rule <> ''),
    project      text        check (project <> ''),
    facts        text        not null,
    at           timestamp   not null,
    by_person    text        not null check (by_person <> ''),
    action       text        not null check (action in ('problem.dismiss', 'problem.return')),
    summary      text        not null check (summary <> ''),
    comment      text        not null check (comment <> '' or action = 'problem.return'),
    created_at   timestamptz not null default now()
);
create index problem_dismissals_workspace_id on problem_dismissals (workspace_id, place);
comment on table problem_dismissals is
    'One decision about a problem: said not to be one, with the reason, or taken back.';
comment on column problem_dismissals.problem is 'The problem''s id, as the list of problems names it.';
comment on column problem_dismissals.project is 'The project''s id on the chart; null for a problem of no project.';
comment on column problem_dismissals.facts is 'The facts the problem rested on then: once they change, it is listed again.';
comment on column problem_dismissals.at is 'When, in the team''s time zone, to the minute.';

create table item_marks (
    id           uuid        primary key default gen_random_uuid(),
    place        bigint      not null generated always as identity,
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    item         text        not null check (item <> ''),
    mark         text        not null check (mark in ('noDate', 'shared')),
    is_on        boolean     not null,
    at           timestamp   not null,
    by_person    text        not null check (by_person <> ''),
    summary      text        not null check (summary <> ''),
    comment      text        not null,
    created_at   timestamptz not null default now()
);
create index item_marks_workspace_id on item_marks (workspace_id, item, mark, place);
comment on table item_marks is
    'One mark on a task set or taken off: a milestone that lives without a date, a task the whole team shares.';
comment on column item_marks.item is 'The task''s key in its tracker.';
comment on column item_marks.at is 'When, in the team''s time zone, to the minute.';

alter table problem_checks enable row level security;
alter table problem_dismissals enable row level security;
alter table item_marks enable row level security;
