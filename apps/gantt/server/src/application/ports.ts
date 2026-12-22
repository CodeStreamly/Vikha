// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the chart needs from outside, as interfaces: infrastructure implements them, tests give fakes. */
import type { CostAction, LogEntry, NightRun, PaymentAction } from '@vikha/domain';
import type { KeptSettings } from '../domain/conflict.ts';
import type { Imported } from '../domain/importing.ts';
import type { RawPaymentsDoc } from '../domain/raw.ts';
import type { StoredCost, StoredFinance, StoredPayment, StoredReceipt } from '../domain/stored.ts';
import type { SourcedTask } from '../domain/tasks.ts';
import type { Team } from '../domain/team.ts';
import type { UpdateProgress } from '../domain/updates.ts';
import type { TimeOff } from '../domain/timeOff.ts';

export type { AgentAccessStore, Moment, ReturnMarks, Secrets } from './accessPorts.ts';
export type { ChangeFeed } from './changePorts.ts';
export type { CopyClients, EnteredNames, Identities, KeptName, SessionPerson, SignInSessions } from './signInPorts.ts';
export type { BuildFeed, ChannelStore } from './updatePorts.ts';
export type {
  DemoContent,
  DemoCost,
  DemoEvents,
  DemoMember,
  DemoReceipt,
  DemoSpan,
  MemberChange,
  MembersStore,
  WorkspaceFiles,
  Workspaces,
} from './workspacePorts.ts';
/** A pull refused because the workspace has no task source connected yet: a state to show, not a failure. */
export class NotConnectedError extends Error {}

/** The chart's copy of the team's task source. */
export interface TaskSource {
  /** Fetch what changed in the source since the last pull; rejects when it cannot be read, with NotConnectedError when none is set. */
  pull(): Promise<void>;
  /** Every task as last pulled. */
  tasks(): Promise<SourcedTask[]>;
  /** When the source was last pulled, `2026-12-03T19:40` in the team's time; empty before the first pull. */
  pulledAt(): Promise<string>;
}

/** The page that ranks the projects. */
export interface Priorities {
  /** Project name to priority, 10 first. */
  read(): Promise<Record<string, number>>;
}

/** The team's time off calendar. */
export interface TimeOffCalendar {
  /** Every event. */
  events(): Promise<TimeOff[]>;
}

/** Where the team is kept: its people, their norms and the time zone. */
export interface TeamSource {
  /** The team as it is kept now. */
  read(): Promise<Team>;
}

/** The PM's payments file, read once to import it. */
export interface PaymentsFile {
  /** The file, validated; null when there is none. */
  read(): Promise<RawPaymentsDoc | null>;
}

/** The record a save was opened on: its id and its version then (the length of its log). */
export interface Opened {
  readonly id: string;
  readonly seen: number;
}

/** A step of a payment's log as it is kept: the entry and, on a receipt.delete, the receipt it removed. */
export type PaymentStep = LogEntry<PaymentAction> & { readonly removed?: StoredReceipt };

/** Payments in our database: the master of amounts and money received. */
export interface PaymentsStore {
  /** Planning rates and when the payments were imported; null before the import. */
  finance(): Promise<StoredFinance | null>;
  /** Every payment. */
  all(): Promise<StoredPayment[]>;
  /** One payment, or null. */
  get(id: string): Promise<StoredPayment | null>;
  /**
   * Replace the payment's receipts and add the entry to its log, in one transaction.
   *
   * @throws ConflictError when the payment is no longer at the version the save was opened on.
   */
  keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment>;
  /** The receipt each step of the payment's log removed, in the log's order: null on a step that removed none. */
  removed(id: string): Promise<(StoredReceipt | null)[]>;
  /** Add the imported payments not held yet (by id) and, the first time, the planning rates; returns the ids added. */
  load(imported: Imported, since: string): Promise<string[]>;
}

/** Procurements and referral fees in our database, each with its log. */
export interface CostsStore {
  /** Every procurement. */
  all(): Promise<StoredCost[]>;
  /** One procurement, or null. */
  get(id: string): Promise<StoredCost | null>;
  /** Every id ever given in the workspace, deleted ones included, so an id is never given twice there. */
  ids(): Promise<string[]>;
  /**
   * Insert or replace the procurement (its id set) and add the entry to its log, in one transaction.
   *
   * @remarks
   * `seen` is the version the save was opened on: the length of the procurement's log, 0 for a new one.
   *
   * @throws ConflictError when the procurement is no longer at that version.
   */
  keep(cost: StoredCost, entry: LogEntry<CostAction>, seen: number): Promise<StoredCost>;
  /**
   * Mark the procurement deleted (it is kept, so it can be restored) and add the entry to its log, in one transaction;
   * returns the whole log.
   *
   * @throws ConflictError when the procurement is no longer at the version the delete was opened on.
   */
  remove(opened: Opened, entry: LogEntry<CostAction>): Promise<LogEntry<CostAction>[]>;
  /** The procurement as it was deleted, with its log; null when none with this id is deleted. */
  deleted(id: string): Promise<StoredCost | null>;
  /**
   * Bring the deleted procurement back as it was and add the entry to its log, in one transaction.
   *
   * @throws ConflictError when its log is no longer at the version the restore was opened on.
   */
  restore(opened: Opened, entry: LogEntry<CostAction>): Promise<StoredCost>;
}

