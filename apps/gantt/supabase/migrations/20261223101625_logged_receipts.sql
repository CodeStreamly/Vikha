-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A line of a payment's history keeps the receipt it changed, as it was and as it became, so the page tells the change
-- from its values in the reader's language and not only in the words of whoever made it (#458). Touches payment_log
-- only; nothing is dropped, and a value already kept only gains its currency.
-- - payment_log.added: the receipt as a step made it, on a receipt.add, receipt.restore or receipt.edit step.
-- - payment_log.removed, until now on a receipt.delete step only, is on a receipt.edit step too: the receipt before it.
--   Steps made before this file say it only where it was kept: a delete, and the restore after it.
-- - Both name the currency the receipt was in: a payment may change its own once its receipts are gone. For the ones
--   already kept it is the currency before the next change of the payment's terms, else the payment's own.
-- - payment_log_receipt_check: a step carries the sides its action has, and an edit both or neither.
-- The nullable column needs no rewrite of the table. Adding a check scans it under an ACCESS EXCLUSIVE lock; a copy's
-- log is small, and the migrations run in one transaction at the app's start.
-- The way back: supabase/rollbacks/ under the same name.

alter table payment_log add column added jsonb;

alter table payment_log add constraint payment_log_receipt_check
    check (case action
        when 'receipt.add' then removed is null
        when 'receipt.restore' then removed is null
        when 'receipt.edit' then (removed is null) = (added is null)
        when 'receipt.delete' then added is null
        else removed is null and added is null
    end);

update payment_log as kept
set removed = kept.removed || jsonb_build_object('currency', coalesce(
    (select later.terms_before ->> 'currency'
     from payment_log as later
     where later.workspace_id = kept.workspace_id
       and later.payment_id = kept.payment_id
       and later.terms_before is not null
       and (later.at, later.id) > (kept.at, kept.id)
     order by later.at, later.id
     limit 1),
    (select payments.currency
     from payments
     where payments.workspace_id = kept.workspace_id and payments.id = kept.payment_id)))
where kept.removed is not null;

update payment_log as restored
set added = (
    select earlier.removed
    from payment_log as earlier
    where earlier.workspace_id = restored.workspace_id
      and earlier.payment_id = restored.payment_id
      and (earlier.at, earlier.id) < (restored.at, restored.id)
    order by earlier.at desc, earlier.id desc
    limit 1)
where restored.action = 'receipt.restore';

comment on column payment_log.removed is
    'The receipt as it was before this step deleted or changed it, as JSON with its currency; null on every other step.';
comment on column payment_log.added is
    'The receipt as this step added, restored or changed it, as JSON with its currency; null on every other step.';
