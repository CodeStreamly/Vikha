// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording procurements, referral fees and the company's other costs: the save of their window (GanttApp's onCostSave).
 *
 * @remarks
 * A referral fee names the client payments it was paid for, and its cost goes to their projects. Another cost of the
 * company (`overhead`) has its category; one of no project is spread over the projects by the hours logged on each.
 */
import type { GanttCost } from '@vikha/domain';
import type { CostChange, GanttCost as WindowCost } from '../../../design-system/index.d.ts';
import type { CostsStore } from './ports.ts';

/**
 * Keep the procurement as the change says.
 *
 * @remarks
 * The window gives the procurement as the design system types it; the server answers it as the shared domain
 * does. Resolves to the procurement as kept (its id and log); rejects with the server's reason, which the window shows.
 */
export function saveCost(store: CostsStore, cost: WindowCost, change: CostChange): Promise<GanttCost> {
  return store.keep(cost, change);
}
