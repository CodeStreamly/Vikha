-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The shared settings get a version, raised by one on every save, so a save sent on an older one is refused with what
-- changed instead of overwriting a colleague's change (optimistic locking, Docs/Stack.md → Concurrent edits).
-- Touches settings only: the row already there starts at 1, as if saved once. A constant default needs no rewrite of
-- the table. The way back is alter table settings drop column version; no other data is lost.

alter table settings add column version integer not null default 1 check (version >= 1);
