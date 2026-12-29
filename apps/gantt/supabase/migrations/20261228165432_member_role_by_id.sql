-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A member names their role by its id: a ready role's word, or the id of a role of the workspace's own. Touches
-- workspace_members; no row is added, changed or deleted.
-- The check of four words gives way to one of shape: 1 to 64 characters, and never the owner, whom the workspace's
-- settings name. The words the rows hold are the ids of ready roles, so every row passes it. No foreign key stands
-- behind it: a ready role that was not changed has no row in workspace_roles.
-- Added NOT VALID and then validated (PostgreSQL 17: ALTER TABLE, Notes). Taking the old check off and adding the new
-- one each take an ACCESS EXCLUSIVE lock, held until this file's transaction ends; no row is rewritten.
-- The way back is supabase/rollbacks/ under the same name, which refuses while a member has a role of another word.

alter table workspace_members
    drop constraint workspace_members_role_check,
    add constraint workspace_members_role_check
        check (char_length(role) between 1 and 64 and role <> 'owner') not valid;
alter table workspace_members validate constraint workspace_members_role_check;

comment on column workspace_members.role is
    'The id of the role they have: a ready role''s word, or the key of a role in workspace_roles. Never the owner.';
comment on column workspace_members.access is
    'Where they have the role and what is different for them: {"projects": "all" | [...], "areas": {...}, "except": [...]}, the areas set by hand, or the exceptions by the kind of data that a role taken away left them.';
