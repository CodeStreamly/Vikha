-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217101344_agent_key: drops the digest of the copy's agent key. An agent that used the key is refused
-- until a new key is made (`agent-key`); the key itself was never stored.

drop table if exists public.agent_key;
