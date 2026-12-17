-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A deleted receipt or procurement is kept, so the «Undo» on the page's note can bring it back exactly as it was
-- (#212). Touches costs, cost_log and payment_log; nothing is dropped but two check constraints, each replaced in the
-- same file by a wider one, so every row already there still passes.
-- - costs.deleted: a deleted procurement keeps its row, its client payments and its id; the store reads only the
--   rows not deleted. A constant default needs no rewrite of the table.
-- - payment_log.removed: on a receipt.delete step, the receipt it removed (the receipts row's columns as JSON); NULL on
--   every other step and on deletes made before this file. A column with no default needs no rewrite either.
-- - Both logs take a restore step, whose comment may be empty: an «Undo» asks no reason, its summary says what it undid.
-- The way back: delete the costs rows where deleted (their log stays) and the log's restore steps, then
-- alter table costs drop column deleted; alter table payment_log drop column removed; and the two checks as they were
-- in 20261208143534_payments.sql and 20261208143537_costs.sql.

alter table costs add column deleted boolean not null default false;

alter table payment_log add column removed jsonb;

alter table payment_log drop constraint payment_log_action_check;
alter table payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete', 'receipt.restore'));
alter table payment_log drop constraint payment_log_comment_check;
alter table payment_log add constraint payment_log_comment_check
    check (comment <> '' or action = 'receipt.restore');

alter table cost_log drop constraint cost_log_action_check;
alter table cost_log add constraint cost_log_action_check
    check (action in ('cost.add', 'cost.edit', 'cost.delete', 'cost.restore'));
alter table cost_log drop constraint cost_log_comment_check;
alter table cost_log add constraint cost_log_comment_check
    check (comment <> '' or action = 'cost.restore');
