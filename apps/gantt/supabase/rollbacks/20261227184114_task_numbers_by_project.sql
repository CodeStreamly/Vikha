-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261227184114_task_numbers_by_project: a workspace has one start of its tasks' keys again, of letters alone.
-- It refuses while any project numbers its tasks under a key of its own, since how far those numbers went would be
-- lost; with none, nothing is. ALTER TABLE takes an ACCESS EXCLUSIVE lock on task_numbers (PostgreSQL 17: ALTER TABLE)
-- until the transaction ends. Dropping the column drops its partial index with it.

do $$
begin
    if exists (select from public.task_numbers where not is_shared) then
        raise exception 'task_numbers holds the key of a project; keep this migration while any does';
    end if;
end
$$;

alter table public.task_numbers
    drop constraint task_numbers_workspace_id_key,
    add constraint task_numbers_workspace_id_key unique (workspace_id),
    drop constraint task_numbers_prefix_check,
    add constraint task_numbers_prefix_check check (prefix ~ '^[A-Z]{2,10}$'),
    drop column is_shared;

comment on table public.task_numbers is 'What the keys of a workspace''s own tasks are made of.';
comment on column public.task_numbers.prefix is 'The letters before the number, taken with the first task and never changed.';
