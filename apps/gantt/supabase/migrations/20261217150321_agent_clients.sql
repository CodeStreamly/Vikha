-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The outside AI clients the copy lets in at its MCP entry by OAuth 2.1 (#221): each client that registered
-- (RFC 7591), each grant a person gave one (its rights on the copy's MCP entry), the one-time codes and the tokens.
-- A code and a token are kept as their SHA-256 in hex only, so this table lets nobody in. The copy's own rows, like
-- agent_key: workspaces come with #11, and a grant then names its workspace.
-- New tables only; the way back is DROP TABLE agent_tokens, agent_codes, agent_grants, agent_clients (in that order),
-- after which every connected client registers and is allowed again, and the agent key keeps working.

create table agent_clients (
    id            uuid        primary key default gen_random_uuid(),
    name          text        not null check (char_length(name) between 1 and 200),
    redirect_uris text[]      not null check (cardinality(redirect_uris) between 1 and 10),
    created_at    timestamptz not null default now()
);
comment on table agent_clients is 'One row is an outside AI client that registered itself to ask for access to the copy''s MCP entry.';

create table agent_grants (
    id              uuid        primary key default gen_random_uuid(),
    agent_client_id uuid        not null references agent_clients (id) on delete cascade,
    rights          text        not null check (rights in ('read', 'propose')),
    resource        text        not null,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz,
    revoked_at      timestamptz
);
comment on table agent_grants is 'One row is what a person allowed a client: its rights on the MCP entry, until revoked.';
create index agent_grants_agent_client_id on agent_grants (agent_client_id);

create table agent_codes (
    id              uuid        primary key default gen_random_uuid(),
    digest          text        not null unique check (digest ~ '^[0-9a-f]{64}$'),
    agent_client_id uuid        not null references agent_clients (id) on delete cascade,
    redirect_uri    text        not null,
    challenge       text        not null check (challenge ~ '^[A-Za-z0-9_-]{43}$'),
    resource        text        not null,
    rights          text        not null check (rights in ('read', 'propose')),
    expires_at      timestamptz not null,
    agent_grant_id  uuid        references agent_grants (id) on delete cascade,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz
);
comment on table agent_codes is 'One row is a one-time code a person''s Allow issued; it starts its grant when exchanged, once.';
create index agent_codes_agent_client_id on agent_codes (agent_client_id);
create index agent_codes_agent_grant_id on agent_codes (agent_grant_id);

create table agent_tokens (
    id             uuid        primary key default gen_random_uuid(),
    digest         text        not null unique check (digest ~ '^[0-9a-f]{64}$'),
    agent_grant_id uuid        not null references agent_grants (id) on delete cascade,
    kind           text        not null check (kind in ('access', 'refresh')),
    expires_at     timestamptz not null,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz,
    revoked_at     timestamptz
);
comment on table agent_tokens is 'One row is an access or a refresh token of a grant; a refresh token is revoked once used.';
create index agent_tokens_agent_grant_id on agent_tokens (agent_grant_id);
