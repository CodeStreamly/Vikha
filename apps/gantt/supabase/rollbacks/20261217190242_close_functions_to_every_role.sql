-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217190242_close_functions_to_every_role: every role may call the functions in `public` again, and the
-- app's role grants that on the functions it makes later, as PostgreSQL does by default. Weakens the copy on
-- Supabase (the queue's functions are callable with the anon key), so it runs only together with undoing the
-- migrations after it. The grants the migration revoked from anon and authenticated were none the app gave, so none
-- is given back.

alter default privileges grant execute on functions to public;
grant execute on all functions in schema public to public;
