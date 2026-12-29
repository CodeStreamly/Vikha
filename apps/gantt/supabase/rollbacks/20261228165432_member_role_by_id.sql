-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261228165432_member_role_by_id: a member's role is one of four words again. It refuses while a member has
-- another role, or exceptions by the kind of data: the version before reads neither, and another role or none of the
-- exceptions would change what the person may do. Nothing is lost otherwise, and no row is changed.

do $$
begin
    if exists (
        select 1 from public.workspace_members
        where role not in ('manager', 'member', 'finance', 'client') or access ? 'except'
    ) then
        raise exception 'workspace_members holds % member(s) whose role or exceptions the version before does not read',
            (select count(*) from public.workspace_members
             where role not in ('manager', 'member', 'finance', 'client') or access ? 'except');
    end if;
end
$$;

alter table public.workspace_members
    drop constraint workspace_members_role_check,
    add constraint workspace_members_role_check check (role in ('manager', 'member', 'finance', 'client'));
comment on column public.workspace_members.role is null;
comment on column public.workspace_members.access is
    'The areas and projects changed by hand over the role: {"areas": {...}, "projects": "all" | [...]}.';
