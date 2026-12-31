-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230102022_other_costs: a cost is a tool, a contractor, another purchase or a fee again, with no category.
-- It refuses while an overhead is kept, a deleted one too, since «Undo» brings that one back: the version before reads
-- no such kind, and the category would be lost. Nothing is lost otherwise, and no row is changed.
-- One ALTER TABLE under an ACCESS EXCLUSIVE lock; the check of the kind reads the rows once. The checks of the category
-- are taken off by name before their column goes.

do $$
begin
    if exists (select 1 from public.costs where kind = 'overhead') then
        raise exception 'costs holds % other cost(s) of the company, which the version before does not read',
            (select count(*) from public.costs where kind = 'overhead');
    end if;
end
$$;

alter table public.costs
    drop constraint costs_overhead_category_check,
    drop constraint costs_category_check,
    drop constraint costs_kind_check,
    drop column category,
    add constraint costs_kind_check check (kind in ('tool', 'contractor', 'other', 'fee'));
comment on column public.costs.kind is null;
