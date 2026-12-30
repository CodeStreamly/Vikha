-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261228165434_workspace_role_log: drops the history of the workspaces' roles. It refuses while a line is
-- kept, since who changed a role and what it was before would be lost. Nothing is lost otherwise.

do $$
begin
    if exists (select 1 from public.workspace_role_log) then
        raise exception 'workspace_role_log holds % line(s); the history of the roles would be lost',
            (select count(*) from public.workspace_role_log);
    end if;
end
$$;

drop table public.workspace_role_log;
