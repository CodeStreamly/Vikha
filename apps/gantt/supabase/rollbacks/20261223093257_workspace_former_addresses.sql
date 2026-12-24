-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223093257_workspace_former_addresses: drops the table of former addresses with its index. It refuses
-- while a row is kept, since the old links would stop leading to their workspaces; the dump holds them. Every workspace
-- keeps the address it has now. Dropping takes an ACCESS EXCLUSIVE lock on the table dropped.

do $$
begin
    if exists (select 1 from public.workspace_former_addresses) then
        raise exception 'workspace_former_addresses holds % row(s); the old links would stop leading to their workspaces',
            (select count(*) from public.workspace_former_addresses);
    end if;
end
$$;

drop table if exists public.workspace_former_addresses;
