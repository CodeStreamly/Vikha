-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261218075833_workspaces: drops the workspaces table, its settings and its encrypted tokens with it. It
-- refuses while a workspace is kept, since its settings and tokens would be lost; the dump holds them.

do $$
begin
    if exists (select 1 from public.workspaces) then
        raise exception 'workspaces holds % workspace(s); their settings and tokens would be lost',
            (select count(*) from public.workspaces);
    end if;
end
$$;

drop table if exists public.workspaces;
