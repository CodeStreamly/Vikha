-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261227200821_agent_in_histories: drops the agent of each history's lines, with its check. It refuses while a
-- line names an agent its words do not, since that would be lost; the lines whose words say so lose nothing. Dropping a
-- column takes an ACCESS EXCLUSIVE lock on its table (PostgreSQL 17: ALTER TABLE) until the transaction ends.

do $$
begin
    if exists (
        select from (
            select agent, summary from public.payment_log
            union all select agent, summary from public.cost_log
            union all select agent, summary from public.project_log
            union all select agent, summary from public.time_off_log
            union all select agent, summary from public.person_card_log
        ) as line
        where line.agent is not null and line.summary !~ '^Agent( on behalf of .+)?: '
    ) then
        raise exception 'a history holds a line that an agent made; keep this migration while any does';
    end if;
end
$$;

alter table public.payment_log
    drop column if exists agent;
alter table public.cost_log
    drop column if exists agent;
alter table public.project_log
    drop column if exists agent;
alter table public.time_off_log
    drop column if exists agent;
alter table public.person_card_log
    drop column if exists agent;
