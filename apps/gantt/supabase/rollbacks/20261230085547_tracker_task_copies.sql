-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230085547_tracker_task_copies: drops the database's copy of the tasks pulled from the trackers. Nothing
-- a person made is lost: every row is a copy of what the tracker holds, and the next pull reads it again, whole where
-- the folder of the tasks is gone too. Dropping takes an ACCESS EXCLUSIVE lock on both tables and on workspaces, whose
-- foreign keys go with them (PostgreSQL 17: DROP TABLE), until the transaction ends.

drop table if exists public.tracker_tasks;
drop table if exists public.tracker_pulls;
