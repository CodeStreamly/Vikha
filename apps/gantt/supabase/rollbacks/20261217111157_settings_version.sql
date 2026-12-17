-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217111157_settings_version: drops the settings' edit counter. The settings themselves stay; only the
-- counter that refuses a save made on an older version is lost, and it starts again at 1 if the migration runs again.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite.

alter table public.settings drop column if exists version;
