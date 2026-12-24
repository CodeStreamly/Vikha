-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A step of a time off's history that the team's calendar made says which one it is (#427), so the page can tell it in
-- the reader's language: the event was there first, came later, was moved, or was deleted. One new column of
-- time_off_log, null on every step a person made. The lines kept before get null too: their summary says it in English.
-- No row is added and nothing kept is changed. Adding the column takes an ACCESS EXCLUSIVE lock on time_off_log until
-- this migration's transaction ends; it has no default, so no row is rewritten, and its check reads each row once. The
-- way back (rollbacks/) drops it.

alter table time_off_log
    add column kind text constraint time_off_log_kind_known check (
        kind in ('wasInCalendar', 'cameFromCalendar', 'movedInCalendar', 'deletedInCalendar')
    );
comment on column time_off_log.kind is
    'What the team''s calendar did in this step; null on a step a person made and on a line kept before this was.';
