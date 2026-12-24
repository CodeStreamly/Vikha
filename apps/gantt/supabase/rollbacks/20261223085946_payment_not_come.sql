-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223085946_payment_not_come: the payments log takes no line that says whether the money has come. Such a
-- line has no place in the old shape and dropping it would lose who said it and when, so the rollback stops while any
-- exists; then the dump is the way back. With none, nothing is lost.
-- Each check added back scans the log under an ACCESS EXCLUSIVE lock (a small table).

do $$
begin
    if exists (select from public.payment_log where action in ('payment.notCome', 'payment.unsaid')) then
        raise exception 'the payments log says of money that it has not come; keep this migration while any exists';
    end if;
end
$$;

alter table public.payment_log drop constraint payment_log_comment_check;
alter table public.payment_log add constraint payment_log_comment_check
    check (comment <> '' or action = 'receipt.restore');
alter table public.payment_log drop constraint payment_log_action_check;
alter table public.payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore',
                      'payment.edit', 'payment.assign', 'payment.restore'));
