-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Every row of a workspace's data names its workspace (#244, stage 1): the money (payments, their invoices, receipts
-- and log, the finance figures, the procurements, their payments and log), the page's settings, and the AI clients
-- with their grants, codes, tokens and the agent key. Today a copy holds one workspace, so the rows already there are
-- filled with it; a copy whose workspace the server has not made yet keeps them empty, and the server fills them at
-- its next start, once it holds one. A later stage makes the column required and every query name it.
-- Left as they are: nbu_rates (public rates every workspace shares), night_updates and copy_marks (the copy's own),
-- workspace_members and workspace_log (they name their workspace already), and the queue's tables.
-- Per table: a nullable column without a default (a catalog change, no rewrite); a foreign key to workspaces added
-- NOT VALID (no scan, a SHARE ROW EXCLUSIVE lock on both tables), the rows filled, then the key validated (a SHARE
-- UPDATE EXCLUSIVE scan) and an index. All in this file's transaction, on tables of a few thousand rows at most.
-- The way back drops the columns, their keys and indexes go with them (`rollbacks/`).

do $$
declare
    tables constant text[] := array[
        'settings', 'finance', 'payments', 'invoices', 'receipts', 'payment_log',
        'costs', 'cost_payments', 'cost_log',
        'agent_key', 'agent_clients', 'agent_grants', 'agent_codes', 'agent_tokens'
    ];
    held  uuid := case when (select count(*) from public.workspaces) = 1 then (select id from public.workspaces) end;
    one   text;
begin
    foreach one in array tables loop
        execute format('alter table public.%I add column workspace_id uuid', one);
        execute format(
            'alter table public.%I add constraint %I foreign key (workspace_id) references public.workspaces (id) not valid',
            one, one || '_workspace_id_fkey'
        );
        if held is not null then
            execute format('update public.%I set workspace_id = $1', one) using held;
        end if;
        execute format('alter table public.%I validate constraint %I', one, one || '_workspace_id_fkey');
        execute format('create index %I on public.%I (workspace_id)', one || '_workspace_id_idx', one);
        execute format(
            'comment on column public.%I.workspace_id is %L',
            one, 'The workspace this row belongs to; null only until the server fills it at its start.'
        );
    end loop;
end
$$;
