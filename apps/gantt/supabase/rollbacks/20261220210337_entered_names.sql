-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261220210337_entered_names: drops the names the copy was entered by. It refuses while any is kept: a name
-- that took the older `owner@vikha.localhost` address would lose its workspace, and the sign-in page its list.

do $$
begin
    if exists (select 1 from public.entered_names) then
        raise exception 'entered_names holds the names this copy was entered by; keep this migration while any is kept';
    end if;
end
$$;

drop table if exists public.entered_names;
