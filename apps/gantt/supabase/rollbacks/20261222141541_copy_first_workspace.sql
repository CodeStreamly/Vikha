-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222141541_copy_first_workspace: takes the first workspace's id out of the copy's mark, its foreign key
-- with it. Every workspace and the mark stay. The version before reads the first as the oldest workspace that was not
-- made empty by a person, so this refuses where that is another one than the mark names; where it is the same one,
-- what the mark said is still said by the workspaces. The migration run again names the first by its own rules; an id
-- they do not find comes back only from the dump.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite.

do $$
begin
    if exists (
        select 1 from public.copy_marks
        where first_workspace_id is distinct from (
            select id from public.workspaces
            where settings ->> 'origin' is distinct from 'made'
            order by created_at, id
            limit 1
        )
    ) then
        raise exception 'copy_marks names this copy''s first workspace, or none; the version before would read another one';
    end if;
end
$$;

alter table public.copy_marks drop column first_workspace_id;
