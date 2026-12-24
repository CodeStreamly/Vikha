-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person says that the money of a payment has not come by its day, or takes that back (#444). What was said is a line
-- of the payment's log and nothing else. Touches the checks of payment_log only; no row is changed or deleted.
-- - The log takes the two new actions, payment.notCome and payment.unsaid: its action check is replaced under its own
--   name by a wider one, so every row already there still passes.
-- - Neither asks a reason, their summary says it all: the comment check is replaced the same way.
-- - payment_log_terms_before_check stays: these lines change no terms and carry none.
-- Adding a check scans the table, with no rewrite, under an ACCESS EXCLUSIVE lock; a copy's log is small, and the
-- migrations run in one transaction at the app's start, where a later VALIDATE would release nothing sooner.
-- The way back: supabase/rollbacks/ under the same name.

alter table payment_log drop constraint payment_log_action_check;
alter table payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore',
                      'payment.edit', 'payment.assign', 'payment.restore',
                      'payment.notCome', 'payment.unsaid'));

alter table payment_log drop constraint payment_log_comment_check;
alter table payment_log add constraint payment_log_comment_check
    check (comment <> '' or action in ('receipt.restore', 'payment.notCome', 'payment.unsaid'));
