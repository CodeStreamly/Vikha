// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan the server sends and the page draws, and what the page sends back: one definition for both.
 *
 * @remarks
 * These are the server-facing parts of the design system's `GanttDataShape` (`apps/gantt/design-system/index.d.ts`),
 * keys in its camelCase. Money on the wire is a number of major units, the design system's contract; the server keeps
 * it as `Money` (`money.ts`) and turns it into a number only when it answers. `apps/gantt/web` checks at compile time
 * that every shape here is one the design system accepts.
 */
import type { CheckDecision, Dismissal, ItemMarks } from './decisions.ts';
import type { Change, LogEntry } from './history.ts';
import type { GanttProject } from './project.ts';
import type { GanttCharter } from './charter.ts';
import type { GanttCost } from './cost.ts';
import type { IsoDate } from './days.ts';
import type { PublicHolidays } from './holidays.ts';
import type { PlannedLinks } from './links.ts';
import type { RateSource } from './money.ts';
import type { PersonCard, PersonSet } from './personCard.ts';
import type { PlanSync } from './planSync.ts';
import type { KeptTask, TaskChange, WorkDays } from './task.ts';
import type { TimeOffEntry } from './timeOff.ts';
import type { OpenTerms, PayDay, PaymentOut } from './unsettled.ts';
import type { PlannedWork } from './work.ts';

export type { IsoDate };

/** The kinds of task the chart draws. */
export type ItemType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';

/** A task's status as the chart names it. */
export type TaskStatus = 'To Do' | 'In Progress' | 'In Review' | 'Blocked' | 'Done' | 'Canceled';

/** The category of a status. */
export type StatusCat = 'todo' | 'progress' | 'done';

/** One task as the chart draws it. */
export interface GanttItem extends KeptTask, WorkDays {
  key: string;
  type: ItemType;
  title: string;
  project: string | null;
  parent: string | null;
  epic: string | null;
  start: IsoDate | null;
  due: IsoDate | null;
  status: TaskStatus;
  cat: StatusCat;
  assignee: string | null;
  estimate: number | null;
  spent: number | null;
  blocks: string[];
  /** The keys of the items that block it, whatever their status, one the plan does not hold by its key alone; absent when none does. */
  blockedBy?: string[];
  created: IsoDate | null;
  history: TaskChange[];
  /** The labels of a task kept in Vikha, null for none; on a tracker's task the service's own, no part of them. */
  labels: string[] | null;
  loe?: boolean;
  invoice?: boolean;
  blockedSince?: IsoDate;
  /** What blocks it; null when nothing is said, absent when it is not known to be blocked. */
  blockedNote?: string | null;
}

/** A person on the chart, with their weekly norm in hours. */
export interface GanttPerson extends PersonSet {
  id: string;
  name: string;
  short: string;
  norm: number;
  /** The address of the photo they chose for this workspace; null once they took it away, absent until they chose. */
  picture?: string | null;
  /** Set on the row sent to the person themselves once they chose their name in this workspace; absent otherwise. */
  named?: 'person';
  /** Their card; absent until something is said of them, and for one who may not see it. */
  card?: PersonCard;
  /** Set on one only a history names, nothing of theirs sent or to be changed; absent for whoever's records are sent. */
  nameOnly?: true;
}

/** An invoice of a payment, its number null while it is not known; a receipt names it by its `id`. */
export interface GanttInvoice {
  id: string;
  number: string | null;
  date: IsoDate;
  amount: number;
}

/** Money received on a payment, in its contract currency. */
export interface GanttReceipt {
  date: IsoDate;
  amount: number;
  invoice?: string | null;
  rate?: number | null;
  rateSource?: RateSource;
}

/** What a receipt form records; `receipt.restore` is the «Undo» of a delete. */
export type ReceiptAction = 'receipt.add' | 'receipt.edit' | 'receipt.delete' | 'receipt.restore';

/** What changes a payment's own terms; `payment.assign` puts one off the chart in its place. */
export type TermsAction = 'payment.edit' | 'payment.assign' | 'payment.restore';

/** What is said of money whose day has passed: that it has not come, and that said taken back. */
export type DebtAction = 'payment.notCome' | 'payment.unsaid';

/** What adds a payment, takes one out and puts it back. */
export type StandingAction = 'payment.add' | 'payment.out' | 'payment.back';

/** Every action of a payment's history. */
export type PaymentAction = ReceiptAction | TermsAction | DebtAction | StandingAction;

/** The change a receipt form sends. */
export type ReceiptChange = Change<ReceiptAction>;

