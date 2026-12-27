-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261227151502_task_made_by_agent: drops who of the agents made a task, with its check. It refuses while any
-- task says one did, since that would be lost; with none, nothing is. Dropping a column takes an ACCESS EXCLUSIVE lock
-- on tasks (PostgreSQL 17: ALTER TABLE) until the transaction ends.

do $$
begin
    if exists (select from public.tasks where made_agent is not null) then
        raise exception 'tasks holds one that an agent made; keep this migration while any does';
    end if;
end
$$;

alter table public.tasks
    drop column if exists made_agent;
