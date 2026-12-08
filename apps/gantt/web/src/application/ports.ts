/**
 * What the page needs from outside: the plan, the settings and money received, from the local server.
 * Infrastructure implements them.
 * @module
 */
import type {
  CostChange,
  GanttCost,
  GanttPayment,
  GanttSettingsShape,
  IsoDate,
  PaymentChange,
} from '../../../design-system/index.d.ts';
import type { ServerPlan } from '../domain/plan.ts';

export interface PlanSource {
  /** Pull Jira and build the plan again; rejects when the pull fails. */
  refresh(): Promise<ServerPlan>;
  /** The plan as last built, without pulling; rejects when the server cannot be reached. */
  last(): Promise<ServerPlan>;
}

/** The settings kept for everyone: all but the viewer's own language and theme (GanttSettings.shared). */
export type SharedSettings = Omit<GanttSettingsShape, 'lang' | 'theme'>;

/** The shared settings, one set for everyone who opens the chart, kept by the server (its database). */
export interface SettingsStore {
  /** The saved settings, or null before anyone saved any; rejects when the server cannot be reached. */
  read(): Promise<Partial<SharedSettings> | null>;
  /** Keep these settings for everyone; rejects when the server refused or could not be reached. */
  save(settings: SharedSettings): Promise<void>;
}

/** Payments in our database: money received is recorded there, never in Jira (the PO, 3 Dec 2026). */
export interface PaymentsStore {
  /** Keep the payment's receipts with the change; resolves to the saved payment with its log, rejects with the
   * message the form shows. */
  save(payment: GanttPayment, change: PaymentChange): Promise<GanttPayment>;
  /** The NBU's official rate of that day in dollars per unit; null when the NBU has none; rejects when it did not
   * answer. */
  rate(date: IsoDate, currency: string): Promise<number | null>;
}

/** Procurements and referral fees in our database, each change with its author and a comment. */
export interface CostsStore {
  /** Add, change or delete the procurement as the change says; resolves to it as kept (its id and log), rejects with
   * the message the window shows. */
  keep(cost: GanttCost, change: CostChange): Promise<GanttCost>;
}
