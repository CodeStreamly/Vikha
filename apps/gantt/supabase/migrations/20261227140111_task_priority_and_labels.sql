-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A task kept in Vikha has a priority and labels, so that people and agents take the right one first and find those that
-- belong together (#492). Two columns of tasks, both null on every row there: a task saved before reads as one nobody
-- chose a priority for, which is a normal one, with no label. No row is changed.
-- Adding a column with no default rewrites nothing; its check scans the table, and the ACCESS EXCLUSIVE lock of ALTER
-- TABLE holds everybody else off tasks until this migration's transaction ends (PostgreSQL 17: ALTER TABLE). The table
-- holds few rows, so the checks are made at once and not left NOT VALID. A check that comes to null passes.
-- The way back is supabase/rollbacks/ under the same name; it stops while any task has, or its history names, either.

alter table tasks
    add column priority text check (priority in ('high', 'normal', 'low')),
    add column labels text[] check (cardinality(labels) > 0);
comment on column tasks.priority is
    'Which of the tasks comes first; null reads as normal on a story, a task or a bug, and any other type has none.';
comment on column tasks.labels is
    'The words it is found by, one set for the whole workspace, in the order they were given; null for none.';
