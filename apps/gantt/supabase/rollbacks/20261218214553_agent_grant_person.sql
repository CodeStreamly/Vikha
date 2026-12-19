-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261218214553_agent_grant_person: drops the person who allowed each client from its codes and grants. It
-- refuses while a code or a grant names a person, since that grant would then read with the owner's access, more
-- than the person who allowed it may see; the dump holds them.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite; its check goes with it.

do $$
begin
    if exists (select 1 from public.agent_grants where person_email is not null)
        or exists (select 1 from public.agent_codes where person_email is not null) then
        raise exception 'agent grants or codes name % person(s) who allowed a client; their agents would read as the owner',
            (select count(*) from public.agent_grants where person_email is not null)
            + (select count(*) from public.agent_codes where person_email is not null);
    end if;
end
$$;

alter table public.agent_grants drop column if exists person_name, drop column if exists person_email;
alter table public.agent_codes drop column if exists person_name, drop column if exists person_email;
