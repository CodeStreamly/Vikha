-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Each person has a working week of their own (#424): which days they work and how many hours on each, from a day on.
-- One new column of person_cards, since the weeks are changed with the card, over the same version and in the same
-- history: a list of {"from": "2026-12-28", "hours": [8, 8, 8, 8, 4, 0, 0]}, the earliest first, the hours from Monday.
-- They are read and written only as a whole, with the card, so they are a list and no table of their own.
-- The column takes an ACCESS EXCLUSIVE lock on person_cards until this migration's transaction ends. Its default is a
-- constant, so no row is rewritten; the check reads each row once. A card kept before has no week set: its person works
-- Monday to Friday as they did. Nothing kept is changed. The way back (rollbacks/) stops while any week was set.

alter table person_cards
    add column weeks jsonb not null default '[]'
        constraint person_cards_weeks_listed check (jsonb_typeof(weeks) = 'array');
comment on column person_cards.weeks is
    'The working weeks set for them, the earliest first: from which day, and the hours of its seven days from Monday.';
