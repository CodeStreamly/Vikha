-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- One AI client may be allowed in several workspaces (#245): it registers with the copy once, and each workspace a
-- person allows it in keeps its own row of the registration beside its grants and codes. So the key of agent_clients
-- moves from the id alone to (workspace_id, id), and the keys of agent_grants and agent_codes to it follow, each under
-- its own name and on delete as it was: a grant's client is always a row of the grant's own workspace, and deleting
-- one workspace never takes another's connections with it.
-- No row is changed: every grant and code already names the workspace of its client, since the server read a client in
-- its workspace only. Every migration runs in the app's one transaction: a brief ACCESS EXCLUSIVE lock on the three
-- tables to drop the keys and build the primary key's index, and one scan of each to check the foreign keys, on tables
-- of a few hundred rows at most. The way back puts the keys on the id again; it stops while two workspaces keep the
-- same client (`rollbacks/`).

alter table agent_grants drop constraint agent_grants_agent_client_id_fkey;
alter table agent_codes drop constraint agent_codes_agent_client_id_fkey;

alter table agent_clients drop constraint agent_clients_pkey;
alter table agent_clients add constraint agent_clients_pkey primary key (workspace_id, id);

alter table agent_grants add constraint agent_grants_agent_client_id_fkey
    foreign key (workspace_id, agent_client_id) references agent_clients (workspace_id, id) on delete cascade;
alter table agent_codes add constraint agent_codes_agent_client_id_fkey
    foreign key (workspace_id, agent_client_id) references agent_clients (workspace_id, id) on delete cascade;

comment on table agent_clients is 'One row is an outside AI client in a workspace: where it registered itself, and each one a person allowed it in.';
