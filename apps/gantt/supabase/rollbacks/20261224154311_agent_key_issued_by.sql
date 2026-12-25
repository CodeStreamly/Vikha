-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261224154311_agent_key_issued_by: drops who issued each workspace's agent key, with the check on it; the
-- keys stay and go on working. It stops while a key says who issued it, which is kept nowhere else in this form.
-- Dropping the column takes an ACCESS EXCLUSIVE lock on agent_key and rewrites no row.

do $$
begin
    if exists (select 1 from public.agent_key where issued_by is not null) then
        raise exception 'agent_key keeps who issued a key; it would be lost';
    end if;
end
$$;

alter table public.agent_key
    drop column issued_by;
