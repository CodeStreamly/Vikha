-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143538_referrals_are_not_receivables, which changed data, not the schema: it deleted the referral
-- payments and kept no copy. Nothing here can bring those rows back; the dump taken before the migration ran holds
-- them. The schema is the same before and after, so this rollback changes nothing.

select 1;
