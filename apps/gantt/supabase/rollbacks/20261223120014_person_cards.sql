-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223120014_person_cards: drops the people's cards with their history and the notes on them, the history
-- first since its key names the cards. It refuses while any card or note is kept, since how a person is reached, what
-- they agreed to, who changed it and what a colleague wrote would be lost; the dump holds them. Dropping takes an
-- ACCESS EXCLUSIVE lock on the three tables and on workspaces, whose foreign keys go with them.

do $$
begin
    if exists (select from public.person_cards) then
        raise exception 'person_cards holds somebody''s card; keep this migration while any exists';
    end if;
    if exists (select from public.person_notes) then
        raise exception 'person_notes holds somebody''s note; keep this migration while any exists';
    end if;
end
$$;

drop table if exists public.person_card_log;
drop table if exists public.person_cards;
drop table if exists public.person_notes;
