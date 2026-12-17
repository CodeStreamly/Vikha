-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143533_settings: drops the settings table. Destructive: the workspace's settings go with it, so a
-- copy takes its dump first (`backup`); a rollback this deep is a fresh install's, never a running copy's.

drop table if exists public.settings;
