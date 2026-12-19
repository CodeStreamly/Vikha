-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261219153802_rows_name_their_workspace: drops the workspace each row names from the money, the page's
-- settings and the AI clients' tables. It refuses while the copy holds more than one workspace, since the rows could
-- then no longer be told apart; with one, nothing is lost (every row is that workspace's).
-- Dropping a column is a catalog change under a brief ACCESS EXCLUSIVE lock, no rewrite; its key and index go with it.

do $$
declare
    tables constant text[] := array[
        'settings', 'finance', 'payments', 'invoices', 'receipts', 'payment_log',
        'costs', 'cost_payments', 'cost_log',
        'agent_key', 'agent_clients', 'agent_grants', 'agent_codes', 'agent_tokens'
    ];
    one text;
begin
    if (select count(*) from public.workspaces) > 1 then
        raise exception 'the copy holds % workspaces; their rows could no longer be told apart',
            (select count(*) from public.workspaces);
    end if;
    foreach one in array tables loop
        execute format('alter table public.%I drop column if exists workspace_id', one);
    end loop;
end
$$;
