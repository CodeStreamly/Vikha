-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261226123047_agent_connections: a code's and a token's digest is unique in the copy again, and grants and
-- codes no longer name a connection. It stops while a token, or a code that waits to be exchanged, is kept in two
-- workspaces, since the key on the digest alone could hold one of them only and the client would stop working in the
-- other; and while a code that waits takes a client out of a workspace, since it would let the client in there. A code
-- that was exchanged or ran out stops nothing: it lets nobody in any more, so of its rows in several workspaces one
-- keeps the digest, the one that started a grant first, by which a code sent twice is known, and each other row gets a
-- digest of its own. Lost otherwise is only which connection a grant and a code are of, each being the one of its own
-- then. Each step is a catalog change, an index build, a check of the rows or a write of a few hundred of them at most,
-- under an ACCESS EXCLUSIVE lock, in this file's one transaction.

do $$
declare
    shared bigint := (
        select count(*) from (
            select digest from public.agent_codes group by digest
            having count(*) > 1 and bool_and(agent_grant_id is null) and max(expires_at) > now()
            union all
            select digest from public.agent_tokens group by digest having count(*) > 1
        ) as twice
    );
    leaving bigint := (
        select count(*) from (
            select digest from public.agent_codes group by digest
            having bool_or(is_leaving) and bool_and(agent_grant_id is null) and max(expires_at) > now()
        ) as waiting
    );
begin
    if shared > 0 then
        raise exception 'two workspaces keep the same % code(s) or token(s) of an AI client; the key on the digest alone could not keep both',
            shared;
    end if;
    if leaving > 0 then
        raise exception '% code(s) take an AI client out of a workspace; without this migration they would let it in',
            leaving;
    end if;
end
$$;

update agent_codes set
    digest = encode(sha256(convert_to(agent_codes.digest || agent_codes.id::text, 'UTF8')), 'hex'),
    updated_at = now()
from (
    select id, row_number() over (partition by digest order by agent_grant_id is null, workspace_id) as place
    from agent_codes
) as ranked
where ranked.id = agent_codes.id and ranked.place > 1;

drop index agent_codes_digest;
drop index agent_tokens_digest;
drop index agent_clients_id;
alter table agent_codes drop constraint agent_codes_digest_key;
alter table agent_tokens drop constraint agent_tokens_digest_key;
alter table agent_codes add constraint agent_codes_digest_key unique (digest);
alter table agent_tokens add constraint agent_tokens_digest_key unique (digest);

drop index agent_grants_live_connection;
alter table agent_codes drop column connection_id, drop column is_leaving;
alter table agent_grants drop column connection_id;

comment on table agent_grants is 'One row is what a person allowed a client: its rights on the MCP entry, until revoked.';
comment on table agent_codes is 'One row is a one-time code a person''s Allow issued; it starts its grant when exchanged, once.';
comment on table agent_tokens is 'One row is an access or a refresh token of a grant; a refresh token is revoked once used.';
