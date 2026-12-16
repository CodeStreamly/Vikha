// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Recording procurements and referral fees: the procurement window's save (GanttApp's onCostSave).
 *
 * @remarks
 * A referral fee names the client payments it was paid for, and its cost goes to their projects.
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
 *
 * @knownIssue scope - the window offers an overhead and restoring a deleted procurement, which the server does not keep
 * yet: it refuses them with its reason.
 */
export function saveCost(store: CostsStore, cost: WindowCost, change: CostChange): Promise<GanttCost> {
  return store.keep(cost, change);
}
