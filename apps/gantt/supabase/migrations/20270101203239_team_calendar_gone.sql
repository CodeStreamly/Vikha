-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Vikha reads and writes the team's calendar no more. This erases what opened it and keeps every time off that came from
-- it: no row of time_off or time_off_log is touched, nor is time_off.source, which tells the version before why some of
-- them are approved with nobody who approved them.
--
-- Erased for good, the way back being the dump taken before the update:
-- - workspaces.settings, its timeOff: the calendar's id and the account that connected it, with that account's calendars.
--   An empty id stays in its place, which the version before reads as no calendar.
-- - calendars, every row: each calendar read, by its id or the digest of its secret address, and when.
-- - calendar_events, every row, with its calendar: which event each time off came from.
-- The key of the account and a calendar's secret address are not here to erase: they are sealed with the copy's key in
-- workspaces.secrets, one text with the tracker's token. The app takes them out at its start, right after this.
--
-- The locks, all until this migration's transaction ends, in the order a save takes them, so neither waits for the other
-- in a circle (PostgreSQL 17: 13.3): first the rows of workspaces it changes, FOR NO KEY UPDATE, which holds off a save
-- of the same workspace's settings and lets every other save in it through; then calendars, SHARE ROW EXCLUSIVE for the
-- trigger, which waits for a reading being taken in and holds off the next one, and lets reads through; then the rows
-- of calendars and calendar_events.
--
-- The version before may save beside it, and may serve a while after it. What becomes of its calendar then:
-- - a reading it was taking in is waited for, and its time off is kept as any other;
-- - a later one takes nothing in, and its server writes nothing into the calendar: the trigger lets no calendar be kept,
--   which that version answers by leaving the reading. Without it the calendar would be read as for the first time: what
--   was declined, withdrawn or moved in Vikha since would come in again as approved. What was put into the calendar only
--   then is not in Vikha: it is asked for in Vikha.
-- - updated_at is moved, so its servers take the workspace up anew, without the calendar.
-- - a calendar somebody connects through it after this, or a save of the settings from a page that still shows one, is
--   never read by the version after: the key, the id and the account go at that one's next start.
--
-- A later version drops calendars, calendar_events, time_off.source and the trigger. The way back is
-- supabase/rollbacks/ under the same name.

update workspaces
set settings = jsonb_set(settings, '{timeOff}', '{"calendarId": ""}'::jsonb), updated_at = now()
where settings -> 'timeOff' is distinct from '{"calendarId": ""}'::jsonb;

create function calendars_closed() returns trigger
    language plpgsql
    set search_path = ''
    as $$
begin
    return null;
end;
$$;
comment on function calendars_closed() is 'Keeps no calendar: Vikha reads none any more.';

create trigger calendars_closed before insert on calendars
    for each row execute function calendars_closed();

delete from calendars;

comment on table calendars is 'Empty: one calendar time off was read from, until Vikha read none. Goes in a later version.';
comment on table calendar_events is
    'Empty: one event of a calendar and the time off it became, until Vikha read none. Goes in a later version.';
comment on column time_off.source is
    'The team''s calendar where it came from there, kept by the versions that read one; null for any other.';
