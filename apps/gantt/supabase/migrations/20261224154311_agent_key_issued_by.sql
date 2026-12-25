-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The owner of any workspace issues, replaces and removes its agent key in Settings (#417), which says who issued the
-- key kept and when. When is updated_at, which changes with the key alone; who is new here.
-- * agent_key.issued_by: the name of who issued the key, or the command that did; null for a key kept from before, of
--   which nobody recorded it.
-- No row is added, lost or rewritten: the column has no default, so it is null in the rows there, which the check lets
-- through. Adding it takes an ACCESS EXCLUSIVE lock on agent_key, a row a workspace, until this migration's transaction
-- ends. The way back (rollbacks/) stops while a key says who issued it.

alter table agent_key
    add column issued_by text check (issued_by <> '');

comment on column agent_key.issued_by is
    'Who issued the key kept, by name, or the command that did; null for a key from before it was recorded.';
