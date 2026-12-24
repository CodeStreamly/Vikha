// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What GanttApp saves through the server besides the settings: money, procurements and what is decided about the problems. */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { saveCost } from '../application/costs.ts';
import { saveDecision } from '../application/decisions.ts';
import { officialRate, savePayment } from '../application/payments.ts';
import type { CostsStore, DecisionsStore, ErrorReporter, PaymentsStore } from '../application/ports.ts';

/** Where each is kept, and where a failure to read a rate goes. */
interface SavingDeps {
  readonly money: PaymentsStore & CostsStore;
  readonly decisions: DecisionsStore;
  readonly reporter: ErrorReporter;
}

/** The callbacks GanttApp saves through. */
export type SavingProps = Required<
  Pick<GanttAppProps, 'onPaymentSave' | 'getRate' | 'onCostSave' | 'onProblemSave' | 'onMarkSave'>
>;

/** GanttApp's callbacks over these stores. */
export function savingProps({ money, decisions, reporter }: SavingDeps): SavingProps {
  return {
    onPaymentSave: (payment, change) => savePayment(money, payment, change),
    getRate: officialRate(money, reporter),
    onCostSave: (cost, change) => saveCost(money, cost, change),
    onProblemSave: (about, change) => saveDecision(decisions, about, change),
    onMarkSave: (mark, change) => decisions.mark(mark, change),
  };
}
