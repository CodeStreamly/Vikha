-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261219205339_workspace_required: the primary keys of settings, finance, agent_key, payments, costs,
-- invoices, receipts and cost_payments go back on the id alone (or the owner and the position), the foreign keys of
-- invoices, receipts, payment_log and cost_payments back on the owner's id alone, and workspace_id may be null again
-- on the fourteen tables. It stops while two workspaces hold the same id (two settings rows, a PL-1 or a CO-001 in
-- each), naming the tables: the keys on the id alone could not hold them, and one of the rows would have to go.
-- Nothing is lost otherwise; a row the migration gave its copy's one workspace keeps naming it, as the claim it
-- replaced would have left it. Each step is a catalog change or an index build under an ACCESS EXCLUSIVE lock, in
-- this file's one transaction.

do $$
declare
    keyed constant text[][] := array[
        ['settings', 'id'], ['finance', 'id'], ['agent_key', 'id'], ['payments', 'id'], ['costs', 'id'],
        ['invoices', 'payment_id, position'], ['receipts', 'payment_id, position'],
        ['cost_payments', 'cost_id, position']
    ];
    shared text[] := '{}';
    found  boolean;
    pair   text[];
begin
    foreach pair slice 1 in array keyed loop
        execute format(
            'select exists (select 1 from public.%I group by %s having count(*) > 1)', pair[1], pair[2]
        ) into found;
        if found then
            shared := shared || pair[1];
        end if;
    end loop;
    if cardinality(shared) > 0 then
        raise exception 'two workspaces hold the same id in %; the keys on the id alone could not keep both',
            array_to_string(shared, ', ');
    end if;
end
$$;

alter table invoices drop constraint invoices_payment_id_fkey;
alter table receipts drop constraint receipts_payment_id_fkey;
alter table payment_log drop constraint payment_log_payment_id_fkey;
alter table cost_payments drop constraint cost_payments_cost_id_fkey;
alter table cost_payments drop constraint cost_payments_payment_id_fkey;

alter table settings drop constraint settings_pkey;
alter table settings add constraint settings_pkey primary key (id);
alter table finance drop constraint finance_pkey;
alter table finance add constraint finance_pkey primary key (id);
alter table agent_key drop constraint agent_key_pkey;
alter table agent_key add constraint agent_key_pkey primary key (id);
alter table payments drop constraint payments_pkey;
alter table payments add constraint payments_pkey primary key (id);
alter table costs drop constraint costs_pkey;
alter table costs add constraint costs_pkey primary key (id);
alter table invoices drop constraint invoices_pkey;
alter table invoices add constraint invoices_pkey primary key (payment_id, position);
alter table receipts drop constraint receipts_pkey;
alter table receipts add constraint receipts_pkey primary key (payment_id, position);
alter table cost_payments drop constraint cost_payments_pkey;
alter table cost_payments add constraint cost_payments_pkey primary key (cost_id, position);

alter table invoices add constraint invoices_payment_id_fkey
    foreign key (payment_id) references payments (id) on delete cascade;
alter table receipts add constraint receipts_payment_id_fkey
    foreign key (payment_id) references payments (id) on delete cascade;
alter table payment_log add constraint payment_log_payment_id_fkey
    foreign key (payment_id) references payments (id) on delete cascade;
alter table cost_payments add constraint cost_payments_cost_id_fkey
    foreign key (cost_id) references costs (id) on delete cascade;
alter table cost_payments add constraint cost_payments_payment_id_fkey
    foreign key (payment_id) references payments (id);

do $$
declare
    tables constant text[] := array[
        'settings', 'finance', 'payments', 'invoices', 'receipts', 'payment_log',
        'costs', 'cost_payments', 'cost_log',
        'agent_key', 'agent_clients', 'agent_grants', 'agent_codes', 'agent_tokens'
    ];
    one text;
begin
    foreach one in array tables loop
        execute format('alter table public.%I alter column workspace_id drop not null', one);
        execute format(
            'comment on column public.%I.workspace_id is %L',
            one, 'The workspace this row belongs to; null only until the server fills it at its start.'
        );
    end loop;
end
$$;
