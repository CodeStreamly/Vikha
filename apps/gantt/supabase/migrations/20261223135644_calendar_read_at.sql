-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- When a workspace's calendar was last read (#427), kept so that a copy started again while the calendar does not answer
-- still says when it last did, and which time off changed since. One new column, null for a calendar read before it.
-- No row is changed. Adding the column takes an ACCESS EXCLUSIVE lock on calendars until this migration's transaction
-- ends; it has no default, so no row is rewritten. The way back (rollbacks/) drops it: the next reading says it anew.

alter table calendars add column read_at timestamp;
comment on column calendars.read_at is
    'When it last answered, in the team''s time zone, to the minute; null when that was before this was kept.';
comment on column calendars.updated_at is 'When it was last read after the first reading.';
