-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person makes a project in Vikha itself, with no project of a tracker behind it (#136). Touches projects and
-- project_log; no row is added, changed or deleted.
-- - projects.is_own: that the project is Vikha's own; false in every row there. projects.first_day and
--   projects.deadline: its days, kept only for an own project, whose deadline may be none. An own project has no source.
-- - project_log takes the action project.add, the making of a project: its line has nothing before it, and may give no
--   reason. Every other line has both, as until now.
-- The new columns have a constant default or none, so no row is rewritten; each check reads the rows of its table once
-- (PostgreSQL 17: 5.7.1, ALTER TABLE). Both tables are held by an ACCESS EXCLUSIVE lock until this migration's
-- transaction ends; a workspace has a few dozen projects. The way back is supabase/rollbacks/ under the same name.

alter table projects
    add column is_own boolean not null default false,
    add column first_day date,
    add column deadline date,
    add constraint projects_own_has_days check (
        case
            when is_own then first_day is not null and (deadline is null or deadline >= first_day)
            else first_day is null and deadline is null
        end
    ),
    add constraint projects_own_has_no_source check (not is_own or sources = '[]');
comment on column projects.is_own is 'Made in Vikha itself: no project of a tracker stands behind it.';
comment on column projects.first_day is 'The day an own project starts; null for any other.';
comment on column projects.deadline is 'The day an own project is due; null when it has none, and for any other project.';

alter table project_log
    alter column naming_before drop not null,
    drop constraint project_log_action_check,
    drop constraint project_log_comment_check,
    add constraint project_log_action_check check (action in ('project.add', 'project.edit', 'project.restore')),
    add constraint project_log_comment_check check (comment <> '' or action = 'project.add'),
    add constraint project_log_before_known check ((naming_before is null) = (action = 'project.add'));
comment on column project_log.naming_before is
    'The name, code and former names the project had before this line, and an own project''s days, as JSON; null on the line that made it.';
