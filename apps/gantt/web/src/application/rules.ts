// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain's rules GanttApp is given (its `rules`), computed by the shared domain, so the page shows what the server
 * tells an agent.
 *
 * @remarks
 * A payment's expected day is the shared domain's `expectedDue`, in the design system's shape: its `from` is the day
 * the terms are counted from, the expected day less the payment's terms, and none by contract or with no day. The
 * bundle's payment checks (`payOverdue`, `invoiceDate` and the rest) read that day through the seam, so they count by
 * it too. A person's load (`weeklyLoad`, `overNorm`) stays the bundle's own: the design system's week holds where the
 * logged hours went and the days and hours off, which the shared domain's week does not give.
 */
import { addDays, expectedDue } from '@vikha/domain';
import type { ExpectedDue, GanttDataShape, GanttPayment, GanttRulesHost } from '../../../design-system/index.d.ts';

/** A payment's expected day, its basis and the day its terms run from, by the shared domain's rule. */
export function paymentDue(plan: GanttDataShape, payment: GanttPayment): ExpectedDue {
  const { day, basis } = expectedDue(plan.items, payment);
  const from = basis === 'contract' || day === null ? null : addDays(day, -payment.termsDays);
  return { day, basis, from };
}

/**
 * The rules GanttApp is given: one object for the page's whole life, so GanttApp carries them onto each plan once.
 *
 * @invariant the same object at every draw: GanttApp carries the rules onto its plan again whenever `rules` is
 *   another object.
 */
export const DOMAIN_RULES: GanttRulesHost = { expectedDue: paymentDue };
