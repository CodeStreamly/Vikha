-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261226144405_task_statuses_and_types: drops the workspaces' task statuses and types, the one that names the
-- others first. It refuses while any workspace's lists are not those it started with: a status or a type added, renamed,
-- given another meaning or other statuses, or removed would be lost or come back. Lists nobody changed are the same in
-- every workspace, so nothing is lost with them. Dropping takes an ACCESS EXCLUSIVE lock on the three tables and on
-- workspaces, whose foreign keys go with them.

do $$
begin
    if exists (select from public.task_statuses where word is null or name is not null or means <> word)
        or exists (select from public.task_types where word is null or name is not null or not takes_every_status)
        or exists (select from public.task_statuses group by workspace_id having count(*) <> 6)
        or exists (select from public.task_types group by workspace_id having count(*) <> 5)
    then
        raise exception 'task_statuses or task_types holds a workspace''s own list; keep this migration while any does';
    end if;
end
$$;

drop table if exists public.task_type_statuses;
drop table if exists public.task_types;
drop table if exists public.task_statuses;
