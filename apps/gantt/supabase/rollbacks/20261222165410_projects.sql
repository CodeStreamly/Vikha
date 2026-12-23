-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222165410_projects: drops the projects a workspace knows. The version before makes a project's id from
-- its name, so a project that had another name, or whose id its name does not make, would lose its payments and
-- procurements there: the rollback stops while one is kept, and the dump is the way back. Any other project gets the
-- same id from its name again, so nothing is lost.

do $$
declare
    renamed bigint := (
        select count(*) from public.projects
        where former_names <> '[]'
           or project <> coalesce(nullif(regexp_replace(lower(name), '[^a-z0-9]+', '', 'g'), ''), 'none')
    );
begin
    if renamed > 0 then
        raise exception 'projects holds % renamed project(s); their payments would lose them', renamed;
    end if;
end
$$;

drop table if exists public.projects;
