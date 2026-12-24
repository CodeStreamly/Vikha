-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223125202_leave_days: drops the days of leave a year from the people's cards. It refuses once any were set,
-- ones taken back since too, because they and the history of their change would be lost; the dump holds them. Dropping
-- the column takes an ACCESS EXCLUSIVE lock on person_cards; its check goes with it.

do $$
begin
    if exists (select from public.person_cards where leave_days is not null)
        or exists (select from public.person_card_log where fields_before ? 'leave') then
        raise exception 'person_cards holds days of leave somebody set; keep this migration while any were';
    end if;
end
$$;

alter table public.person_cards drop column if exists leave_days;
