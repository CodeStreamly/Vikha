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
import type { IsoDate } from './days.ts';
import type { PublicHolidays } from './holidays.ts';
import type { PersonCard, PersonSet } from './personCard.ts';
import type { PlanSync } from './planSync.ts';
import type { TimeOffEntry } from './timeOff.ts';

export type { IsoDate };

/** The kinds of task the chart draws. */
export type ItemType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';

/** A task's status as the chart names it. */
export type TaskStatus = 'To Do' | 'In Progress' | 'In Review' | 'Blocked' | 'Done' | 'Canceled';

/** The category of a status. */
export type StatusCat = 'todo' | 'progress' | 'done';

/** One change of an item's start or due day in its source's history. */
export interface DateChange {
  field: 'start' | 'due';
  from: IsoDate | null;
  to: IsoDate | null;
  by: string | null;
  at: IsoDate | null;
}

/** One task as the chart draws it. */
export interface GanttItem {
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
  closed: IsoDate | null;
  history: DateChange[];
  labels: string[];
  loe?: boolean;
  invoice?: boolean;
  blockedSince?: IsoDate;
  blockedNote?: string;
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

/** Where a rate came from: the NBU's official rate, or typed by hand. */
export type RateSource = 'nbu' | 'manual';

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

/** Every action of a payment's history. */
export type PaymentAction = ReceiptAction | TermsAction | DebtAction;

/** What a procurement window records; `cost.restore` is the «Undo» of a delete. */
export type CostAction = 'cost.add' | 'cost.edit' | 'cost.delete' | 'cost.restore';

/** The change a receipt form sends. */
export type ReceiptChange = Change<ReceiptAction>;

/** The change a payment's window sends with new terms. */
export type TermsChange = Change<TermsAction>;

/** The change that says of a payment whether its money is known not to have come. */
export type DebtChange = Change<DebtAction>;

/** The change a procurement window sends. */
export type CostChange = Change<CostAction>;

/** The terms of a payment a person may change; no day by contract: not agreed. */
export interface PaymentTerms {
  project: string;
  title: string;
  amount: number;
  currency: string;
  dueByContract: IsoDate | null;
  termsDays: number;
}

/** A receipt as a line of its payment's history keeps it, in the currency the payment was in then. */
export interface LoggedReceipt extends GanttReceipt {
  currency: string;
}

/** A line of a payment's history; one that changed its terms carries those before it and its place in the history. */
export interface PaymentLogEntry extends LogEntry<PaymentAction> {
  before?: PaymentTerms & { step: number };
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
  log?: PaymentLogEntry[];
}

/** The kinds of procurement. */
export type CostKind = 'tool' | 'contractor' | 'other' | 'fee';

/** How a procurement is paid. */
export type CostBilling = 'month' | 'year' | 'once';

/** A procurement or a referral fee; `id` is null for a new one. */
export interface GanttCost {
  id: string | null;
  kind: CostKind;
  title: string;
  vendor: string;
  project: string | null;
  payments?: string[];
  rate?: number | null;
  rateSource?: RateSource;
  amount: number;
  currency: string;
  billing: CostBilling;
  from: IsoDate;
  to: IsoDate | null;
  seats: number | null;
  owner: string | null;
  note: string;
  log: LogEntry<CostAction>[];
}

/** The reporting currency, the planning rates to it and the share received that counts as paid. */
export interface GanttFinance {
  reporting: string;
  rates: Record<string, number>;
  paidShare: number;
}

/** Hours logged on tasks, one entry per worklog. */
export interface Worklog {
  person: string;
  date: IsoDate;
  hours: number;
  key: string;
}

/** A receivable the chart cannot place: no project of the plan, or no date at all (`project` then names its own). */
export interface UnplacedPayment {
  id: string;
  project?: string;
  label: string;
  title: string;
  amount: number;
  currency: string;
  dueByContract: IsoDate | null;
  received: GanttReceipt[];
  reason: 'noProject' | 'noDate';
  log?: PaymentLogEntry[];
}

/** The plan the server sends. */
export interface GanttPlan {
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
