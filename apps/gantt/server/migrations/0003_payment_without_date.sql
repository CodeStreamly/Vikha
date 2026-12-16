-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A payment with no date by contract and no invoice date is kept and listed as not on the chart (the design
-- system's UnplacedPayment, reason noDate) until a date is entered.
ALTER TABLE payments ALTER COLUMN due_by_contract DROP NOT NULL;
