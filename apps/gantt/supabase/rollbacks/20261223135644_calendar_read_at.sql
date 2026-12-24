-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223135644_calendar_read_at: drops when each calendar was last read. Nothing a person entered is lost, and
-- the version before does not ask for it. Dropping takes an ACCESS EXCLUSIVE lock on calendars and rewrites no row.

alter table public.calendars drop column if exists read_at;
comment on column public.calendars.updated_at is 'When something was last taken in from it after the first reading.';
