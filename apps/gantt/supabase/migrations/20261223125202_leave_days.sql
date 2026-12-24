-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person's days of leave a year are kept with their card (#426), changed over the same version and in the same history.
-- One new column of person_cards, a number to a tenth or null: nobody set it, so nothing is counted. What is used and
-- left is never kept: it follows from the approved leave, the days the person works and their public holidays.
-- The column takes an ACCESS EXCLUSIVE lock on person_cards until this migration's transaction ends. It has no default,
-- so no row is rewritten; the check reads each row once. Nothing kept is changed: a card kept before counts no leave.
-- The way back (rollbacks/) stops while any days were set.

alter table person_cards
    add column leave_days numeric(4, 1)
        constraint person_cards_leave_in_a_year check (leave_days between 0 and 366);
comment on column person_cards.leave_days is
    'Their days of leave a year; null: not counted. Only for them and for who may edit time off.';
