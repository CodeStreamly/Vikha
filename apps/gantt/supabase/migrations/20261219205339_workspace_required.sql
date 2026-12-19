-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Every row of a workspace's data names its workspace, and each workspace keys its own (#244, stage 2b-ii): the
-- money (payments, their invoices, receipts and log, the finance figures, the procurements, their payments and log),
-- the page's settings, and the AI clients with their grants, codes, tokens and the agent key.
-- 1. workspace_id turns NOT NULL on those fourteen tables. A row that still names no workspace was written before the
--    copy's workspace was made, which used to claim it: in a copy that holds one workspace it is given to it here, as
--    that claim did. In a copy that holds none, or more than one, no workspace can be told to be its own, and nothing
--    is deleted: the migration stops, naming the tables, and the upgrade goes back to the version before with its dump
--    (deploy/upgrade.sh). Signing in there makes the copy's workspace, which claims the rows; the next upgrade passes.
-- 2. The keys on the id alone move to the workspace under their own names: the primary keys of settings, finance,
--    agent_key, payments and costs on (workspace_id, id); of invoices and receipts on (workspace_id, payment_id,
--    position); of cost_payments on (workspace_id, cost_id, position); and the foreign keys of invoices, receipts,
--    payment_log and cost_payments to payments and costs on (workspace_id, ...), each as it was on delete. The unique
--    keys stage 2b-i added on (workspace_id, id) stay beside the primary keys: dropping one would be a change a copy
--    must act on.
-- Every migration runs in the app's one transaction, so each table is held under an ACCESS EXCLUSIVE lock until the
-- commit whatever the order; the column is set NOT NULL directly (one scan of a table of a few thousand rows at most),
-- since a CHECK validated first saves that scan only when it is committed on its own, before. The way back puts the
-- keys on the id again and lets the column be null; it stops while two workspaces hold the same id (`rollbacks/`).

do $$
declare
    tables constant text[] := array[
        'settings', 'finance', 'payments', 'invoices', 'receipts', 'payment_log',
        'costs', 'cost_payments', 'cost_log',
        'agent_key', 'agent_clients', 'agent_grants', 'agent_codes', 'agent_tokens'
    ];
    held    bigint := (select count(*) from public.workspaces);
    unnamed text[] := '{}';
    found   boolean;
    one     text;
begin
    foreach one in array tables loop
        execute format('select exists (select 1 from public.%I where workspace_id is null)', one) into found;
        if found then
            unnamed := unnamed || one;
        end if;
    end loop;
    if cardinality(unnamed) > 0 and held <> 1 then
        raise exception 'rows of % name no workspace and the copy holds % workspaces; sign in on the version before, so the copy''s workspace claims them, then upgrade again',
            array_to_string(unnamed, ', '), held;
    end if;
    foreach one in array unnamed loop
        execute format('update public.%I set workspace_id = (select id from public.workspaces) where workspace_id is null', one);
    end loop;
    foreach one in array tables loop
        execute format('alter table public.%I alter column workspace_id set not null', one);
        execute format(
            'comment on column public.%I.workspace_id is %L',
            one, 'The workspace this row belongs to.'
        );
    end loop;
end
$$;

alter table invoices drop constraint invoices_payment_id_fkey;
alter table receipts drop constraint receipts_payment_id_fkey;
alter table payment_log drop constraint payment_log_payment_id_fkey;
alter table cost_payments drop constraint cost_payments_cost_id_fkey;
alter table cost_payments drop constraint cost_payments_payment_id_fkey;

alter table settings drop constraint settings_pkey;
alter table settings add constraint settings_pkey primary key (workspace_id, id);
alter table finance drop constraint finance_pkey;
alter table finance add constraint finance_pkey primary key (workspace_id, id);
alter table agent_key drop constraint agent_key_pkey;
alter table agent_key add constraint agent_key_pkey primary key (workspace_id, id);
alter table payments drop constraint payments_pkey;
alter table payments add constraint payments_pkey primary key (workspace_id, id);
alter table costs drop constraint costs_pkey;
alter table costs add constraint costs_pkey primary key (workspace_id, id);
alter table invoices drop constraint invoices_pkey;
alter table invoices add constraint invoices_pkey primary key (workspace_id, payment_id, position);
alter table receipts drop constraint receipts_pkey;
alter table receipts add constraint receipts_pkey primary key (workspace_id, payment_id, position);
alter table cost_payments drop constraint cost_payments_pkey;
alter table cost_payments add constraint cost_payments_pkey primary key (workspace_id, cost_id, position);

alter table invoices add constraint invoices_payment_id_fkey
    foreign key (workspace_id, payment_id) references payments (workspace_id, id) on delete cascade;
alter table receipts add constraint receipts_payment_id_fkey
    foreign key (workspace_id, payment_id) references payments (workspace_id, id) on delete cascade;
alter table payment_log add constraint payment_log_payment_id_fkey
    foreign key (workspace_id, payment_id) references payments (workspace_id, id) on delete cascade;
alter table cost_payments add constraint cost_payments_cost_id_fkey
    foreign key (workspace_id, cost_id) references costs (workspace_id, id) on delete cascade;
alter table cost_payments add constraint cost_payments_payment_id_fkey
    foreign key (workspace_id, payment_id) references payments (workspace_id, id);
