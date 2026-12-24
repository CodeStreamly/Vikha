-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223113233_time_off: drops the time off kept in Vikha and its history, the history first since its key
-- names the other. It refuses while any time off is kept, since who asked, who decided and why would be lost and the
-- days would count as worked again; the dump holds them. Dropping takes an ACCESS EXCLUSIVE lock on both tables and
-- on workspaces, whose foreign keys go with them.

do $$
begin
    if exists (select from public.time_off) then
        raise exception 'time_off holds somebody''s time off; keep this migration while any exists';
    end if;
end
$$;

drop table if exists public.time_off_log;
drop table if exists public.time_off;
