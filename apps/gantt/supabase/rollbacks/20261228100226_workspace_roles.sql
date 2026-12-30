-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261228100226_workspace_roles: drops the roles the workspaces keep. It refuses while a row is kept, since
-- what a role opens would be lost and whoever has it would go by the ready role again, or by none. Nothing is lost
-- otherwise.

do $$
begin
    if exists (select 1 from public.workspace_roles) then
        raise exception 'workspace_roles holds % role(s); what each opens would be lost',
            (select count(*) from public.workspace_roles);
    end if;
end
$$;

drop table public.workspace_roles;
