-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Public holidays follow each person's country (#425).
-- - person_cards.countries, new: whose public holidays are a person's days off, from a day on, as a list of
--   {"from": "2026-12-28", "country": "PL"}, the earliest first; null is the workspace's country, "none" no holidays.
--   They are changed with the card, over the same version and in the same history, as its weeks are.
-- - workspaces.settings gains "holidays": {"country", "off", "own"}, the workspace's country with the listed days it works
--   on and the days it adds. Until now the page alone kept the country, in the shared settings (settings.value,
--   "workspace" -> "holidays"), where the server never read it: it is copied over from there, a country Vikha has no
--   list for left out. What the shared settings hold stays; the page reads the country from the workspace from now on.
-- The new column takes an ACCESS EXCLUSIVE lock on person_cards until this migration's transaction ends. Its default is a
-- constant, so no row is rewritten; the check reads each row once. The update locks the rows of the workspaces it
-- changes. A copy with no country kept counts no public holidays, as it did.
-- The way back (rollbacks/) stops while anything was set that has no place in the old shape.

alter table person_cards
    add column countries jsonb not null default '[]'
        constraint person_cards_countries_listed check (jsonb_typeof(countries) = 'array');
comment on column person_cards.countries is
    'The countries set for them, the earliest first: from which day whose public holidays are their days off.';

update workspaces
set settings = workspaces.settings || jsonb_build_object('holidays', jsonb_build_object(
    'country', kept.value -> 'workspace' -> 'holidays',
    'off', jsonb_build_array(),
    'own', jsonb_build_array()))
from settings as kept
where kept.workspace_id = workspaces.id
  and kept.value -> 'workspace' ->> 'holidays' in ('UA', 'PL', 'DE', 'GB', 'US');
