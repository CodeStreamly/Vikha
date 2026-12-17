-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143537_costs: drops the cost tables in the order their keys allow. Destructive: the costs, their
-- payments and their log go with them, so a copy takes its dump first (`backup`).

drop table if exists public.cost_log;
drop table if exists public.cost_payments;
drop table if exists public.costs;
