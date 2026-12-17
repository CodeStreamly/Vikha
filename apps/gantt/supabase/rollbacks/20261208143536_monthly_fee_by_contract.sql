-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261208143536_monthly_fee_by_contract, which changed data, not the schema: it cleared the epic of twelve
-- monthly fees and kept no copy of what it was. Nothing here can bring those values back; the dump taken before the
-- migration ran holds them. The schema is the same before and after, so this rollback changes nothing.

select 1;
