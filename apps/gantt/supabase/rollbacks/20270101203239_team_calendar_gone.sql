-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20270101203239_team_calendar_gone: takes away the trigger that lets no calendar be kept, so the version before
-- can connect one again, and says again what the two tables and time_off.source are for.
--
-- It brings back the shape, never what was erased: the id of the calendar, the account that connected it, its key or
-- secret address, and which event each time off came from. Only the dump taken before the update holds them. No row is
-- changed here, and every time off stays as it is. So a calendar connected again is read as for the first time: a
-- time off still asked or approved on the same days and hours is known again and not doubled, one declined or withdrawn in
-- Vikha since comes in again as approved, and one moved in Vikha comes in again, approved, on the calendar's days. Look
-- those through.
--
-- Dropping the trigger takes an ACCESS EXCLUSIVE lock on calendars until the transaction ends (PostgreSQL 17: DROP
-- TRIGGER); the table is empty.

drop trigger if exists calendars_closed on public.calendars;
drop function if exists public.calendars_closed();

comment on table public.calendars is 'One calendar the workspace''s time off was read from.';
comment on table public.calendar_events is
    'One event of a calendar taken in for a person, and the time off it became.';
comment on column public.time_off.source is
    'Where it came from when nobody entered it in Vikha: the team''s calendar; null for any other.';