/** The official exchange rates of the hryvnia. */
export interface ExchangeRates {
  /** Hryvnias per one unit on that day; null when the source has none; rejects when it cannot be reached. */
  uah(day: string, currency: string): Promise<number | null>;
}

/** Official rates once fetched: an official rate of a past day never changes. */
export interface RatesCache {
  /** The rate kept, or null. */
  get(day: string, currency: string): Promise<number | null>;
  /** Keep a rate. */
  put(day: string, currency: string, uah: number): Promise<void>;
}

/** Now, in the team's time zone. */
export interface Clock {
  /** Today, `2026-12-03`. */
  today(): string;
  /** Now to the minute, `2026-12-03T14:05`. */
  minute(): string;
}

/** The shared settings, one set for everyone. */
export interface SettingsStore {
  /** The saved settings with their version; null before anyone saved any. */
  read(): Promise<KeptSettings | null>;
  /**
   * Keep the settings document the page sent, as JSON text, over the version it read (`seen`, null when it read none).
   *
   * @throws RangeError or a parse error when it is not one or is too large; ConflictError when the kept settings are
   * at another version.
   */
  keep(document: string, seen: number | null): Promise<KeptSettings>;
}

/** The copy's agent key, kept as its SHA-256 only, so the key itself is never stored. */
export interface AgentKeys {
  /** The kept key's SHA-256 in hex; null before any key was issued. */
  digest(): Promise<string | null>;
  /** Keep a new key's SHA-256 in place of the last, so the last key stops working. */
  keep(digest: string): Promise<void>;
}

/** The product's published releases: the image's tags in its public registry. */
export interface ReleaseFeed {
  /** Every tag published; rejects with a readable reason when the registry cannot be read. */
  versions(): Promise<readonly string[]>;
  /** The same, asked of the registry now past anything kept; rejects as `versions` does. */
  checkNow(): Promise<readonly string[]>;
}

/** When releases came out. */
export interface ReleaseTimes {
  /**
   * When the release came out, to the minute in the team's time zone (`2026-12-16T21:40`); null when it is not said;
   * rejects with a readable reason when it cannot be read.
   */
  releasedAt(version: string): Promise<string | null>;
}

/** The copy's updater service, which alone may replace the running image. */
export interface Updater {
  /** Start the update to the version; rejects with a RefusedError when the updater refuses it. */
  start(version: string): Promise<UpdateProgress>;
  /** Where the last update stands; rejects when the updater cannot be reached. */
  progress(): Promise<UpdateProgress>;
}

/** The updates the copy started by itself at night, kept across its restarts. */
export interface NightLog {
  /** The last one started; null before any. */
  last(): Promise<NightRun | null>;
  /** Keep one just started. */
  keep(run: NightRun): Promise<void>;
}

/** How an upgrade of the copy ended: moved, moved back to the dump and the previous version, or stopped. */
export type UpgradeEnd = 'done' | 'rolledBack' | 'failed';

/** The steps that move the copy to another version: pull, dump, start, wait for /health, roll back on a failure. */
export interface Upgrade {
  /** Run them to the end, each line they say handed to `say`; resolves with how they ended. */
  run(version: string, say: (line: string) => void): Promise<UpgradeEnd>;
}

/** The version the copy runs, as its own folder names it. */
export interface RunningVersion {
  /** The version; rejects when the folder names none. */
  read(): Promise<string>;
}

/** A kind of background work, named by what it does. */
export type JobName = 'tasks-sync';

/**
 * The queues background work runs on: a job is taken by a worker, retried while it fails, and given up on at last.
 *
 * @remarks
 * How often a job is retried and how long it waits between tries is the queue's own policy.
 */
export interface BackgroundJobs {
  /** Run `run` for every job of `name` taken; a run that throws is tried again later, and `gaveUp` hears the last reason. */
  work(name: JobName, run: () => Promise<void>, gaveUp: (reason: string) => Promise<void>): Promise<void>;
  /** Send a job of `name` each time `cron` comes round, in UTC. */
  every(name: JobName, cron: string): Promise<void>;
  /** Send no job of `name` by itself any more; one sent by hand still runs. */
  never(name: JobName): Promise<void>;
  /** Send one job of `name` now. */
  now(name: JobName): Promise<void>;
}

/**
 * Where an error nobody expected goes: one report each, scrubbed of money, secrets and emails before it leaves.
 *
 * @remarks
 * `context` names what was going on (`request_id`, `method`, `path`, `source`); an adapter never throws.
 */
export interface ErrorReporter {
  /** Report one error. */
  report(error: unknown, context: Readonly<Record<string, string>>): void;
}
