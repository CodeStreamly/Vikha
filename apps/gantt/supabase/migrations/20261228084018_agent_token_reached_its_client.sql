-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A client of AI that lost the answer to a renewal stays connected, however late it asks again. A token says which
-- refresh token it came from and when it was first used, so the copy knows whether what it issued reached the client;
-- until it did, the refresh token before renews the connection still.
-- Touches agent_tokens alone. Every token there is stays as it was, with neither known: a refresh token turned over
-- before this migration is over. Adding a column with no default rewrites nothing (PostgreSQL 17: ALTER TABLE, Notes);
-- its ACCESS EXCLUSIVE lock and the index's hold the table, of a few thousand rows at most, until this file's
-- transaction ends. The way back is supabase/rollbacks/ under the same name.

alter table agent_tokens
    add column renewed_from text check (renewed_from ~ '^[0-9a-f]{64}$'),
    add column used_at timestamptz;
comment on column agent_tokens.renewed_from is 'The digest of the refresh token turned over into this one; null for a token a one-time code brought, or one from before this was recorded.';
comment on column agent_tokens.used_at is 'When an access token first called, or when the half a minute began in which a refresh token turned over renews whatever became of what it brought; null while its client has not used it.';
create index agent_tokens_renewed_from on agent_tokens (renewed_from) where renewed_from is not null;
