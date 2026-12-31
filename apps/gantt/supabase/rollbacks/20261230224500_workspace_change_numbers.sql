-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230224500_workspace_change_numbers: drops the numbers of the workspaces' changes. Nothing a person made is
-- lost: a number only tells the servers that run now when to draw the plan again, and each draws it once as it starts.
-- Dropping takes an ACCESS EXCLUSIVE lock on the table and on workspaces, whose foreign key goes with it (PostgreSQL 17:
-- DROP TABLE), until the transaction ends.

drop table if exists public.workspace_changes;