/** The change a payment's window sends with new terms. */
export type TermsChange = Change<TermsAction>;

/** The change that says of a payment whether its money is known not to have come. */
export type DebtChange = Change<DebtAction>;

/** The change that adds a payment, takes it out or puts it back. */
export type StandingChange = Change<StandingAction>;

/** The terms of a payment a person may change; no day by contract: not agreed; no amount: `amountWhy` says why. */
export interface PaymentTerms extends OpenTerms {
  project: string;
  title: string;
  amount: number | null;
  currency: string;
  dueByContract: IsoDate | null;
  termsDays: number;
}

/** A receipt as a line of its payment's history keeps it, in the currency the payment was in then. */
export interface LoggedReceipt extends GanttReceipt {
  currency: string;
}

/**
 * What a line of a payment's history changed, as it was before: every term, the question alone where the line answered
 * it, or how the payment was taken out where the line put it back; and the line's place in the history.
 */
export interface PaymentBefore extends Partial<PaymentTerms> {
  out?: PaymentOut;
  /** Absent on a line that answered the question alone. */
  step?: number;
}

/** A line of a payment's history, with what it changed of the payment itself as it was before. */
export interface PaymentLogEntry extends LogEntry<PaymentAction> {
  before?: PaymentBefore;
  /** On a line that changed one receipt, the receipt as it was and as it became, null where there was none. */
  receipt?: { before: LoggedReceipt | null; after: LoggedReceipt | null };
}

/** A payment as the chart draws it. */
export interface GanttPayment extends PaymentTerms {
  id: string;
  epic: string | null;
  task: string | null;
  invoices: GanttInvoice[];
  received: GanttReceipt[];
  trigger?: 'before' | 'after';
  /** Who said, and on which day, that the money had not come; absent until somebody does. */
  notCome?: { date: IsoDate; by: string };
  /** Taken out; absent while it is not. */
  out?: PaymentOut | null;
  log?: PaymentLogEntry[];
}

/** Whose a rate is, by the name a person knows them by, and the day it is of. */
export interface RateOrigin {
  name: string;
  day: IsoDate;
}

/**
 * The reporting currency, the planning rates to it and the share received that counts as paid.
 *
 * @remarks
 * Every rate is what one unit of its currency is worth in the reporting one.
 */
export interface GanttFinance {
  reporting: string;
  rates: Record<string, number>;
  paidShare: number;
  /** Whose each rate taken from a source is; a rate the company gave itself has no entry. */
  rateSources?: Record<string, RateOrigin>;
  /** Today's rates of the currencies `rates` has none for: the first record in one is kept at it. */
  offered?: Record<string, number>;
  /** Whose each of those is. */
  offeredFrom?: Record<string, RateOrigin>;
}

/** Hours logged on tasks, one entry per worklog. */
export interface Worklog {
  person: string;
  date: IsoDate;
  hours: number;
  key: string;
}

/** A receivable the chart cannot place: no project of the plan, or no date at all (`project` then names its own). */
export interface UnplacedPayment extends OpenTerms {
  id: string;
  project?: string;
  label: string;
  title: string;
  amount: number | null;
  currency: string;
  dueByContract: IsoDate | null;
  received: GanttReceipt[];
  reason: 'noProject' | 'noDate';
  out?: PaymentOut | null;
  log?: PaymentLogEntry[];
}

/** The plan the server sends. */
export interface GanttPlan extends PlannedWork, PlannedLinks {
  today: IsoDate;
  asOf: string;
  sync?: PlanSync;
  historyStart: IsoDate;
  /** The address a task's key is appended to, to open it in its source; empty when there is none. */
  taskUrlBase: string;
  people: GanttPerson[];
  timeOff: TimeOffEntry[];
  projects: GanttProject[];
  items: GanttItem[];
  worklogs: Worklog[];
  paymentsAsOf?: string;
  payments?: GanttPayment[];
  unplaced?: UnplacedPayment[];
  /** The payments told by their day alone, to one who sees a milestone's acceptance and not the payments. */
  payDays?: PayDay[];
  finance?: GanttFinance;
  costs?: GanttCost[];
  /** The projects' charters; absent while Vikha keeps none. */
  charters?: GanttCharter[];
  /** What people decided about the problems, in the order they did: the checks, the problems, what is said of a task. */
  checks?: CheckDecision[];
  dismissed?: Dismissal[];
  marks?: ItemMarks;
  /** The public holidays: each country's, the workspace's country and what it changed. */
  holidays?: PublicHolidays;
}
