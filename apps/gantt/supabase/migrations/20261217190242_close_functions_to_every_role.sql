-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- No function or sequence in `public` is open to every role, nor to Supabase's `anon` and `authenticated`: PostgreSQL
-- grants EXECUTE on a new function to PUBLIC, and Supabase exposes a function in `public` through its Data API, so
-- the queue's functions (job_table_run runs the SQL it is given) were callable by anyone with the anon key
-- (Supabase: Database functions → Function privileges; Securing your API → Default privileges). The app's role owns
-- them and keeps EXECUTE as their owner, so the queue works as before.
-- Touches the privileges of pg-boss's functions and of the identity sequences of payment_log and cost_log; changes no
-- row, no table and no function body. The default privileges of the role that runs this (the app's) stop granting
-- EXECUTE to PUBLIC on the functions it creates later, so pg-boss's next version is closed too.
-- The way back: grant execute on all functions in schema public to public; alter default privileges grant execute on
-- functions to public. The anon and authenticated grants were none the app gave, so nothing is granted to them again.

revoke execute on all functions in schema public from public;
alter default privileges revoke execute on functions from public;

do $$
declare
    role_name text;
begin
    for role_name in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
        execute format('revoke all on all functions in schema public from %I', role_name);
        execute format('revoke all on all sequences in schema public from %I', role_name);
    end loop;
end
$$;
