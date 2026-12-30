-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230082216_copy_backed_up_at: takes the moment the copy's data was last saved out of the copy's mark. The
-- mark and every workspace stay. Refuses once there is such a moment: nothing else keeps it, and Settings would say
-- that the data was never saved.
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite.

do $$
begin
    if exists (select 1 from public.copy_marks where backed_up_at is not null) then
        raise exception 'copy_marks says when this copy''s data was last saved; without it that is lost';
    end if;
end
$$;

alter table public.copy_marks drop column backed_up_at;
