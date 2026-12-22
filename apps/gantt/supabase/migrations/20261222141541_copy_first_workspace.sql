-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The copy's mark names the copy's first workspace (#438): copy_marks.first_workspace_id. The server writes it in the
-- transaction that keeps the first workspace; it is null once that workspace is deleted, and names the next one kept
-- as the first after every workspace was deleted.
-- A copy already marked gets it from what it kept:
-- * the workspace made at the very moment of the mark: both are written in one transaction, whose now() is one value,
--   and a copy from before the mark took the moment from its only workspace;
-- * else one made before demos were made beside the first (#379), which is when entered_names was applied, and not
--   made empty by a person: until then every such workspace was kept as the first;
-- * else none: the first was deleted, or nothing the copy kept says which one it is.
-- A new column that may be null, and one row filled; no row is deleted. The foreign key empties the column when its
-- workspace is deleted. Adding it takes a SHARE ROW EXCLUSIVE lock on workspaces and an ACCESS EXCLUSIVE one on
-- copy_marks, of one row at most, until the app's one transaction ends.
-- The way back (rollbacks/) takes the column away.

alter table copy_marks add column first_workspace_id uuid references workspaces (id) on delete set null;

update copy_marks set first_workspace_id = (
    select held.id from workspaces held
    where held.settings ->> 'origin' is distinct from 'made'
        and (
            held.created_at = copy_marks.first_workspace_at
            or held.created_at < (
                select applied_at from schema_migrations where version = '20261220210337_entered_names'
            )
        )
    order by held.created_at, held.id
    limit 1
);

comment on column copy_marks.first_workspace_id is
    'The copy''s first workspace; null once it was deleted, until every workspace is and a next first one is kept.';
