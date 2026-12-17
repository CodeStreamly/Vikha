-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The first import took the sheet's «Referrals, fees» row as receivables: it is money we pay to whoever brought a
-- client (the PO, 4 Dec 2026). It is recorded as fees (costs, kind 'fee') tied to the client payments; the rows go
-- with their invoices, receipts and log (ON DELETE CASCADE). The import no longer takes them (domain.payments).
DELETE FROM payments WHERE lower(btrim(label)) LIKE 'referral%';
