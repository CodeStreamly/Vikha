-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223094737_problem_decisions: drops the tables of what people decided about the problems, with their
-- indexes and the sequences behind their places. It refuses while a row is kept in any of them, since who decided what and
-- why would be lost and the problems said not to be ones would be listed again; the dump holds them. Dropping takes an
-- ACCESS EXCLUSIVE lock on each table dropped.

do $$
begin
    if exists (select from public.problem_checks)
        or exists (select from public.problem_dismissals)
        or exists (select from public.item_marks) then
        raise exception 'problem_checks, problem_dismissals or item_marks holds a decision; keep this migration while any exists';
    end if;
end
$$;

drop table if exists public.problem_checks;
drop table if exists public.problem_dismissals;
drop table if exists public.item_marks;
