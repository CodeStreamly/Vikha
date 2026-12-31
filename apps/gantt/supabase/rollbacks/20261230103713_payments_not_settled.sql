-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261230103713_payments_not_settled: a payment always has an amount, is never in question and is never taken
-- out, and its log takes no line that adds it, takes it out or puts it back.
-- None of that has a place in the old shape: a payment with no amount would get one nobody agreed, one taken out would
-- be expected again, and who did it and why would be lost. So the rollback stops while a payment or a line of the log
-- uses any of it; then the dump is the way back. With none, nothing is lost.
-- SET NOT NULL and each check added back scan their table under an ACCESS EXCLUSIVE lock (small tables).

do $$
begin
    if exists (select from public.payments where num_nonnulls(amount_why, question_on, out_kind) > 0) then
        raise exception 'a payment has no amount, is in question or is taken out; keep this migration while any does';
    end if;
    if exists (
        select from public.payment_log
        where action in ('payment.add', 'payment.out', 'payment.back')
           or (terms_before is not null and (terms_before ->> 'amount' is null or terms_before ? 'question'))
    ) then
        raise exception 'the payments log says of a payment that it was added, had no amount, was in question or was taken out; keep this migration while any line does';
    end if;
end
$$;

alter table public.payment_log
    drop constraint payment_log_terms_before_check,
    drop constraint payment_log_comment_check,
    drop constraint payment_log_action_check;
alter table public.payment_log
    add constraint payment_log_action_check
        check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore',
                          'payment.edit', 'payment.assign', 'payment.restore',
                          'payment.notCome', 'payment.unsaid')),
    add constraint payment_log_comment_check
        check (comment <> '' or action in ('receipt.restore', 'payment.notCome', 'payment.unsaid')),
    add constraint payment_log_terms_before_check
        check ((terms_before is not null) = (action in ('payment.edit', 'payment.assign', 'payment.restore')));
comment on column public.payment_log.terms_before is
    'The terms the payment had before this step, as JSON; null on a step that changed only its receipts.';

comment on column public.payments.amount is null;
alter table public.payments
    drop constraint payments_amount_why_check,
    drop constraint payments_awaited_since_check,
    drop constraint payments_question_check,
    drop constraint payments_out_check;
alter table public.payments
    alter column amount set not null,
    drop column amount_why,
    drop column awaited_since,
    drop column question_on,
    drop column question_by,
    drop column question_at,
    drop column out_kind,
    drop column out_comment,
    drop column out_by,
    drop column out_at;
