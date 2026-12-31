-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A payment is added in Vikha, may have no amount yet, may be in question, and is taken out and put back (#564).
-- Touches payments and payment_log; no row is changed or deleted, and every row already there passes the new checks.
-- - payments.amount may be null; then amount_why says why, and awaited_since since what day the client works it out.
-- - payments.question_*: what a payment in question depends on, who said so and when; all three or none.
-- - payments.out_*: how a payment was taken out, why, by whom and when; all four or none. It is never deleted.
-- - The log takes payment.add, payment.out and payment.back: its action check is replaced under its own name by a
--   wider one. Adding a payment, putting it back and answering its question ask no reason: the comment check is
--   replaced the same way; an answer is an edit that keeps no terms, only the question it ended.
-- - payment_log_terms_before_check: a payment put back keeps how it was taken out, as an edit keeps the terms before.
-- Dropping NOT NULL and adding a column that may be null, with no default, rewrite nothing. Adding a check scans the
-- table under an ACCESS EXCLUSIVE lock held until this migration's transaction ends (PostgreSQL 17: ALTER TABLE);
-- a copy's payments and their log are small, so the checks are made at once. A check that comes to null passes.
-- The way back: supabase/rollbacks/ under the same name; it stops while anything of this is in use.

alter table payments
    alter column amount drop not null,
    add column amount_why text,
    add column awaited_since date,
    add column question_on text,
    add column question_by text,
    add column question_at timestamp,
    add column out_kind text,
    add column out_comment text,
    add column out_by text,
    add column out_at timestamp;

alter table payments
    add constraint payments_amount_why_check
        check ((amount is null) = (amount_why is not null) and amount_why in ('notAgreed', 'client')),
    add constraint payments_awaited_since_check
        check ((awaited_since is not null) = (amount_why is not distinct from 'client')),
    add constraint payments_question_check
        check (num_nonnulls(question_on, question_by, question_at) in (0, 3) and question_on <> ''),
    add constraint payments_out_check
        check (num_nonnulls(out_kind, out_comment, out_by, out_at) in (0, 4)
               and out_kind in ('wontCome', 'mistake') and out_comment <> '');

comment on column payments.amount is
    'What the client pays, in the payment''s currency; null while nobody knows it, and then amount_why says why.';
comment on column payments.amount_why is
    'Why there is no amount: notAgreed, or client while the client works it out; null when there is one.';
comment on column payments.awaited_since is
    'The day the amount the client works out is awaited since; null for any other payment.';
comment on column payments.question_on is
    'What a payment in question depends on; null while nobody doubts that it comes.';
comment on column payments.question_by is 'The person who put the payment in question; null with question_on.';
comment on column payments.question_at is
    'When it was put in question, in the team''s time zone; null with question_on.';
comment on column payments.out_kind is
    'How the payment was taken out: wontCome, or mistake for one added by mistake; null for one that stands.';
comment on column payments.out_comment is 'Why it was taken out; null with out_kind.';
comment on column payments.out_by is 'The person who took it out; null with out_kind.';
comment on column payments.out_at is 'When it was taken out, in the team''s time zone; null with out_kind.';

alter table payment_log
    drop constraint payment_log_action_check,
    drop constraint payment_log_comment_check,
    drop constraint payment_log_terms_before_check,
    add constraint payment_log_action_check
        check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore',
                          'payment.edit', 'payment.assign', 'payment.restore',
                          'payment.notCome', 'payment.unsaid',
                          'payment.add', 'payment.out', 'payment.back')),
    add constraint payment_log_comment_check
        check (comment <> ''
               or action in ('receipt.restore', 'payment.notCome', 'payment.unsaid', 'payment.add', 'payment.back')
               or (action = 'payment.edit' and not terms_before ? 'title')),
    add constraint payment_log_terms_before_check
        check ((terms_before is not null)
               = (action in ('payment.edit', 'payment.assign', 'payment.restore', 'payment.back')));

comment on column payment_log.terms_before is
    'What this step changed, as it was before, as JSON: the payment''s terms, the question it alone ended, or how the payment it put back was taken out; null on every other step.';
