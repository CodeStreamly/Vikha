-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261231142522_workspace_task_priorities: drops the workspaces' priorities and the projects' choices of them,
-- and lets a task have only the three Vikha always had. It refuses while a workspace keeps a list of its own, a project
-- a choice, or a task a priority that is none of the three: each would be lost, and the old check would refuse the last.
-- Where nobody changed anything both tables are empty, so nothing is lost with them. Dropping takes an ACCESS EXCLUSIVE
-- lock on the two tables, and on workspaces and projects, whose foreign keys go with them; the check takes one on tasks
-- and scans it (PostgreSQL 17: DROP TABLE, ALTER TABLE), all until the transaction ends.

do $$
begin
    if exists (select from public.task_priorities)
        or exists (select from public.project_priorities)
        or exists (select from public.tasks where priority not in ('high', 'normal', 'low'))
    then
        raise exception 'task_priorities, project_priorities or tasks holds a priority of a workspace''s own; keep this migration while any does';
    end if;
end
$$;

drop table if exists public.project_priorities;
drop table if exists public.task_priorities;

alter table public.tasks
    drop constraint if exists tasks_priority_check,
    add constraint tasks_priority_check check (priority in ('high', 'normal', 'low'));
comment on column public.tasks.priority is
    'Which of the tasks comes first; null reads as normal on a story, a task or a bug, and any other type has none.';
