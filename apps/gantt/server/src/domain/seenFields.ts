// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The parts of a plan that may leave the server: those with a rule for who sees them (`seen.ts`). */
import type { GanttPlan } from '@vikha/domain';

/**
 * The parts with a rule for who sees them: `planSeen` narrows them, or they are everyone's.
 *
 * @invariant a part is named here only together with its rule; `charters` has none yet.
 */
const RULED: ReadonlySet<string> = new Set<keyof GanttPlan>([
  'today',
  'asOf',
  'sync',
  'historyStart',
  'taskUrlBase',
  'people',
  'timeOff',
  'projects',
  'items',
  'links',
  'worklogs',
  'paymentsAsOf',
  'payments',
  'unplaced',
  'payDays',
  'finance',
  'costs',
  'checks',
  'dismissed',
  'marks',
  'holidays',
  'work',
]);

/**
 * The plan with only the parts that have a rule for who sees them.
 *
 * @security every plan sent - a part nobody wrote a rule for reaches no one, the owner included
 */
export function withRuledParts(plan: GanttPlan): GanttPlan {
  const ruled = { ...plan };
  for (const part of Object.keys(ruled)) if (!RULED.has(part)) Reflect.deleteProperty(ruled, part);
  return ruled;
}
