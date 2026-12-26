-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- One connection of an AI client works in several workspaces (#770): each workspace a person let it into keeps its own
-- grant and its own row of the one-time code and of every token, under the same digest, and the grants of one
-- connection share a connection_id. So a digest is unique in a workspace and no longer in the copy, with an index of
-- its own, since a credential is found by its digest alone; a client's id gets one too, since a client is looked for in
-- whichever workspace keeps it. A code may also take the client out of a workspace the person no longer ticks:
-- agent_codes.is_leaving says so.
-- Touches agent_grants, agent_codes, agent_tokens and, for its index, agent_clients; no row is removed. Every grant
-- there is becomes a connection of its own, a code already exchanged the one of the grant it started, and a code not
-- exchanged yet one of its own. Adding a column with a volatile default rewrites the two tables and gives each row a
-- value of its own; it stays the default: a row that says no connection is one alone. The keys on the digest are put
-- back under their names, wider. All of it under this file's ACCESS EXCLUSIVE lock, on tables of a few hundred rows at
-- most. The way back stops while a token, or a code that waits, is kept in two workspaces (`rollbacks/`).

alter table agent_grants add column connection_id uuid not null default gen_random_uuid();
comment on column agent_grants.connection_id is 'The connection the grant is of: the grants of one client let into several workspaces at once share it.';
create unique index agent_grants_live_connection on agent_grants (connection_id, workspace_id) where revoked_at is null;

alter table agent_codes
    add column connection_id uuid    not null default gen_random_uuid(),
    add column is_leaving    boolean not null default false;
comment on column agent_codes.connection_id is 'The connection the code starts: the rows of one code share it, and so do the grants it starts.';
comment on column agent_codes.is_leaving is 'Whether the code takes the client out of the workspace, where its person no longer lets it work; its rights are given to nobody then.';

alter table agent_codes drop constraint agent_codes_digest_key;
alter table agent_tokens drop constraint agent_tokens_digest_key;
alter table agent_codes add constraint agent_codes_digest_key unique (workspace_id, digest);
alter table agent_tokens add constraint agent_tokens_digest_key unique (workspace_id, digest);
create index agent_codes_digest on agent_codes (digest);
create index agent_tokens_digest on agent_tokens (digest);
create index agent_clients_id on agent_clients (id);

update agent_codes set connection_id = g.connection_id from agent_grants as g where g.id = agent_codes.agent_grant_id;

comment on table agent_grants is 'One row is what a person allowed a client in a workspace: its rights there on the MCP entry, until revoked.';
comment on table agent_codes is 'One row is a workspace of a one-time code a person''s Allow issued: it starts a grant there, or ends the client''s, when exchanged, once.';
comment on table agent_tokens is 'One row is an access or a refresh token of a grant in its workspace, the same digest in each workspace of the connection; a refresh token is revoked once used.';
