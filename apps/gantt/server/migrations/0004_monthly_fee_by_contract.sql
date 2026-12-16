-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A monthly fee is due by its contract date, not by a milestone (design system: GanttPayment.epic is null for a
-- monthly fee). The import of 3 Dec 2026 kept the milestone on the monthly support payments, so every month was
-- expected on the same day (the milestone + terms). The import no longer does; this corrects the rows it wrote.
-- Ids only, no amounts; on a database without them it changes nothing. Receipts and the log are not touched.
UPDATE payments
   SET epic = NULL
 WHERE id IN ('PL-005', 'PL-006', 'PL-007', 'PL-008', 'PL-009', 'PL-010',
              'PL-011', 'PL-012', 'PL-013', 'PL-014', 'PL-015', 'PL-016')
   AND title LIKE 'Support month % of %';
