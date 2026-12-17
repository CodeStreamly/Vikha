-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217183526_row_level_security: row level security off again on every table it turned it on. Weakens the
-- copy on Supabase: a table without it is open to any role holding a grant on it, so this runs only together with
-- undoing the migrations after it. The grants the migration revoked from anon and authenticated were none the app
-- gave, so none is given back. Each statement takes a brief ACCESS EXCLUSIVE lock.

alter table public.instance disable row level security;
alter table public.job_dependency disable row level security;
alter table public.queue_stats disable row level security;
alter table public.warning disable row level security;
alter table public.job_common disable row level security;
alter table public.job disable row level security;
alter table public.bam disable row level security;
alter table public.subscription disable row level security;
alter table public.schedule disable row level security;
alter table public.queue disable row level security;
alter table public.version disable row level security;
alter table public.agent_tokens disable row level security;
alter table public.agent_codes disable row level security;
alter table public.agent_grants disable row level security;
alter table public.agent_clients disable row level security;
alter table public.agent_key disable row level security;
alter table public.night_updates disable row level security;
alter table public.cost_log disable row level security;
alter table public.cost_payments disable row level security;
alter table public.costs disable row level security;
alter table public.nbu_rates disable row level security;
alter table public.payment_log disable row level security;
alter table public.receipts disable row level security;
alter table public.invoices disable row level security;
alter table public.payments disable row level security;
alter table public.finance disable row level security;
alter table public.settings disable row level security;
alter table public.schema_migrations disable row level security;
