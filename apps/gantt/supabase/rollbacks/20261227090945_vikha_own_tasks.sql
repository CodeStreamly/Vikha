-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261227090945_vikha_own_tasks: drops the tasks kept in Vikha with their keys, links, history and comments,
-- the tables that name the tasks first. It refuses while any task is kept, or any number was given: with the counter
-- gone, a key said aloud before would be given to another task. With neither, nothing is lost. Dropping takes an ACCESS
-- EXCLUSIVE lock on the six tables and on workspaces, projects, task_types and task_statuses, whose foreign keys go
-- with them (PostgreSQL 17: DROP TABLE), until the transaction ends.

do $$
begin
    if exists (select from public.tasks) or exists (select from public.task_numbers) then
        raise exception 'tasks or task_numbers holds what a workspace keeps in Vikha; keep this migration while any does';
    end if;
end
$$;

drop table if exists public.task_comments;
drop table if exists public.task_log;
drop table if exists public.task_links;
drop table if exists public.task_numbers;
drop table if exists public.task_keys;
drop table if exists public.tasks;
