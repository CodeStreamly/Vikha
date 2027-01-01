-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person may say the true days of a task's work, for work done before it was written in Vikha. The day it closed has
-- its column; the day it began gets one of its own here, null on every row there: Vikha counts that day from the task's
-- history until somebody says another. No row is changed.
-- Adding a column with no default rewrites nothing, and the ACCESS EXCLUSIVE lock of ALTER TABLE holds everybody else
-- off tasks until this migration's transaction ends (PostgreSQL 17: ALTER TABLE). No check holds the two days in their
-- order: the beginning is mostly counted, not kept, so the app compares them.
-- The way back is supabase/rollbacks/ under the same name; it stops while any task or line of a history says such a day.

alter table tasks
    add column began_on date;
comment on column tasks.began_on is
    'The day a person said its work began; null while nobody did, and it is counted from its history.';
comment on column tasks.closed_on is
    'The day its status came to mean finished or cancelled, or the day a person said it did; null while it is open.';
