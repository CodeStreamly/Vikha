-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217150841_deleted_money_kept: a deleted cost is gone again instead of kept, a deleted receipt keeps no
-- copy in its log, and the log takes no restore. A deleted cost would come back as a live one once its flag is gone,
-- and a restore line or a kept copy has no place in the old shape, so the rollback stops instead of changing their
-- meaning: while any exists, keep the migration. Each check constraint added back scans its table under an ACCESS
-- EXCLUSIVE lock (small tables).

do $$
begin
    if exists (select from public.costs where deleted) then
        raise exception 'deleted costs are kept; keep this migration while any exists';
    end if;
    if exists (select from public.payment_log where removed is not null or action = 'receipt.restore') then
        raise exception 'the payments log holds kept receipts or restores; keep this migration while any exists';
    end if;
    if exists (select from public.cost_log where action = 'cost.restore') then
        raise exception 'the costs log holds restores; keep this migration while any exists';
    end if;
end
$$;

alter table public.cost_log drop constraint cost_log_comment_check;
alter table public.cost_log add constraint cost_log_comment_check check (comment <> '');
alter table public.cost_log drop constraint cost_log_action_check;
alter table public.cost_log add constraint cost_log_action_check
    check (action in ('cost.add', 'cost.edit', 'cost.delete'));
alter table public.payment_log drop constraint payment_log_comment_check;
alter table public.payment_log add constraint payment_log_comment_check check (comment <> '');
alter table public.payment_log drop constraint payment_log_action_check;
alter table public.payment_log add constraint payment_log_action_check
    check (action in ('receipt.add', 'receipt.edit', 'receipt.delete'));
alter table public.payment_log drop column removed;
alter table public.costs drop column deleted;
