-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261231145750_task_beginning_said: drops the day a person said a task's work began. It refuses while any task
-- has one, or a line of a history tells of a day of the work: the first would be lost, and the second is not read by a
-- version that does not know the field. Dropping a column takes an ACCESS EXCLUSIVE lock on tasks (PostgreSQL 17: ALTER
-- TABLE) until the transaction ends.

do $$
begin
    if exists (select from public.tasks where began_on is not null)
        or exists (select from public.task_log where field in ('began', 'closed'))
    then
        raise exception 'tasks or task_log holds a day said of the work; keep this migration while any does';
    end if;
end
$$;

alter table public.tasks
    drop column if exists began_on;
comment on column public.tasks.closed_on is
    'The day its status came to mean finished or cancelled; null while it is open.';
