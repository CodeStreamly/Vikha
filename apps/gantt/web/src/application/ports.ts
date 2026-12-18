// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page needs from outside: the plan, the settings and money received, from the local server.
 *
 * @remarks
 * Infrastructure implements these ports.
 */
import type { GanttCost, GanttPayment, IsoDate } from '@vikha/domain';
import type {
  CostChange,
  GanttSettingsShape,
  PaymentChange,
  GanttCost as WindowCost,
  GanttPayment as WindowPayment,
} from '../../../design-system/index.d.ts';
import type { ServerPlan } from '../domain/plan.ts';

/** The plan, built by the server from the tasks. */
export interface PlanSource {
  /** Pull the tasks and build the plan again; rejects when the pull fails. */
  refresh(): Promise<ServerPlan>;
  /** The plan as last built, without pulling; rejects when the server cannot be reached. */
  last(): Promise<ServerPlan>;
}

/** The settings kept for everyone: all but the viewer's own language and theme (GanttSettings.shared). */
export type SharedSettings = Omit<GanttSettingsShape, 'lang' | 'theme'>;

/** The shared settings as the server keeps them, with their version: each save raises it by one. */
export interface KeptSettings {
  readonly settings: Partial<SharedSettings>;
  readonly version: number;
}

/** The shared settings, one set for everyone who opens the chart, kept by the server (its database). */
export interface SettingsStore {
  /** The saved settings with their version, or null before anyone saved any; rejects when the server cannot be reached. */
  read(): Promise<KeptSettings | null>;
  /**
   * Keep these settings for everyone over the version this page has (null before anyone saved any); resolves to the
   * new version.
   *
   * @remarks
   * Rejects with a {@link ConflictError} when someone saved since that version, else when the server refused or could
   * not be reached.
   */
  save(settings: SharedSettings, version: number | null): Promise<number>;
}

/**
 * A save the server refused because the record changed since this page read it: the message says what changed.
 *
 * @remarks
 * `conflict` is what GanttApp reads on a rejected settings save to say so in the viewer's language, with «Reload».
 */
export class ConflictError extends Error {
  readonly conflict = true;
}

/** A pull refused because the workspace has no task source connected yet: a state to show, not a failure. */
export class NotConnectedError extends Error {
  override readonly name = 'NotConnectedError';
}

/** Payments in our database: money received is recorded there, never in the task source. */
export interface PaymentsStore {
  /**
   * Keep the payment's receipts with the change.
   *
   * @remarks
   * Resolves to the saved payment with its log; rejects with the message the form shows.
   */
  save(payment: WindowPayment, change: PaymentChange): Promise<GanttPayment>;
  /**
   * The official rate of that day in dollars per unit, or null when there is none.
   *
   * @remarks
   * Rejects when the rate source did not answer.
   */
  rate(date: IsoDate, currency: string): Promise<number | null>;
}

/** Procurements and referral fees in our database, each change with its author and a comment. */
export interface CostsStore {
  /**
   * Add, change or delete the procurement as the change says.
   *
   * @remarks
   * Resolves to the procurement as kept (its id and log); rejects with the message the window shows.
   */
  keep(cost: WindowCost, change: CostChange): Promise<GanttCost>;
}

/** What a report says besides the error: where it happened, as short named texts (no money, no secrets). */
export type ReportContext = Readonly<Record<string, string>>;

/**
 * Where an error goes that the page cannot handle where it happened: the local server, which forwards it.
 *
 * @remarks
 * A use case that falls back after a failure hands the failure here first, so nothing is swallowed. The report
 * leaves the page scrubbed (`report.ts`).
 */
export interface ErrorReporter {
  /** Report an error with what was going on; never throws, so a failing report cannot hide the error. */
  report(error: unknown, context: ReportContext): void;
}
