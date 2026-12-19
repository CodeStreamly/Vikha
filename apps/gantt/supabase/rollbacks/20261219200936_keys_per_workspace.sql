-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261219200936_keys_per_workspace: drops the keys on (workspace_id, id) of settings, finance, agent_key,
-- payments and costs. Nothing is lost: the keys on the id alone stayed beside them, so no two rows can share an id,
-- and a server from before reads and writes by the id alone. Each drop is a catalog change under a brief ACCESS
-- EXCLUSIVE lock; its index goes with it.

alter table costs drop constraint if exists costs_workspace_id_id_key;
alter table payments drop constraint if exists payments_workspace_id_id_key;
alter table agent_key drop constraint if exists agent_key_workspace_id_id_key;
alter table finance drop constraint if exists finance_workspace_id_id_key;
alter table settings drop constraint if exists settings_workspace_id_id_key;
