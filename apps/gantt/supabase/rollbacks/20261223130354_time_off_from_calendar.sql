-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223130354_time_off_from_calendar: drops what was taken in from the calendars, then the calendars, since
-- the events' key names them, then where time off came from, and puts back the narrower check of who decided. It
-- refuses once any calendar was read: which events were taken in would be lost, so the version before would count them
-- a second time beside the time off they became; the dump holds them. Dropping takes an ACCESS EXCLUSIVE lock on both
-- tables, and on time_off and workspaces, which their keys name; the check reads each row of time_off once.

do $$
begin
    if exists (select from public.calendars) or exists (select from public.time_off where source is not null) then
        raise exception 'time off was taken in from a calendar; keep this migration while any was';
    end if;
end
$$;

drop table if exists public.calendar_events;
drop table if exists public.calendars;

alter table public.time_off
    drop constraint if exists time_off_decided_by_somebody,
    add constraint time_off_decided_by_somebody check (
        case state when 'asked' then decided_by is null when 'withdrawn' then true else decided_by is not null end
    ),
    drop column if exists source;
comment on column public.time_off.decided_by is
    'Who decided on it last, by their id on the chart; null while nobody did.';
