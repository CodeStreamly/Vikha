-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A project kept in Vikha numbers its tasks under a key of its own (#816), so task_numbers holds one row a start of the
-- keys and not one a workspace. Its unique constraint takes the start in, its check lets digits follow the first
-- letter, and a column says which start is the workspace's own, as every row there is now; no row is changed.
-- Both constraints are put back under their own names in the statement that takes them away, so no moment is without
-- them. A column with a constant default rewrites nothing; the unique constraint and the partial index are built over
-- the rows, and the ACCESS EXCLUSIVE lock of ALTER TABLE holds everybody else off task_numbers until this migration's
-- transaction ends (PostgreSQL 17: ALTER TABLE). The table holds a row a workspace, so that is a moment.
-- The way back is supabase/rollbacks/ under the same name; it stops while any project numbers its tasks.

alter table task_numbers
    add column is_shared boolean not null default true,
    drop constraint task_numbers_workspace_id_key,
    add constraint task_numbers_workspace_id_key unique (workspace_id, prefix),
    drop constraint task_numbers_prefix_check,
    add constraint task_numbers_prefix_check check (prefix ~ '^[A-Z][A-Z0-9]{1,9}$');
create unique index task_numbers_one_shared on task_numbers (workspace_id) where is_shared;

comment on table task_numbers is 'One start of the keys of a workspace''s own tasks, and how far its numbers went.';
comment on column task_numbers.prefix is 'The letters and digits before the number: a project''s key, or the workspace''s own start.';
comment on column task_numbers.is_shared is 'Whether it is the workspace''s own start, for the tasks of projects with no key; false for a project''s key.';
