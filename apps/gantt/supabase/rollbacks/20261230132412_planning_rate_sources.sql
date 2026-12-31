-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230132412_planning_rate_sources: a planning rate says nothing of where it came from, and a workspace has
-- money settings only once it has payments.
-- Neither has a place in the old shape: a rate taken from a source would pass for the workspace's own, and settings
-- without payments would need a moment nobody imported any at. So the rollback stops while a workspace uses either; then
-- the dump is the way back. With none, nothing is lost.
-- SET NOT NULL scans the table under an ACCESS EXCLUSIVE lock (one row a workspace).

do $$
begin
    if exists (select from public.finance where rate_sources <> '{}') then
        raise exception 'a workspace keeps a planning rate taken from a source; keep this migration while any does';
    end if;
    if exists (select from public.finance where since is null) then
        raise exception 'a workspace keeps money settings and has no payments; keep this migration while any does';
    end if;
end
$$;

comment on column public.finance.rates is null;
comment on column public.finance.since is null;
alter table public.finance
    alter column since set not null,
    drop constraint finance_rate_sources_check,
    drop column rate_sources;
