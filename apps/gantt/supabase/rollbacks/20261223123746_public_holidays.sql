-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223123746_public_holidays: drops the countries from the people's cards, and gives a workspace's country
-- back to the shared settings, where the page kept it. It refuses once any person was given a country, one taken back
-- since too, or once a workspace changed a day of its list, because neither has a place in the old shape; the dump holds
-- them. A workspace with no shared settings yet, or none for the workspace in them, gets them with its country alone.
-- Dropping the column takes an ACCESS EXCLUSIVE lock on person_cards; its check goes with it.

do $$
begin
    if exists (select from public.person_cards where countries <> '[]')
        or exists (select from public.person_card_log where fields_before ? 'countries') then
        raise exception 'person_cards holds a country somebody set; keep this migration while any was';
    end if;
    if exists (
        select from public.workspaces
        where settings -> 'holidays' -> 'off' <> '[]' or settings -> 'holidays' -> 'own' <> '[]'
    ) then
        raise exception 'a workspace changed its public holidays; keep this migration while any did';
    end if;
end
$$;

insert into public.settings (id, workspace_id, value)
select 1, workspaces.id, jsonb_build_object('workspace', jsonb_build_object('holidays', settings -> 'holidays' -> 'country'))
from public.workspaces
where settings ? 'holidays'
on conflict (workspace_id, id) do update
set value = settings.value || jsonb_build_object(
    'workspace', coalesce(settings.value -> 'workspace', '{}') || (excluded.value -> 'workspace'));

update public.workspaces set settings = settings - 'holidays' where settings ? 'holidays';

alter table public.person_cards drop column if exists countries;
