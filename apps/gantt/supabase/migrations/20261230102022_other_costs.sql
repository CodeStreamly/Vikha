-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The company's other costs are kept beside its procurements and fees: a cost may be of the kind `overhead`, and has its
-- category then. Touches costs; no row is added, changed or deleted.
-- The kinds kept so far stay as they are and have no category, so every row there is passes the three checks: the kind
-- is one of five, the category one of seven, and an overhead, and nothing else, has a category.
-- One ALTER TABLE, so the rows are read once (PostgreSQL 17: ALTER TABLE, Notes). It takes an ACCESS EXCLUSIVE lock on
-- costs until this file's transaction ends; the new column is null in every row and none is rewritten.
-- The way back is supabase/rollbacks/ under the same name, which refuses while an overhead is kept.

alter table costs
    add column category text
        constraint costs_category_check
        check (category in ('rent', 'bank', 'accounting', 'legal', 'taxes', 'office', 'other')),
    drop constraint costs_kind_check,
    add constraint costs_kind_check check (kind in ('tool', 'contractor', 'other', 'fee', 'overhead')),
    add constraint costs_overhead_category_check check ((kind = 'overhead') = (category is not null));

comment on column costs.kind is
    'What it is: a tool, a contractor or another purchase of «Procurement», a fee, or an overhead - one of «Other costs».';
comment on column costs.category is
    'What an overhead is for, by which «Other costs» lists it; null for every other kind.';
