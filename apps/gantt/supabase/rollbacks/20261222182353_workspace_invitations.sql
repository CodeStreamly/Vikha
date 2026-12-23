-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222182353_workspace_invitations: drops the invitations table with its indexes. It refuses while a row is
-- kept, since the links sent would stop working and who invited whom would be lost; the dump holds them. The invited
-- members stay in workspace_members. Dropping takes an ACCESS EXCLUSIVE lock on the table dropped.

do $$
begin
    if exists (select 1 from public.workspace_invitations) then
        raise exception 'workspace_invitations holds % row(s); the links sent would stop working',
            (select count(*) from public.workspace_invitations);
    end if;
end
$$;

drop table if exists public.workspace_invitations;
