-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A task an agent makes for a person says so, as each change and each comment of one already does (#28). One column of
-- tasks, null on every row there: until now only a person made one. No row is changed.
-- Adding a column with no default rewrites nothing; its check scans the table, and the ACCESS EXCLUSIVE lock of ALTER
-- TABLE holds everybody else off tasks until this migration's transaction ends (PostgreSQL 17: ALTER TABLE). The table
-- holds few rows, so the check is made at once and not left NOT VALID. A check that comes to null passes.
-- The way back is supabase/rollbacks/ under the same name; it stops while any task says that an agent made it.

alter table tasks
    add column made_agent text check (made_agent <> '');
comment on column tasks.made_agent is 'The agent that made it for the person; null when the person did.';
