// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the page needs from outside, which infrastructure implements: the plan, the settings and money received, from
 * the local server.
 */
import type {
  CheckDecision,
  Dismissal,
  GanttCost,
  IsoDate,
  PlanSync,
  WorkspaceChange,
  WorkspaceMember,
  WorkspaceView,
  WorkspaceWhy,
} from '@vikha/domain';
import type {
  ClientSpace,
  CostChange,
  GanttAppProps,
  GanttSettingsShape,
  McpClient,
  PaymentChange,
  GanttCost as WindowCost,
  GanttPayment as WindowPayment,
} from '../../../design-system/index.d.ts';
import type { ServerPlan } from '../domain/plan.ts';
import type { KeptSetup } from './setupParts.ts';
import type { TrackerAccounts } from './trackerPorts.ts';

/** The plan, and how the pulls of its tasks go: no `sync` where nothing can go stale (no tracker, the demo). */
export type PulledPlan = ServerPlan & { readonly sync?: PlanSync };

/** The plan, built by the server from the tasks. */
export interface PlanSource {
  /** Pull the tasks and build the plan again; rejects when the pull fails. */
  refresh(): Promise<PulledPlan>;
  /** The plan as last built, without pulling; rejects when the server cannot be reached. */
  last(): Promise<PulledPlan>;
}

/** The settings kept for everyone: all but the viewer's own language and theme (GanttSettings.shared). */
export type SharedSettings = Omit<GanttSettingsShape, 'lang' | 'theme'>;

/** The settings document the server keeps: the shared settings, and the part of the workspace's setup the page keeps. */
export type SettingsDocument = Partial<SharedSettings> & { readonly workspace?: KeptSetup };

/** The settings document as the server keeps it, with its version: each save raises it by one. */
export interface KeptSettings {
  readonly settings: SettingsDocument;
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
  save(settings: SettingsDocument, version: number | null): Promise<number>;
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

/** A pull refused as the workspace has no task source yet: a state, which GanttApp reads by `notConnected` (#268). */
export class NotConnectedError extends Error {
  readonly notConnected = true;
  override readonly name = 'NotConnectedError';
}

/**
 * A request the server failed unexpectedly, with the code it answered: its request id.
 *
 * @remarks
 * The error screen shows the code, and a problem reported from it carries the code, so the developers find the
 * request in the server's log.
 */
export class ServerFailureError extends Error {
  override readonly name = 'ServerFailureError';
  /** The request's id, as the server answered it. */
  readonly code: string;
  /** The fixed kind of the failure, `database-away`, which GanttApp says in its own words; null for any other. */
  readonly kind: string | null;

  constructor(message: string, code: string, kind: string | null = null) {
    super(message);
    this.code = code;
    this.kind = kind;
  }
}

/** Payments in our database: money received and new terms are kept there, never in the task source. */
export interface PaymentsStore {
  /**
   * Keep the payment's receipts, or its own terms, with the change its action names.
   *
   * @remarks
   * Resolves to the saved payment with its log; rejects with the message the form shows. The payment is typed by the
   * design system's contract, which takes it back, though the day by contract may be null (not agreed) in it too.
   */
  save(payment: WindowPayment, change: PaymentChange): Promise<WindowPayment>;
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

/** A decision as the page sends it with what it is about: what is done, by whom, in words and why. */
export type DecisionChange = Parameters<NonNullable<GanttAppProps['onProblemSave']>>[1];

/** A mark set on a task or taken off it, as the page sends it. */
export type MarkedItem = Parameters<NonNullable<GanttAppProps['onMarkSave']>>[0];

/** What people decide about the problems, kept in our database for everybody. */
export interface DecisionsStore {
  /**
   * Switch a check off, on again or keep it, for a project or (null) the whole workspace.
   *
   * @remarks
   * Each resolves to the decision as kept (who, when and why) and rejects with the message the window shows.
   */
  check(check: Pick<CheckDecision, 'rule' | 'project'>, change: DecisionChange): Promise<CheckDecision>;
  /** Say that a problem is not one, by the facts the page read it by, or take that back. */
  problem(problem: Pick<Dismissal, 'id' | 'facts'>, change: DecisionChange): Promise<Dismissal>;
  /** Set a mark on a task or take it off. */
  mark(mark: MarkedItem, change: DecisionChange): Promise<void>;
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

/** What an outside AI client may do in the copy: only read, or also record what its person asks of it, at once. */
export type ClientRights = NonNullable<McpClient['rights']>;

/** An AI client connected to the copy (Settings → Connections), as the server lists it. */
export interface Connection {
  /** The grant the client holds: what a change of its rights or its disconnection names. */
  readonly id: string;
  /** What stays the same while the client moves, its grant does not; only to the person who let it in. */
  readonly key?: string;
  /** The name the client gave itself when it registered: its own word, never checked. */
  readonly name: string;
  /** When the person allowed it, an ISO time. */
  readonly connectedAt: string;
  /** When it last called the copy, an ISO time; null until it calls. */
  readonly lastUsedAt: string | null;
  readonly rights: ClientRights;
  /** The name of the person who allowed it; null when the server names nobody. */
  readonly allowedBy: string | null;
  /** The workspaces this browser knows, with its rights where it is in; only to the person who let it in. */
  readonly places?: ClientSpace[];
  /** Whether it works where this browser is not signed in too. */
  readonly elsewhere?: boolean;
  /** It connected at this workspace's own address, so it works here alone and has no `places`. */
  readonly alone?: true;
}

/** The server refused a client's request (unknown client, a redirect it never registered, a used request): said to the person, not a fault of the page. */
export class RequestRefusedError extends Error {
  /** Where the client waits to hear the refusal, when the server names it; null when it may not be sent there. */
  readonly back: string | null;

  constructor(message: string, back: string | null = null) {
    super(message);
    this.back = back;
  }
}

/** The copy's workspace as the server keeps it: its owner deletes it there. */
export interface WorkspaceServer {
  /**
   * Delete the workspace, named as the confirmation, for good, its session with it: whether it was the copy's last;
   * null when no workspace has the page's address any more.
   *
   * @remarks
   * Rejects with a {@link RequestRefusedError} holding the server's reason when it refuses (another name, not the
   * owner, signed out), with an Error otherwise.
   */
  remove(name: string): Promise<boolean | null>;
}

/** The workspace's members as the server keeps them: by email, with their place on the team when they have one. */
export interface MembersStore {
  /** Everyone in the workspace; rejects when the server cannot be reached or refuses. */
  list(): Promise<readonly WorkspaceMember[]>;
  /** Keep this person's role, rights and state, saying why; resolves with everyone after it, rejects as `list`. */
  save(member: WorkspaceMember, note: string): Promise<readonly WorkspaceMember[]>;
}

/** The workspace's settings as the copy runs on them, read from the server. */
export interface WorkspaceViews extends TrackerAccounts {
  /**
   * The settings; null in an empty copy and for a person who may not see them.
   *
   * @remarks
   * Rejects when the server cannot be reached or answers what the page cannot read.
   */
  read(): Promise<WorkspaceView | null>;
  /**
   * Keep the change, logged with why; resolves with the settings the copy runs on after it.
   *
   * @remarks
   * Rejects with a {@link RequestRefusedError} carrying the server's reason when it refuses the change (a setting the
   * copy's environment sets, one the person may not edit), else with an Error.
   */
  save(change: WorkspaceChange, why: WorkspaceWhy): Promise<WorkspaceView>;
  /** Delete the example the workspace started from, for good; resolves with the settings after it, rejects as `save`. */
  clearExample(): Promise<WorkspaceView>;
}
