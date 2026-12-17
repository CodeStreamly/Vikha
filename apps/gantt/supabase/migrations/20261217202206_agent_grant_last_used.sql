-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A grant keeps when its client last called the copy's MCP entry, so Settings → Connections can show it.
-- Touches agent_grants only: a nullable column without a default needs no rewrite of the table, and every grant
-- already there starts as never used. The way back is alter table agent_grants drop column last_used_at.

alter table agent_grants add column last_used_at timestamptz;
comment on column agent_grants.last_used_at is 'When a token of this grant last called the MCP entry; null until it does.';
