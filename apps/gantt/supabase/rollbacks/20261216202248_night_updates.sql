-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261216202248_night_updates: drops the record of the last night update. Settings then says no night update
-- ran until the next one; nothing else reads it.

drop table if exists public.night_updates;
