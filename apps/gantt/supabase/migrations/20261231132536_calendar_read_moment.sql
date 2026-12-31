-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The moment a workspace's calendar was last read, whatever its time zone (VH-826): of two readings the older one is
-- told by it, where read_at, a minute of the team's own clock, goes back when the zone is changed or summer time ends.
-- One new column on calendars, null for a calendar read before it: the next reading fills it. No row is changed. Adding
-- it takes an ACCESS EXCLUSIVE lock on calendars until this migration's transaction ends; it has no default, so no row
-- is rewritten. The way back (rollbacks/) drops it.

alter table calendars add column read_moment timestamptz;
comment on column calendars.read_moment is
    'The moment it was last read, to the second; null when that was before this was kept.';
