-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Row level security on for every table in `public`, and nothing granted on them to Supabase's `anon` and
-- `authenticated`: a table in an exposed schema without it is readable and writable by any role with a grant on it
-- (Supabase: Row Level Security; Securing your API). The app's role owns these tables and is not held by policies
-- (PostgreSQL 17: a table's owner bypasses row security unless FORCE is set), so the app reads and writes as before;
-- with no policy, every other role sees no row. A new table turns it on in its own migration
-- (server/test/architecture/rowSecurity.test.ts).
-- Touches the settings, money, update, agent and pg-boss tables, and schema_migrations, which the app makes before
-- the first migration (src/infrastructure/database/connection.ts); changes no row and no column. The revoke runs only
-- where the roles exist (Supabase's Postgres; a team's copy on plain PostgreSQL has neither) and covers the tables
-- pg-boss made at run time too. A queue's partition pg-boss makes later is reached through its parent `job`, which
-- has it on, and gets no grant: the app's role gives none and has no default privileges.
-- The way back: alter table <each table below> disable row level security; the revoked grants were none the app
-- gave, so nothing is granted again.

alter table public.schema_migrations enable row level security;
alter table public.settings enable row level security;
alter table public.finance enable row level security;
alter table public.payments enable row level security;
alter table public.invoices enable row level security;
alter table public.receipts enable row level security;
alter table public.payment_log enable row level security;
alter table public.nbu_rates enable row level security;
alter table public.costs enable row level security;
alter table public.cost_payments enable row level security;
alter table public.cost_log enable row level security;
alter table public.night_updates enable row level security;
alter table public.agent_key enable row level security;
alter table public.agent_clients enable row level security;
alter table public.agent_grants enable row level security;
alter table public.agent_codes enable row level security;
alter table public.agent_tokens enable row level security;

alter table public.version enable row level security;
alter table public.queue enable row level security;
alter table public.schedule enable row level security;
alter table public.subscription enable row level security;
alter table public.bam enable row level security;
alter table public.job enable row level security;
alter table public.job_common enable row level security;
alter table public.warning enable row level security;
alter table public.queue_stats enable row level security;
alter table public.job_dependency enable row level security;
alter table public.instance enable row level security;

do $$
declare
    role_name text;
begin
    for role_name in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
        execute format('revoke all on all tables in schema public from %I', role_name);
    end loop;
end
$$;
