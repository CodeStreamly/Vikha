/**
 * Recording procurements and referral fees: the procurement window's save (GanttApp's onCostSave). A fee names the
 * client payments it was paid for; its cost goes to their projects (the PO, 4 Dec 2026).
 * @module
 */
import type { CostChange, GanttCost } from '../../../design-system/index.d.ts';
import type { CostsStore } from './ports.ts';

/** Keep the procurement as the change says; the kept one (its id and log) or the server's reason, which the window
 * shows. */
export function saveCost(store: CostsStore, cost: GanttCost, change: CostChange): Promise<GanttCost> {
  return store.keep(cost, change);
}
