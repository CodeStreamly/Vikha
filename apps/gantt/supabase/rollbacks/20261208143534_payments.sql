-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143534_payments: drops the money tables in the order their keys allow. Destructive: payments,
-- invoices, receipts, their log, the finance row and the cached rates go with them, so a copy takes its dump first
-- (`backup`); a rollback this deep is a fresh install's, never a running copy's.

drop table if exists public.nbu_rates;
drop table if exists public.payment_log;
drop table if exists public.receipts;
drop table if exists public.invoices;
drop table if exists public.payments;
drop table if exists public.finance;
