-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261231142348_project_rankings: drops what is kept of the page that ranks a workspace's projects. Nothing a
-- person made is lost: every row is a copy of what that page says, and the next pull reads it again. Dropping takes an
-- ACCESS EXCLUSIVE lock on the table and on workspaces, whose foreign key goes with it (PostgreSQL 17: DROP TABLE),
-- until the transaction ends.

drop table if exists public.project_rankings;
