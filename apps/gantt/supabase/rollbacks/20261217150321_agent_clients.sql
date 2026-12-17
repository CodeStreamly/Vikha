-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217150321_agent_clients: drops the tables of the AI clients that connect over OAuth, in the order their
-- keys allow; their indexes go with them. Every connected client loses its access and asks again; the copy's own
-- agent key (agent_key) is untouched.

drop table if exists public.agent_tokens;
drop table if exists public.agent_codes;
drop table if exists public.agent_grants;
drop table if exists public.agent_clients;
