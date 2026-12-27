-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261227140111_task_priority_and_labels: drops the priority and the labels of the tasks kept in Vikha, with
-- their checks. It refuses while any task has a chosen priority or a label, or a line of its history tells of one: the
-- first would be lost, and the second is not read by a version that does not know the field. The usual priority,
-- normal, is what a task without one is read as, so nothing is lost with it. Dropping a column takes an ACCESS
-- EXCLUSIVE lock on tasks (PostgreSQL 17: ALTER TABLE) until the transaction ends.

do $$
begin
    if exists (select from public.tasks where priority <> 'normal' or labels is not null)
        or exists (select from public.task_log where field in ('priority', 'labels'))
    then
        raise exception 'tasks or task_log holds a chosen priority or labels; keep this migration while any does';
    end if;
end
$$;

alter table public.tasks
    drop column if exists priority,
    drop column if exists labels;
