-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261218214634_workspace_log: drops the history of the workspaces' settings. It refuses while a row is kept,
-- since who changed the settings and why would be lost; the dump holds them. The settings stay in workspaces.

do $$
begin
    if exists (select 1 from public.workspace_log) then
        raise exception 'workspace_log holds % row(s); the history of the settings would be lost',
            (select count(*) from public.workspace_log);
    end if;
end
$$;

drop table if exists public.workspace_log;
