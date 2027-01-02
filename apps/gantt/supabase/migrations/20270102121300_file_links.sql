-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The links an AI agent is given to a file of the data: one row a link, which gives its file once and for ten minutes.
-- A row says what the file is of, through which client it was asked for (its grant, which names the person, or the
-- workspace's agent key by its SHA-256) and until when it works. The secret in a link is kept as its SHA-256 in hex
-- alone, and the file is made when the link is opened, so neither a link nor a file can be taken from here. The moment of
-- a file of everything stays with its link for a day, so that only a file that was given is said to be the last backup.
-- One new table; no row is added and nothing else is touched. Its foreign keys take a SHARE ROW EXCLUSIVE lock on
-- workspaces and agent_grants for the moment of this file (PostgreSQL 17: CREATE TABLE, 13.3). Row level security is on
-- with no policy, which refuses every role but the owner of the tables, the app's role. The way back is
-- supabase/rollbacks/ under the same name.

create table file_links (
    id             uuid        primary key default gen_random_uuid(),
    workspace_id   uuid        not null references workspaces (id) on delete cascade,
    digest         text        not null unique check (digest ~ '^[0-9a-f]{64}$'),
    file_of        text        not null check (file_of in ('workspace', 'project', 'everything')),
    project        text        check (project <> ''),
    agent_grant_id uuid        references agent_grants (id) on delete cascade,
    key_digest     text        check (key_digest ~ '^[0-9a-f]{64}$'),
    expires_at     timestamptz not null,
    used_at        timestamptz,
    dump_at        timestamptz,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz,
    constraint file_links_one_project check ((file_of = 'project') = (project is not null)),
    constraint file_links_one_asker check (num_nonnulls(agent_grant_id, key_digest) = 1),
    constraint file_links_dump_of_all check (dump_at is null or file_of = 'everything')
);
comment on table file_links is 'One row is a link to a file of the data an AI agent was given; it gives the file once.';
comment on column file_links.workspace_id is
    'The workspace the agent asked in: the file is of it, or of a project of it, or of everything the copy holds.';
comment on column file_links.digest is 'The SHA-256 in hex of the secret in the link.';
comment on column file_links.project is 'The id of the one project the file is of; null for any other file.';
comment on column file_links.agent_grant_id is
    'The grant of the client it was asked for through, by which its person is known; null for the workspace''s key.';
comment on column file_links.key_digest is
    'The SHA-256 in hex of the agent key it was asked for with, so another key ends it; null for a client''s grant.';
comment on column file_links.used_at is 'When the link was opened; null while nobody did.';
comment on column file_links.dump_at is
    'The moment of the file of everything the link gave, by which its agent says it was saved; null for any other.';
create index file_links_workspace_id on file_links (workspace_id);
create index file_links_agent_grant_id on file_links (agent_grant_id);

alter table file_links enable row level security;
