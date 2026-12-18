-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261218125027_workspace_members: drops the members table. It refuses while a row is kept, since the roles
-- and rights set for those people would be lost; the dump holds them.

do $$
begin
    if exists (select 1 from public.workspace_members) then
        raise exception 'workspace_members holds % row(s); their roles and rights would be lost',
            (select count(*) from public.workspace_members);
    end if;
end
$$;

drop table if exists public.workspace_members;
