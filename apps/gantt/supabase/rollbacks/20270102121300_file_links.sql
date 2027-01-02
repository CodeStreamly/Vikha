-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20270102121300_file_links: drops the links an AI agent is given to a file of the data. Lost: the links that
-- wait to be opened, none of them older than ten minutes, which give nothing any more, and which files of everything were
-- given in the last day, so that one nobody said was saved yet can be said so no more; an agent asks for another once the
-- version after is back. Who was given a file stays in the workspaces' histories. So nothing is refused here. Dropping
-- takes an ACCESS EXCLUSIVE lock on the table, and on workspaces and agent_grants, whose foreign keys go with it
-- (PostgreSQL 17: DROP TABLE), until the transaction ends.

drop table if exists public.file_links;
