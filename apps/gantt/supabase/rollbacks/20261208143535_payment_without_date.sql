-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143535_payment_without_date: a payment's due date is required again. A payment without one cannot
-- keep its row under that rule, so the rollback stops instead of losing it: give those payments a date, or keep the
-- migration. SET NOT NULL scans the table under an ACCESS EXCLUSIVE lock (a few hundred rows here).

do $$
begin
    if exists (select from public.payments where due_by_contract is null) then
        raise exception 'payments without a due date exist; give each one a date before this rollback';
    end if;
end
$$;

alter table public.payments alter column due_by_contract set not null;
