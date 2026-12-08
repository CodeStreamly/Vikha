/**
 * Recording procurements and referral fees: the procurement window's save (GanttApp's onCostSave).
 *
 * @remarks
 * A referral fee names the client payments it was paid for, and its cost goes to their projects.
 */
import type { CostChange, GanttCost } from '../../../design-system/index.d.ts';
import type { CostsStore } from './ports.ts';

/**
 * Keep the procurement as the change says.
 *
 * @remarks
 * Resolves to the procurement as kept (its id and log); rejects with the server's reason, which the window shows.
 */
export function saveCost(store: CostsStore, cost: GanttCost, change: CostChange): Promise<GanttCost> {
  return store.keep(cost, change);
}
