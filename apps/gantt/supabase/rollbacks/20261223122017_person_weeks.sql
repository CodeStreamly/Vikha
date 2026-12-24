-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223122017_person_weeks: drops the working weeks from the people's cards. It refuses once any week was set,
-- one taken back since too, because the days somebody works and the history of their change would be lost; the dump
-- holds them. Dropping the column takes an ACCESS EXCLUSIVE lock on person_cards; its check goes with it.

do $$
begin
    if exists (select from public.person_cards where weeks <> '[]')
        or exists (select from public.person_card_log where fields_before ? 'weeks') then
        raise exception 'person_cards holds a working week somebody set; keep this migration while any was';
    end if;
end
$$;

alter table public.person_cards drop column if exists weeks;
