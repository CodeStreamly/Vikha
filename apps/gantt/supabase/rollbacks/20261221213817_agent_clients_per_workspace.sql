-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261221213817_agent_clients_per_workspace: the primary key of agent_clients goes back on the id alone, and
-- the foreign keys of agent_grants and agent_codes with it. It stops while two workspaces keep the same client: the
-- key on the id alone could not hold both rows, and one workspace's connections would have to go. Nothing is lost
-- otherwise. Each step is a catalog change, an index build or a check of the rows, under an ACCESS EXCLUSIVE lock, in
-- this file's one transaction.

do $$
declare
    shared bigint := (
        select count(*) from (select id from public.agent_clients group by id having count(*) > 1) as twice
    );
begin
    if shared > 0 then
        raise exception 'two workspaces keep the same % AI client(s); the key on the id alone could not keep both',
            shared;
    end if;
end
$$;

alter table agent_grants drop constraint agent_grants_agent_client_id_fkey;
alter table agent_codes drop constraint agent_codes_agent_client_id_fkey;

alter table agent_clients drop constraint agent_clients_pkey;
alter table agent_clients add constraint agent_clients_pkey primary key (id);

alter table agent_grants add constraint agent_grants_agent_client_id_fkey
    foreign key (agent_client_id) references agent_clients (id) on delete cascade;
alter table agent_codes add constraint agent_codes_agent_client_id_fkey
    foreign key (agent_client_id) references agent_clients (id) on delete cascade;

comment on table agent_clients is 'One row is an outside AI client that registered itself to ask for access to the copy''s MCP entry.';
