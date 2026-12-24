-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223141615_workspace_visits: drops the days people last came into their workspaces. It refuses while any
-- is kept, since nothing else says when a person last came in; the dump holds them. Dropping takes an ACCESS EXCLUSIVE
-- lock on the table and on workspaces, whose foreign key goes with it.

do $$
begin
    if exists (select from public.workspace_visits) then
        raise exception 'workspace_visits holds the day somebody last came in; keep this migration while any exists';
    end if;
end
$$;

drop table if exists public.workspace_visits;
