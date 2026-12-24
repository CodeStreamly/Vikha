-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223101625_logged_receipts: only a delete keeps the receipt it removed again, without its currency. What a
-- receipt was when it was added, and what it was before a change, has no place in the old shape and is said nowhere else
-- but in the step's words, so the rollback stops while any step keeps it; then the dump is the way back. A restore's
-- receipt is the one the delete before it keeps, so it goes and nothing is lost.

do $$
begin
    if exists (select from public.payment_log where added is not null and action <> 'receipt.restore') then
        raise exception 'the payments log keeps receipts added or changed; keep this migration while any exists';
    end if;
end
$$;

comment on column public.payment_log.removed is null;
alter table public.payment_log drop constraint payment_log_receipt_check;
alter table public.payment_log drop column added;
update public.payment_log set removed = removed - 'currency' where removed is not null;
