-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223155109_time_off_line_kinds: drops what the team's calendar did in a step of a time off's history, and
-- the check of it, which goes with its column. No line is lost, and each still says it in its summary, in English; the
-- version before does not ask for the kind. Dropping takes an ACCESS EXCLUSIVE lock on time_off_log and rewrites no row.

alter table public.time_off_log drop column if exists kind;
