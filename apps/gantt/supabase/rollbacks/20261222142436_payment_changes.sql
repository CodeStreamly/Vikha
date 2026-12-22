-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222142436_payment_changes: the payments log takes only the receipts' steps again and keeps no earlier
-- terms. A step that changed a payment has no place in the old shape and dropping it would lose who changed the money
-- and what it was, so the rollback stops while any exists; then the dump is the way back. With none, nothing is lost.
-- The check added back scans the log under an ACCESS EXCLUSIVE lock (a small table).

do $$
begin
    if exists (select from public.payment_log where terms_before is not null) then
        raise exception 'the payments log holds changes of payments; keep this migration while any exists';
    end if;
end
$$;

alter table public.payment_log drop constraint payment_log_terms_before_check;
alter table public.payment_log drop constraint payment_log_action_check;
alter table public.payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore'));
alter table public.payment_log drop column terms_before;
