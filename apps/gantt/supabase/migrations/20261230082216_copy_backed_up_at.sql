-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The copy's mark says when all of the copy's data was last saved to a person's own file (#260):
-- copy_marks.backed_up_at, null until the first time. The nightly dumps of the `backup` service are not counted: they
-- are not made by the app.
-- A new column that may be null, with no default: no row is read, rewritten or deleted. Adding it takes a brief ACCESS
-- EXCLUSIVE lock on copy_marks, of one row at most, until the app's one transaction ends.
-- The way back (rollbacks/) takes the column away.

alter table copy_marks add column backed_up_at timestamptz;

comment on column copy_marks.backed_up_at is
    'When all of the copy''s data was last saved to a person''s own file; null until the first time.';
