-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222174934_project_changes: projects have no code and keep no history of what they were called. Dropping
-- a code or a line of the history would lose who renamed a project, why, and what it was called, so the rollback stops
-- while any exists; then the dump is the way back. With none, nothing is lost.
-- Dropping the column drops its check and its unique key with it (PostgreSQL 17: ALTER TABLE, DROP COLUMN).

do $$
begin
    if exists (select from public.project_log) or exists (select from public.projects where code is not null) then
        raise exception 'projects hold a code or a history; keep this migration while any exists';
    end if;
end
$$;

drop table public.project_log;
alter table public.projects drop column code;
