-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261218092408_copy_marks: drops the copy's mark. It refuses while the mark says the copy had a workspace
-- that is now deleted, since without it the next start would draft that workspace again from the environment; while
-- the copy holds its workspace the mark says nothing the workspaces table does not.

do $$
begin
    if exists (select 1 from public.copy_marks) and not exists (select 1 from public.workspaces) then
        raise exception 'copy_marks says this copy''s workspace was deleted; without it a start would draft one again';
    end if;
end
$$;

drop table if exists public.copy_marks;
