-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A payment's own terms (project, title, amount, currency, date by contract, terms in days) are changed in Vikha, and
-- an earlier state is put back from the history (#130). Touches payment_log only; no row is changed or deleted.
-- - payment_log.terms_before: on a payment.edit, payment.assign or payment.restore step, the terms the payment had
--   before it, as JSON; NULL on every other step. A nullable column with no default needs no rewrite of the table.
-- - The log takes the three new actions: its check constraint is replaced under its own name by a wider one, so every
--   row already there still passes. The comment check stays as it is: these steps always say why.
-- - payment_log_terms_before_check: a step carries the terms before it exactly when it changed them.
-- Adding a check scans the table under an ACCESS EXCLUSIVE lock; a copy's log is small, and the migrations run in one
-- transaction at the app's start, where a later VALIDATE would release nothing sooner.
-- The way back: supabase/rollbacks/ under the same name.

alter table payment_log add column terms_before jsonb;

alter table payment_log drop constraint payment_log_action_check;
alter table payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore',
                      'payment.edit', 'payment.assign', 'payment.restore'));

alter table payment_log add constraint payment_log_terms_before_check
    check ((terms_before is not null) = (action in ('payment.edit', 'payment.assign', 'payment.restore')));

comment on column payment_log.terms_before is
    'The terms the payment had before this step, as JSON; null on a step that changed only its receipts.';
