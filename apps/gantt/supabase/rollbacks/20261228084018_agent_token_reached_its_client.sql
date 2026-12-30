-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261228084018_agent_token_reached_its_client: drops both columns with the index and the check on them. No
-- token is lost and none starts to work again: a refresh token turned over has its revoked_at as well. A client that
-- lost the answer to a renewal is asked to sign in again, as before. Dropping a column takes an ACCESS EXCLUSIVE lock
-- on the table (PostgreSQL 17: ALTER TABLE) until the transaction ends.

drop index if exists public.agent_tokens_renewed_from;
alter table public.agent_tokens
    drop column if exists renewed_from,
    drop column if exists used_at;
