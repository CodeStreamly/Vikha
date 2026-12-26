-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261226164951_vikha_own_projects: no project is Vikha's own, and a history has no line that made a project.
-- Dropping the columns of an own project would lose its days, and the version before would take the tasks of a tracker's
-- project of the same name for its own, so the rollback stops while any exists; then the dump is the way back. With
-- none, no line says a project was made, and nothing is lost.
-- Dropping a column drops the checks that name it (PostgreSQL 17: ALTER TABLE, DROP COLUMN); setting naming_before not
-- null reads the rows of project_log once. Both tables are held by an ACCESS EXCLUSIVE lock and no row is rewritten.

do $$
begin
    if exists (select from public.projects where is_own) then
        raise exception 'projects holds one made in Vikha itself; keep this migration while any exists';
    end if;
end
$$;

alter table public.project_log
    drop constraint project_log_before_known,
    drop constraint project_log_comment_check,
    drop constraint project_log_action_check,
    add constraint project_log_action_check check (action in ('project.edit', 'project.restore')),
    add constraint project_log_comment_check check (comment <> ''),
    alter column naming_before set not null;
comment on column public.project_log.naming_before is
    'The name, code and former names the project had before this line, as JSON.';

alter table public.projects
    drop column deadline,
    drop column first_day,
    drop column is_own;
