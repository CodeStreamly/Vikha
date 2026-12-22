-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222130833_workspace_addresses: takes the address away from the workspaces, its unique key and its check
-- with it. Every workspace stays, with its name, settings and tokens. What is lost is the addresses: the migration run
-- again makes each from the workspace's name, so one a person chose otherwise comes back only from the dump. Nothing in
-- the version before reads them.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite.

alter table public.workspaces drop column address;
