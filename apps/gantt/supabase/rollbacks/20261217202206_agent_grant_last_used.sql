-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217202206_agent_grant_last_used: drops when each client last called. The grants and their tokens stay; only
-- that moment is lost, and it fills again from the next call if the migration runs again.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite.

alter table public.agent_grants drop column if exists last_used_at;
