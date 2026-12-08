// components/index.d.ts - the types of window.ConeRedGantt: the contract the developer ports from.
// Documentation, not type-checked. Each props interface is `<Component>Props`; the summary is one sentence (docs/tsdoc.md).

import type { Context, ReactElement, ReactNode } from 'react';

/** An ISO day in Kyiv time, «2026-12-01». */
export type IsoDate = string;
/** Days since 1970-01-01; two of them subtract to a whole number of days. */
export type DayNum = number;
export type Lang = 'ru' | 'en';
export type ItemType = 'epic' | 'story' | 'task' | 'bug' | 'subtask';
export type JiraStatus = 'To Do' | 'In Progress' | 'In Review' | 'Blocked' | 'Done' | 'Canceled';
export type StatusCat = 'todo' | 'progress' | 'done';
export type Zoom = 'day' | 'week' | 'month' | 'quarter';
export type View = 'portfolio' | 'project' | 'people' | 'payments' | 'costs' | 'finance' | 'changes';
export type RuleId = 'afterMilestone' | 'afterParent' | 'beforeBlocker' | 'noMilestoneDate' | 'overdue' | 'parentMismatch'
  | 'noEstimate' | 'overNorm' | 'dayOff' | 'blockedLong' | 'lowSpi' | 'lowCpi' | 'payOverdue' | 'invoiceNow' | 'invoiceDate' | 'noInvoiceTask' | 'noRate';

/** One Jira item as the mirror jira/raw holds it. */
export interface GanttItem {
  /** The Jira key, «CR-117». */
  key: string;
  type: ItemType;
  title: string;
  /** The project id from the Jira field «Project» (customfield_10044); a sub-task takes its parent's. */
  project: string;
  parent: string | null;
  /** The epic (milestone) the item belongs to. */
  epic: string | null;
  /** The «<Project> — LOE» epic: a lane with no dates, never a milestone. */
  loe?: boolean;
  /** An invoice task (label `invoice`): a payment, not work; the work rules skip it. */
  invoice?: boolean;
  labels?: string[];
  /** Start date (customfield_10015); `null` is drawn as a gap. */
  start: IsoDate | null;
  due: IsoDate | null;
  status: JiraStatus;
  cat: StatusCat;
  /** On Blocked: when it became blocked and the comment saying what blocks it. */
  blockedSince?: IsoDate;
  blockedNote?: string;
  /** A person id: Jira's Assignee, on a sub-task too; the load counts by it. */
  assignee: string | null;
  /** Hours, sub-tasks only; `null` where nothing was estimated. Money lives only in `payments`. */
  estimate: number | null;
  spent: number | null;
  /** Keys this item blocks (the «Blocks» link, finish-to-start). */
  blocks: string[];
  created: IsoDate;
  closed: IsoDate | null;
  /** Every change of its dates in Jira's history, oldest first. */
  history: { field: 'start' | 'due'; from: IsoDate | null; to: IsoDate | null; by: string; at: IsoDate }[];
}

export interface GanttPerson { id: string; name: string; short: string; /** Hours a week, from the morning bot's config. */ norm: number; /** Hours a month set in Settings (via `GanttView.withSettings`): the load's norm when present. */ hoursMonth?: number; }
export interface GanttProject { /** Stable across refreshes; lowercase letters, digits and «-», starting with a letter or digit (`[a-z0-9][a-z0-9-]*`): it goes into the address (`fp=<id>`). */ id: string; name: string; /** From the Confluence page «Which project goes first?», 1–10, 10 first; 0 = no priority yet (shown as «приоритет не задан», after the ranked projects, by name). */ priority: number; team: string[]; /** How the project is run: `dated` (default) works to dates; `ongoing` is work with no end date (outsourcing by the month or hour, our own product) - its undated milestones are no problem and its schedule (SPI) is not judged. Settings `deadlines` overrides it. */ deadlines?: 'dated' | 'ongoing' }

/** The plan the page draws: the mirror's items plus the three sources of our own. */
/** One payment of the PM's local file me/finance/payments.json. */
export interface GanttPayment {
  id: string; project: string; title: string;
  /** The milestone epic that triggers it; `null` for an advance or a monthly fee, due by its contract date. */
  epic: string | null;
  /** The invoice task's key in Jira (type Task, label `invoice`); `null` before Jira or when it is missing. */
  task: string | null;
  amount: number; currency: 'USD' | 'EUR' | string; dueByContract: IsoDate;
  /** A milestone payment's kind: `after` (default) on acceptance - the milestone's date or the day it closed + `termsDays`; `before` a prepayment for its work, due by `dueByContract`. A milestone may have several (50/50 and so on). Work may start before a prepayment comes. */
  trigger?: 'before' | 'after';
  /** Days after acceptance (`after` only). */
  termsDays: number;
  invoices: { number: string; date: IsoDate; amount: number }[];
  /**
   * Money received, in the contract currency. `rate`: reporting-currency units per unit on that day (none when the
   * contract is in the reporting currency; `null` when not yet written: the warning noRate). `converted`: what was
   * exchanged and at the bank's rate.
   */
  received: { date: IsoDate; amount: number; /** The invoice it paid (its number); none: filled into the invoices oldest first. */ invoice?: string | null; rate?: number | null; /** Where the rate came from: the NBU's official rate of that day, or typed by hand (the bank's). */ rateSource?: 'nbu' | 'manual'; converted?: { date: IsoDate; amount: number; rate: number }[] }[];
  /** Every change, as the host keeps it (newest last); absent for a payment from before the log. */
  log?: PaymentLogEntry[];
}
/** One change of a payment: when (Kyiv, «2026-12-03T14:05»), who (a person id), what, and why. */
export interface PaymentLogEntry { at: string; by: string; action: PaymentAction; summary: string; comment: string }
/** The page records only money received; payments, invoices and terms come from the contracts. */
export type PaymentAction = 'receipt.add' | 'receipt.edit' | 'receipt.delete';
/** What the receipt form sends with a payment: the page adds `by`; the host adds `at` and keeps it in the payment's log. */
export interface PaymentChange { action: PaymentAction; by: string; comment: string; summary: string }
/** A procurement (GanttCosts, «Закупки»): a tool or subscription, a contractor, a one-off purchase; a project's own (direct) or shared (indirect). */
export interface GanttCost { id: string | null; /** `fee`: a commission or referral fee paid out of what came in (an expense of obtaining a contract; revenue stays gross). */ kind: 'tool' | 'contractor' | 'other' | 'fee'; title: string; /** A fee: to whom (optional). */ vendor: string; /** The project it serves; null: shared by the company. A fee tied to payments: the project of the largest share. */ project: string | null; /** A fee only: the client payments it was paid for, one or several; its cost goes to their projects by the money each brought. */ payments?: string[]; /** A one-off in another currency: the rate of its day (NBU, or typed). */ rate?: number | null; rateSource?: 'nbu' | 'manual'; amount: number; currency: string; billing: 'month' | 'year' | 'once'; /** First day; a one-off's payment day. */ from: IsoDate; /** Last day; null until cancelled (and for a one-off). */ to: IsoDate | null; seats: number | null; owner: string | null; note: string; log: { at: string; by: string; action: string; summary: string; comment: string }[] }
export interface CostChange { action: 'cost.add' | 'cost.edit' | 'cost.delete'; by: string; comment: string; summary: string }
/** A person's pay from a day (our database, GanttFinance): by the hour, or a monthly salary; a history, so a raise never reprices the past. */
export interface GanttRate { id: string | null; person: string; basis: 'hour' | 'month'; amount: number; currency: string; from: IsoDate; log: PaymentLogEntry[] }
/** A project's budget: the cost baseline - what its work and purchases may cost in all. */
export interface GanttBudget { project: string; amount: number; currency: string; log: PaymentLogEntry[] }
/** An approved baseline of the plan: a name and a moment; the plan is rebuilt from Jira's history when compared. */
export interface GanttBaseline { id: string | null; name: string; at: string; by?: string }
export interface RateChange { action: 'rate.add' | 'rate.edit' | 'rate.delete'; by: string; comment: string; summary: string }
export interface BudgetChange { action: 'budget.set'; by: string; comment: string; summary: string }
export interface BaselineChange { action: 'baseline.add'; by: string; comment: string; summary: string }
export type FinancePeriod = 'month' | 'quarter' | 'year' | 'all';
/** A project's forecast to its end (GanttFinance.forecast). */
export interface FinanceForecast { actual: number; remainingLabour: number; remainingHours: number; unratedHours: number; remainingDirect: number; eac: number; end: IsoDate; bac: number | null; vac: number | null; contract: number; forecastMargin: number | null }
/** A project's P&L row for a period (GanttFinance.pnl). */
export interface FinanceRow { project: GanttProject; received: number; estimated: boolean; hours: number; labour: number; unrated: number; direct: number; shared: number; cost: number; margin: number; marginPct: number | null; forecast: FinanceForecast }
/** Money in and out of one calendar month (GanttFinance.months). */
export interface FinanceMonth { from: DayNum; to: DayNum; inflow: number; labour: number; direct: number; shared: number; outflow: number; net: number; cum: number; estimated: boolean }
export interface FinanceViewProps { data: GanttDataShape; filters: Filters; /** Chosen in the top bar. */ period: FinancePeriod; onProject: (id: string) => void; /** `fin:<project>`. */ selectedKey?: string | null }
export type RateWriter = EditWriter & { onSave: (rate: GanttRate, change: Omit<RateChange, 'by'>) => Promise<GanttRate> };
/** usePayDraft's result: pay edited in place in the people's setup, saved together with one comment. */
export interface PayDraft { valueOf(personId: string): { basis: 'hour' | 'month'; amount: number | null; currency: string; from: string | null }; set(personId: string, field: 'basis' | 'amount' | 'currency' | 'from', value: unknown): void; kindOf(personId: string): 'new' | 'fix' | null; dropped(rateId: string): boolean; toggleDrop(rateId: string): void; count: number; form: unknown; err(personId: string, field: 'amount' | 'from'): string | null; submit: (e?: unknown) => void; discard(): void }
export interface PayPeriodsProps { data: GanttDataShape; person: { id: string; name: string }; /** Absent: only reads. */ pay?: PayDraft | null }
export interface ProjectFinanceDialogProps { data: GanttDataShape; projectId: string; period: FinancePeriod; onClose: () => void; /** Absent: the window only reads. */ edit?: (EditWriter & { onSave: (budget: GanttBudget, change: Omit<BudgetChange, 'by'>) => Promise<GanttBudget> }) | null }
export interface BaselineDialogProps { data: GanttDataShape; onClose: () => void; onSaved: (b: GanttBaseline) => void; edit: EditWriter & { onSave: (b: GanttBaseline, change: Omit<BaselineChange, 'by'>) => Promise<GanttBaseline> } }
/** A figure on top of a view. */
export interface SummaryItem { key: string; label: string; value: ReactNode; /** What the term means (an InfoTip). */ tip?: string; tone?: 'loss' | 'gain' | null; /** A small line under the figure. */ sub?: ReactNode }
export interface SummaryBarProps { items: SummaryItem[]; label?: string; /** The view's controls, on the right. */ children?: ReactNode }
/** A row of MonthTable: how to read a month into a figure, and how to show it. */
export interface MonthRow<M> { key: string; label: ReactNode; value: (m: M) => number | null; signed?: boolean; approx?: (m: M) => boolean; tone?: (m: M) => 'loss' | 'gain' | 'overdue' | null; muted?: boolean; strong?: boolean }
export interface MonthTableProps<M extends { from: DayNum; to: DayNum } = { from: DayNum; to: DayNum }> { label: ReactNode; months: M[]; rows: MonthRow<M>[]; currency: string; today: IsoDate; /** A month left out (counted under the table). */ hide?: ((m: M) => boolean) | null; note?: ReactNode }
export interface CostsViewProps { data: GanttDataShape; filters: Filters; selectedKey?: string | null; onOpen: (id: string) => void; /** Absent: the view only reads. */ onAdd?: (() => void) | null; empty?: ReactElement }
export interface CostDialogProps { data: GanttDataShape; /** A procurement's id, or `new`. */ costId: string; onClose: () => void; /** Absent: the window only shows. */ edit?: CostEdit | null; /** A new one's first values (a payment's window: a commission tied to it). */ defaults?: Partial<GanttCost> }
export interface CostEdit { people: GanttPerson[]; author: string | null; onAuthor: ((id: string) => void) | null; getRate?: PaymentEdit['getRate']; onSave: (next: GanttCost, change: Omit<CostChange, 'by'>) => Promise<GanttCost> }
export interface PrefProps { name: ReactNode; hint?: ReactNode; optional?: boolean; error?: string | null; field?: boolean; children: ReactNode | ((a: { id: string; describedBy?: string; invalid: boolean }) => ReactNode) }
/** A payment read: dates, state and marker tone (`GanttPay.info`). */
export interface GanttPaymentInfo {
  expected: IsoDate | null; solid: IsoDate | null; contract: IsoDate; late: number; received: number; share: number;
  state: 'paid' | 'partly' | 'invoiced' | 'none'; tone: 'paid' | 'invoiced' | 'none' | 'overdue'; overdue: boolean; overdueDays: number;
  task: GanttItem | null; epic: GanttItem | null; moves: number;
  /** Each receipt read: its $ value at its day's rate (planning rate, `rateMissing`, when none), conversions with their realised exchange difference `fx`, and what is still `held` in the contract currency. */
  receipts: { index: number; date: IsoDate; amount: number; invoice: string | null; rate: number | null; rateSource: 'nbu' | 'manual' | null; usd: number; rateMissing: boolean; held: number;
    conversions: { date: IsoDate; amount: number; rate: number; usd: number; fx: number }[] }[];
  receivedUsd: number; fx: number; held: number; rateMissing: number;
}
/** A month of the Payments view's month table, in the reporting currency (USD). */
export interface MoneyMonth { from: DayNum; to: DayNum; contract: number; /** Still to come: due that month, not received, not overdue. */ expected: number; received: number; /** Commissions and referral fees paid out of what came in (GanttCosts kind fee), by their day. */ paidOut: number; /** received − paidOut: «Чистыми». */ net: number; /** Still out of payments due that month whose day has passed (never in `expected`). */ overdue: number; /** Realised exchange differences of the month's conversions. */ fx: number; /** A receipt in it has no recorded rate (counted at the planning rate). */ estimated: boolean; /** Nothing by contract, expected or received: labelled «нет оплат». */ empty: boolean }

/** A receivable the chart cannot place on a project row or a month: `noProject` (filed under a client that is not a CR project), `noDate` (no date by contract and no invoice date). */
export interface UnplacedPayment { id: string; /** The client or project name it was filed under. */ label: string; title: string; amount: number; currency: string; dueByContract: IsoDate | null; received: GanttPayment['received']; reason: 'noProject' | 'noDate' }
/** Earned value of a scope, in hours (`GanttRules.evm`). Indices are `null` until their base is 0.5 h. */
export interface EvmFigures {
  /** Budget at completion: the scope's estimates, each counted once. */ bac: number;
  /** Planned value today: estimates spread over their items' working days. */ pv: number;
  /** Earned value today by the 20/80 rule: 20% of an estimate when its work starts, 100% when Done. */ ev: number;
  /** Actual hours: the scope's Jira worklogs, by everyone who logged. */ ac: number;
  /** The scope is only ongoing work: no schedule to judge, so `spi` and `sv` are null. */ ongoing: boolean;
  /** The scope's dated milestones (none for the company or one item): where the curve meets what was promised. */ milestones: { key: string; title: string; x: DayNum; late: boolean }[];
  /** Schedule variance, EV - PV, of the dated work only; null for ongoing work. */ sv: number | null;
  /** Cost (hours) variance, EV - AC. */ cv: number;
  /** Schedule performance index, EV / PV, of the dated work only (ongoing work, like level of effort, says nothing about the schedule). */ spi: number | null;
  /** Cost (hours) performance index, EV / AC. */ cpi: number | null;
  /** Estimate at completion, BAC / CPI. */ eac: number | null;
  /** Estimate to complete, EAC - AC (not below 0). */ etc: number | null;
  /** Variance at completion, BAC - EAC: below 0 is over the estimate. */ vac: number | null;
  /** Done, EV / BAC in whole percent. */ pct: number;
  /** One point a week from the scope's first Monday: PV for every week, EV and AC up to the current week. */
  curve: { monday: DayNum; pv: number; ev: number | null; ac: number | null }[];
}
/** A line of TrendChart. */
export interface TrendSeries { key: string; label: string; /** Named at the line's end, e.g. «PV». */ short: string; tone: 'plan' | 'earned' | 'actual' | 'forecast'; /** The words at the line's end instead of `short` («EAC 864 ч / +225 ч», two lines). */ end?: string }
/** TrendChart's props; see its TSDoc. */
export interface TrendChartProps {
  /** In order of x; a `null` value is no point: a line starts and stops where its values do. */ points: Array<{ x: DayNum } & Record<string, number | null>>;
  series: TrendSeries[]; /** Day number of the today line. */ today?: DayNum; /** Plot and axes, px. */ height?: number;
  format: (v: number) => string; formatX: (x: DayNum) => string; ticksX?: DayNum[]; tipTitle: (x: DayNum) => string;
  /** The chart's accessible name. */ label: string; legend?: boolean;
  /** Gaps as shapes: filled where the upper point key is above the lower; `bad` - an overrun (soft danger), `range` - a forecast's range (chart-range). */ bands?: { lower: string; upper: string; tone: 'bad' | 'range'; label: string }[];
  /** Horizontal references with their words (the budget). `name` - its legend words, else `label`. */ refs?: { y: number; label: string; name?: string }[];
  /** Diamonds on the x axis (milestones), named in the tooltip of their week; `late` in the danger tone. */ marks?: { x: DayNum; title: string; late?: boolean }[];
  /** Rows added to the tooltip at point i (the week's SPI and CPI with their words). */ tipRows?: (i: number) => { label: string; value: string; word?: string | null; tone?: 'good' | 'warn' | 'bad' | null }[];
}
/** EvmCard's props; see its TSDoc. */
export interface EvmCardProps {
  /** From `GanttRules.evm`; `null` draws nothing. */ evm: EvmFigures | null;
  /** The scope after «Освоенный объём ·». */ title?: string;
  /** The plan's day, for the curve's today line. */ today: IsoDate;
  /** Item panel: figures only, no curve. */ compact?: boolean;
}
export interface GanttDataShape {
  today: IsoDate;
  /** When the export script last pulled Jira into the mirror, «2026-12-01T14:30». */
  asOf: string;
  /** When the local payments file was last read, «2026-12-01T14:32». */
  paymentsAsOf?: string;
  /** Hours logged in Jira, one entry per worklog (the last 26 weeks): the People view's past weeks. */
  worklogs?: { person: string; date: IsoDate; hours: number; key: string }[];
  /** Our payments database; absent, the chart has no payments. */
  payments?: GanttPayment[];
  /** Procurements from our database (GanttCosts). */
  costs?: GanttCost[];
  /** People's pay with its history (our database). */
  rates?: GanttRate[];
  /** Projects' budgets (cost baselines). */
  budgets?: GanttBudget[];
  /** Approved baselines of the plan. */
  baselines?: GanttBaseline[];
  /** Payments the chart cannot place: no project in Jira, or no date at all. Listed under the Payments view's month table, never in a month. */
  unplaced?: UnplacedPayment[];
  /** The database's settings: the reporting currency, the PLANNING rates to it (plans and forecasts only) and the share received that counts as paid. */
  finance?: { reporting: string; rates: Record<string, number>; paidShare: number };
  /** The first day Jira's change history covers. */
  historyStart: IsoDate;
  jiraBase: string;
  people: GanttPerson[];
  /** The shared calendar «CONE RED — Time off». `hours`: null = whole days (from..to); a number = away for part of one day (from === to): the hours it takes, capped by the host at the working day (norm ÷ 5). */
  timeOff: { person: string; from: IsoDate; to: IsoDate; note: string; hours?: number | null }[];
  projects: GanttProject[];
  items: GanttItem[];
  byKey: Record<string, GanttItem>;
}

/** One broken rule, as data; `GanttRules.warningText` writes it in the page's language. */
export interface GanttWarning {
  id: string;
  rule: RuleId;
  /** The sentence key under `warn.` (a rule may have two, as parentMismatch does). */
  msg: string;
  args: Record<string, string | number | null>;
  key?: string;
  project?: string;
  person?: string;
  monday?: DayNum;
  /** A payment warning: the payment's id (`key` is its invoice task's, when it has one). */
  payment?: string;
}

export interface WeekLoad { monday: DayNum; planned: number; /** Hours logged in Jira that week (worklogs). */ logged: number; /** The week has ended: it reads by `logged`. */ past: boolean; /** This week: logged so far against the plan. */ current: boolean; /** Where the logged hours went, most first. */ items: { key: string; hours: number }[]; /** The week's norm, less whole days off and part-day absences. */ norm: number; offDays: number; /** Hours away on part of a day this week. */ offHours: number; /** The hours the week reads by, as % of its norm; null with no norm. */ util: number | null; /** Underload / within the norm / overload by Settings' loadUnder and loadOver; null with no hours and no norm. */ tone: 'under' | 'ok' | 'over' | null; /** tone === 'over'. */ over: boolean }

export interface Filters { /** The projects kept; empty - all. */ project: string[]; /** The people kept; empty - everyone. */ person: string[]; /** The statuses kept; empty - any. */ status: ('todo' | 'progress' | 'blocked' | 'done')[]; onlyProblems: boolean; /** Milestones with a payment and their invoice tasks. */ onlyPayments?: boolean; /** Only the projects run to dates (not ongoing work). */ onlyDated?: boolean; /** People: every person open with their work («Развернуть все»); address `sub=1`. */ subtasks?: boolean; /** Project: `milestones` - every milestone folded (default); `items` - every one open («Развернуть все», address `depth=open`). */ depth?: 'milestones' | 'items' }

/** One row of the chart, as a view builds it for GanttGrid. */
export interface GanttRow {
  id: string;
  kind: 'project' | 'epic' | 'item' | 'subtask' | 'lane' | 'person' | 'payrow';
  /** The item key, when the row is an item. */
  key?: string;
  /** A name a problem line can point at when the row has no item key («person:u2»). */
  anchor?: string;
  depth?: number;
  label: string;
  meta?: string;
  /** The meta in full, as its tooltip, when `meta` is written short. */
  metaTitle?: string;
  person?: GanttPerson | null;
  warn?: number;
  tag?: { tone: TagProps['tone']; text: string } | null;
  dim?: boolean;
  foldable?: boolean;
  folded?: boolean;
  onToggle?: () => void;
  onLabelClick?: () => void;
  bar?: Omit<GanttBarProps, 'from' | 'ppd' | 'onOpen' | 'label'> | null;
  milestones?: Omit<MilestoneProps, 'from' | 'ppd' | 'onOpen' | 'label'>[] & { key: string; title: string }[];
  load?: WeekLoad[];
  /** Payment coins on the lane (`GanttView.payMarker`). */
  pays?: (Omit<PaymentMarkerProps, 'from' | 'ppd' | 'onOpen'> & { id: string; task: string | null })[];
  offDays?: Set<DayNum>;
  /** The row's figure cells by column key (GanttGridProps.columns): the text, its tone (icon + colour) and the tone's word for readers. */
  cols?: Record<string, { text: string; tone: 'good' | 'warn' | 'bad' | null; word: string | null }> | null;
  /** Absences for part of a day (`GanttRules.partOff`): a hatch over that share of the day. */
  partOff?: Map<DayNum, { hours: number; note: string | null; share: number }>;
  /** Whose time off the hatch is, and the day's note, for its tooltip. */
  offName?: string;
  offNote?: ((day: DayNum) => string | null) | null;
}

/** One icon of the kit: a 16px stroke glyph in the current text colour. */
/** One icon of the kit: a Lucide glyph (ISC) in the current text colour, icon-l by default, an icon-line stroke at any size. */
export interface IconProps { name: string; /** A step of the icon scale (tokens icon-xs ... icon-xxl); `l` by default. */ size?: 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl'; label?: string }
/** The one button of the kit: every text action on the page. */
export interface ButtonProps { kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; /** Sends its form. */ submit?: boolean; icon?: string; href?: string; onClick?: () => void; busy?: boolean; pressed?: boolean; /** Only the icon shows (the label stays for readers): `true` below 1300px, `'narrow'` below 1180px. */ compact?: boolean | 'narrow'; title?: string; children: ReactNode }
/** A square button that shows only an icon. */
export interface IconButtonProps { icon: string; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean }
/** A switch among two to five options, one always chosen. */
/** InfoTip's props: a plain-words explanation of a term. */
export interface InfoTipProps { label: string; text: string }
export interface SegmentedProps<V extends string = string> { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; label: string }
/** A labelled choice among many. */
/** The kit's own dropdown; an `all` first option is the unfiltered one. */
export interface SelectProps { label: string; options: { value: string; label: string; hint?: string }[]; value: string; onChange: (v: string) => void; defaultOpen?: boolean }
/** A whole number within bounds, written with its unit. */
export interface PaymentMarkerProps { solid: IsoDate | null; contract?: IsoDate; tone: GanttPaymentInfo['tone']; tailFrom?: IsoDate | null; /** A prepayment's tail: from the coin to the start of the milestone's work. */ tailTo?: IsoDate | null; late?: number; /** Overdue: today and the days since its expected day; a red line from the coin to today. */ owedTo?: IsoDate | null; owedDays?: number; /** Px to the right, for coins on the same day. */ nudge?: number; amount?: string | null; amountBelow?: boolean; /** Times the invoice task's due date moved: «2×» on the coin. */ moves?: number; label: string; onOpen?: () => void; selected?: boolean; flash?: boolean; from: DayNum; ppd: number }
/** What the page hands its payment panels when it can save (GanttApp builds it from its props). */
export interface PaymentEdit {
  onSave: (next: GanttPayment, change: Omit<PaymentChange, 'by'>) => Promise<GanttPayment>;
  getRate?: (date: IsoDate, currency: string) => Promise<number | null>;
  people: GanttPerson[];
  author: string | null;
  /** Absent when the host knows who is entering. */
  onAuthor?: ((id: string | null) => void) | null;
}
export interface UnplacedDialogProps { data: GanttDataShape; onClose: () => void }
/** useDayRate's result: the day's rate of money in another currency. */
export interface DayRate { foreign: boolean; rate: { v: number | null; src: 'nbu' | 'manual' }; setRate(r: { v: number | null; src: 'nbu' | 'manual' }): void; nbu: { v?: number | null; loading: boolean; off: boolean } }
export interface PaymentDialogProps { data: GanttDataShape; payment: GanttPayment; warnings: GanttWarning[]; onOpen: (key: string) => void; onClose: () => void; /** Absent: the window only reads. */ edit?: PaymentEdit | null; /** The host's procurement saving: «Комиссии с этой оплаты» open and add there; absent - only read. */ costEdit?: CostEdit | null }
/** What an editing window needs from its host to show who is entering: `PaymentEdit` and `CostDialogProps['edit']` both carry it. */
export interface EditWriter { people: GanttPerson[]; author: string | null; /** Absent when the host knows who is entering. */ onAuthor?: ((id: string | null) => void) | null }
/** The form state from `useEditForm` that ChangeGroup and EditFoot read. */
export interface EditFormState { comment: string; setComment: (v: string) => void; saving: boolean; failure: string | null; err: (field: string) => string | null; leave: (field: string) => () => void }
export interface ChangeGroupProps { form: EditFormState; edit: EditWriter }
export interface EditFootProps { form?: EditFormState | null; left?: ReactNode; submitLabel?: string | null; submitIcon?: string; danger?: boolean; onSubmit?: (() => void) | null; onCancel?: (() => void) | null }
export interface ChangeLogProps { data: GanttDataShape; log: PaymentLogEntry[] }
export interface TextInputProps { id?: string; describedBy?: string; invalid?: boolean; value: string; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string; multiline?: boolean; readOnly?: boolean; autoFocus?: boolean; maxLength?: number }
/** `onChange` gets `null` for empty and `NaN` for what is not a number. */
export interface NumberInputProps { id?: string; describedBy?: string; invalid?: boolean; value: number | null; onChange: (v: number | null) => void; decimals?: number; suffix?: string; readOnly?: boolean; autoFocus?: boolean; /** What an empty field stands for (the default), greyed. */ placeholder?: string }
export interface DateFieldProps { id?: string; describedBy?: string; invalid?: boolean; value: IsoDate | null; onChange: (v: IsoDate) => void; min?: IsoDate; max?: IsoDate; today?: IsoDate; readOnly?: boolean; placeholder?: string }
export interface StepperProps { label: string; value: number; min: number; max: number; onChange: (v: number) => void; format?: (v: number) => string; step?: number }
/** An on/off switch with its label. */
export interface FilterChipProps { label: string; checked: boolean; onChange: (checked: boolean) => void; icon?: string }
export interface ToggleProps { label: string; checked: boolean; onChange: (checked: boolean) => void }
/** A Jira status as a pill. */
export interface StatusPillProps { status: JiraStatus }
/** A short mark on a row. */
export interface TagProps { tone?: 'new' | 'closed' | 'moved' | 'earlier' | 'critical' | 'good' | 'neutral'; children: ReactNode }
/** A number beside the label it counts. */
export interface CounterProps { value: number; tone?: 'danger' | 'neutral' }
/** A person as initials in a circle. */
export interface AvatarProps { person: GanttPerson | null; size?: 's' | 'm' }
/** A grey placeholder block. */
export interface SkelProps { /** A CSS length or a size token's name. */ w?: string; /** A size token's name; skel-text by default. */ h?: string }
/** The body of a view that has nothing to draw. */
export interface StateViewProps { kind: 'empty' | 'noMatch' | 'error' | 'offline'; title?: string; body?: string; actionLabel?: string; onAction?: () => void }
/** The line that says older data is shown. */
export interface StatusStripProps { kind: '' | 'refreshFailed' | 'offline'; asOf: string; payAsOf?: string | null }
/** The chart while the mirror is read. */
export interface ChartSkeletonProps { rows?: number }
/** The two-tier time scale. */
export interface TimeScaleProps { from: DayNum; to: DayNum; ppd: number; zoom: Zoom; today: IsoDate }
/** Weekend shading and week lines. */
export interface NonWorkingDaysProps { from: DayNum; to: DayNum; ppd: number; height: number }
/** The line on today. */
export interface TodayLineProps { from: DayNum; ppd: number; today: IsoDate; height: number }
/** One item's bar. */
export interface GanttBarProps {
  start: IsoDate | null; due: IsoDate | null; from: DayNum; ppd: number; cat: StatusCat; status: JiraStatus;
  progress?: number | null; summary?: boolean; critical?: boolean; baseline?: { start: IsoDate | null; due: IsoDate | null } | null;
  shift?: number; selected?: boolean; flash?: boolean; closed?: boolean; /** Where the dates come from when the item has none of its own («даты задачи-родителя»): a dashed bar. */ inherited?: string | null; onOpen?: () => void; label?: string;
}
/** A milestone diamond. */
export interface MilestoneProps { due: IsoDate | null; from: DayNum; ppd: number; late?: boolean; risk?: boolean; quiet?: boolean; baselineDue?: IsoDate | null; onOpen?: () => void; label?: string; selected?: boolean; flash?: boolean }
/** The «Blocks» arrows. */
export interface DependencyLayerProps { links: { from: string; to: string; fromName: string; toName: string; critical?: boolean; broken?: boolean; x1: number; y1: number; x2: number; y2: number }[]; width: number; height: number }
/** A person's weekly load. */
export interface LoadStripProps { weeks: WeekLoad[]; from: DayNum; ppd: number }
/** The chart. */
export interface GanttGridProps { /** A gear at the heading's end that sets the list up. */ setup?: { label: string; onClick: () => void } | null; rows: GanttRow[]; from: DayNum; to: DayNum; zoom: Zoom; today: IsoDate; links: { from: string; to: string; critical?: boolean; broken?: boolean }[]; onOpen?: (key: string) => void; selectedKey?: string | null; flashKey?: string | null; /** The label column's heading. */ corner?: string; /** The heading's «Свернуть все» (open: any top row open) / «Развернуть все». */ foldAll?: { open: boolean; onToggle: () => void } | null; tree?: boolean; /** Figure columns at the label column's right end (Portfolio: SPI, CPI); each heading carries an InfoTip with `tip`. */ columns?: { key: string; label: string; tip?: string; width: number }[] }
/** The page header. */
export interface AppSidebarProps { view: View; /** The views to offer (grouped: «План», «Деньги»). */ views?: View[]; onView: (v: View) => void; problems: number; problemsOpen?: boolean; onProblems: () => void; asOf: string; /** «14:32»: the payments file. */ payAsOf?: string | null; refreshing?: boolean; onRefresh: () => void; /** Who enters changes here; null: «Кто вы?». */ you?: { name: string; short: string } | null; settingsOpen?: boolean; onSettings: () => void; /** Folded to its icons (the viewer's own setting; open by default). Only its button opens and folds it; the page always moves beside it. */ rail?: boolean; onRail: (rail: boolean) => void }
/** The shared filters, zoom and Compare. */
export interface FilterBarProps { data: GanttDataShape; /** The view's name, the page's heading (on every view). */ title?: string; /** The summary shown; «Сводка» toggles it (`onSummary` absent - a view with no summary). */ summary?: boolean; onSummary?: ((open: boolean) => void) | null; /** The view's own controls (Финансы' period). */ tools?: ReactNode; /** The view's main action, last («Добавить закупку»). */ action?: ReactNode; filters: Filters; onFilters: (f: Filters) => void; zoom: Zoom; onZoom: (z: Zoom) => void; comparing: boolean; onCompare: () => void; showZoom?: boolean; /** «Только оплаты» chip (not on People and Payments). */ showPayments?: boolean; /** False on «Закупки»: only the project and person selects. */ showPlan?: boolean; /** false on «Финансы». */ showPerson?: boolean; /** Projects hidden by the settings; above 0 a «Скрыто проектов: N» button shows. */ hidden?: number; /** That button: open the settings. */ onHidden?: () => void }
/** The compare bar. */
export interface CompareBarProps { date: IsoDate; min: IsoDate; max: IsoDate; onDate: (d: IsoDate) => void; counts: { later: number; earlier: number; added: number; closed: number }; onClose: () => void; baselines?: GanttBaseline[]; /** Opens BaselineDialog; absent - no «Зафиксировать план». */ onFix?: (() => void) | null }
/** A panel over the chart's right edge. */
/** Dialog's props: a modal window with its parts on the left. */
export interface DialogProps { title: ReactNode; /** The part list's name for readers. */ label?: string; nav?: { value: string; label: string; icon: string }[]; value?: string; onNav?: (v: string) => void; onClose: () => void; /** The window's buttons, under the body. */ foot?: ReactNode; /** Without the list: 1080 px for a table of many columns (instead of 720). */ wide?: boolean; children: ReactNode }
/** Everything about one item. */
export interface ItemDialogProps { data: GanttDataShape; itemKey: string; warnings: GanttWarning[]; onOpen: (key: string) => void; onClose: () => void }
/** Every problem, grouped by rule. */
export interface ProblemsDialogProps { warnings: GanttWarning[]; data: GanttDataShape; onGo: (w: GanttWarning) => void; onClose: () => void ; /** List only this rule's problems. */ only?: RuleId | null; onAll?: () => void }
/** The table of date changes. */
/** The viewer's settings, kept in this browser. */
export interface GanttSettingsShape { /** The viewer's own (this browser). */ lang: Lang; /** The viewer's own (this browser). */ theme: 'light' | 'dark' | 'system'; /** 1-20 working days, default 3. */ blockedLimit: number; /** 1-26 weeks, default 6. */ horizonWeeks: number; /** Months without payments in the Payments view, default `show`. */ emptyMonths: 'show' | 'hide'; /** Projects switched off by hand (ids); their rows, problems and filter entries go. */ hiddenProjects: string[]; /** Projects with no open work, default `show`. */ emptyProjects: 'show' | 'hide'; /** Hidden projects' payments in the Payments totals: `count` (default, a receivable stays one) or `skip`. A person's load always counts every project. */ hiddenMoney: 'count' | 'skip'; /** People switched off by hand (ids): out of People, the person filter, the load and the people rules; their items and names in the history stay. */ hiddenPeople: string[]; /** People's ids in the order dragged in Settings: People and the person filter follow it. */ peopleOrder: string[]; /** A project's priority set in Settings: 1…100 (100 first), no two alike; 0 = no priority yet (any number of projects; they come after the ranked ones, by name); else the plan's own. */ priorities: Record<string, number>; /** A project's mode set here: `{id: 'dated' | 'ongoing'}`; one not named keeps the plan's. */ deadlines: Record<string, 'dated' | 'ongoing'>; /** Per person, set in Settings: `hours` a month (0…300), their load's norm, else the bot's weekly norm; `rate` an hour in the reporting currency (0…1000), else the plan's own. */ people: Record<string, { hours?: number }>; /** A week's load below this % of its norm is underload (0…95, default 70). */ loadUnder: number; /** Above this % it is overload and an overNorm problem (100…200, default 100). */ loadOver: number; /** The viewer's own: the chart list's name column in px (200…720), null for the design's. */ labelW: number | null; /** The viewer's own: the list's figure columns' widths by key, 56…240 px. */ colW: Record<string, number>; /** The viewer's own: the side menu folded to its icons (default false). */ rail: boolean; /** The viewer's own: the views' summary shown (default true). */ summary: boolean }
/** Settings in the side panel. */
export interface SettingsDialogProps { settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void; onClose: () => void; tab: SettingsTab; onTab: (t: SettingsTab) => void; /** «Вы»: who enters changes here; without `onAuthor` the host knows. */ who?: EditWriter | null }
export type SetupList = 'projects' | 'people';
export interface ProjectsSetupDialogProps { settings: GanttSettingsShape; onSettings: (s: GanttSettingsShape) => void; onClose: () => void; /** The plan as loaded, with every project. */ data: GanttDataShape }
export interface PeopleSetupDialogProps extends ProjectsSetupDialogProps { /** Rates saved from the rows (usePayDraft); absent - the pay is only read. */ edit?: RateWriter | null }
export interface ToggleListProps { rows: { id: string; name: string }[]; off: Set<string>; onOff: (ids: string[]) => void; cols: { key: string; label: string; /** What the column means: an InfoTip in its head. */ tip?: string; field: (row: any, errId?: string) => ReactNode }[]; sort: unknown; errOf: (row: any) => string | null; /** A quiet line under the name. */ noteOf?: (row: any) => string | null; /** Shown under the row (an inline expansion). */ detail?: (row: any) => ReactNode | null; /** Scrolls sideways when the columns do not fit. */ wide?: boolean; findLabel: string; nameLabel: string; nameTip?: string; noMatch: string }
export type SettingsTab = 'app' | 'rules';

export interface SearchFieldProps { label: string; value: string; onChange: (v: string) => void }
/** One language's words and formats, from `useI18n()`. */
export interface GanttLang { lang: Lang; t(key: string, vars?: Record<string, string | number>): string; plural(n: number, forms: { ru: [string, string, string]; en: [string, string] }): string; fmtDate(iso: IsoDate | null, o?: { year?: boolean; short?: boolean }): string; fmtMonth(n: DayNum, short?: boolean): string; dayLetter(n: DayNum): string; fmtQuarter(q: number, year: number): string; fmtMonthText(n: DayNum): string; fmtShift(days: number): string; fmtDays(n: number): string; fmtHours(h: number | null): string; fmtMoney(amount: number, currency: string, o?: { compact?: boolean }): string }

export interface ChangesListProps { rows: (GanttItem['history'][number] & { key: string; project: string; title: string; type: ItemType })[]; data: GanttDataShape; onOpen: (key: string) => void; from: IsoDate; to: IsoDate }
/** The key to the chart's marks. */
export interface LegendProps { compare?: boolean }

interface ViewProps { data: GanttDataShape; filters: Filters; zoom: Zoom; compare: IsoDate | null; warnings: GanttWarning[]; selectedKey?: string | null; flashKey?: string | null; onOpen: (key: string) => void; empty?: ReactElement }
/** The Portfolio view. */
export interface PortfolioViewProps extends ViewProps, SetupProp { onProject: (id: string) => void }
/** The gear in a list's corner (Portfolio, Project, Payments: the projects; People: the people). */
export interface SetupProp { onSetup?: (() => void) | null }
/** The Project view. */
export interface ProjectViewProps extends ViewProps, SetupProp { /** The projects shown, in priority order: the chosen ones, else every shown project. */ projectIds: string[]; unfolded: Set<string>; onToggle: (key: string) => void; /** «Свернуть все» → `milestones`, «Развернуть все» → `items`. */ onFoldAll?: (depth: 'milestones' | 'items') => void }
/** The People view. */
export interface PeopleViewProps extends ViewProps, SetupProp { /** Settings' thresholds for the load's tones. */ loadLimits?: { loadUnder: number; loadOver: number }; /** Exceptions to the level: `person:<id>` flips that person. */ unfolded?: Set<string>; onToggle?: (key: string) => void; /** «Свернуть все» → false, «Развернуть все» → true. */ onFoldAll?: (open: boolean) => void }
/** The Changes view. */
export interface ChangesViewProps { data: GanttDataShape; filters: Filters; compare: IsoDate | null; onOpen: (key: string) => void; empty?: ReactElement }
/** The whole page. */
/** The Payments view. */
/** Money by month in one place: overdue, expected, received, by contract (and exchange differences when there are any), one column per month. */
export interface PaymentsViewProps extends SetupProp { data: GanttDataShape; filters: Filters; zoom: Zoom; warnings: GanttWarning[]; selectedKey?: string | null; flashKey?: string | null; onOpen: (key: string) => void; onProject: (id: string) => void; /** The overdue row's head: open the list of overdue payments. */ onOverdue?: () => void; /** The «Не на графике» line: open their list. */ onUnplaced?: () => void; /** The «Отправлено» row's head: opens «Закупки» (commissions are recorded there). */ onPaidOut?: (() => void) | null; empty?: ReactElement; /** From the settings, default `show`. */ emptyMonths?: 'show' | 'hide'; /** From the settings, default `count`. */ hiddenMoney?: 'count' | 'skip' }
/** What the host's Refresh or Retry returns: the new plan and, if they differ from the plan's own, the pull times. */
export interface GanttLoadResult { data: GanttDataShape; mirrorAsOf?: string; paymentsAsOf?: string }
export interface GanttAppProps {
  /** Recording money received (without it the page only reads payments): the payment with one receipt added, fixed or removed, and the change; resolves to the saved payment with its log; a rejection's message shows in the form. */
  onPaymentSave?: (payment: GanttPayment, change: PaymentChange) => Promise<GanttPayment>;
  /** Recording procurements; resolves with the saved one (its id and log). */
  onCostSave?: (cost: GanttCost, change: CostChange) => Promise<GanttCost>;
  /** Recording people's pay («Финансы»; without it the pay window only reads); resolves with the saved rate (its id and log; for rate.delete the host removes it). */
  onRateSave?: (rate: GanttRate, change: RateChange) => Promise<GanttRate>;
  /** Setting a project's budget; resolves with the saved budget and its log. */
  onBudgetSave?: (budget: GanttBudget, change: BudgetChange) => Promise<GanttBudget>;
  /** Fixing an approved baseline; resolves with the saved one (its id, `at` as the host stamped it, `by`). */
  onBaselineSave?: (baseline: GanttBaseline, change: BaselineChange) => Promise<GanttBaseline>;
  /** The NBU official rate of that day, crossed to USD per 1 unit; `null` when the NBU has none. */
  getRate?: (date: IsoDate, currency: string) => Promise<number | null>;
  /** Who is entering, when the host knows (a person id); else asked once and kept in this browser. */
  author?: string | null;
  /** Read Jira and payments again; pending = Refresh spins, resolve = the new plan drawn (route, panel, filters, zoom kept), reject = older plan kept and the strip says the refresh failed. */ onRefresh?: () => Promise<GanttLoadResult>; /** The error state's retry, same contract: loading, then ready or error. */ onRetry?: () => Promise<GanttLoadResult>; /** A new object is drawn at once with its own asOf / paymentsAsOf. */ data?: GanttDataShape; dataState?: 'ready' | 'loading' | 'empty' | 'error'; strip?: '' | 'refreshFailed' | 'offline'; refreshFails?: boolean; /** When the export script last pulled Jira (`2026-12-01T16:05`); Refresh shows it. */ mirrorAsOf?: string | null; /** The same for the payments file. */ paymentsAsOf?: string | null; settings?: Partial<GanttSettingsShape>; onSettings?: (s: GanttSettingsShape & { dark: boolean }) => void; useHash?: boolean }

/** The page's route, kept in the address (`#/project/p3?item=CR-120&settings=1`). */
export interface GanttRoute { view: View; item: string | null; /** Open, or open on one rule only (`problems=payOverdue`). */ problems: boolean | RuleId; settings: false | SettingsTab; /** `unplaced=1`: the list of payments the chart cannot place (Payments). */ unplaced: boolean; compare: IsoDate | null; zoom: Zoom; /** «Финансы»' period (`period=`, quarter by default). */ period: FinancePeriod; /** `baseline=1`: the window that fixes a baseline. */ baseline: boolean; /** `setup=projects|people`: a list's setup window. */ setup: false | SetupList; filters: Filters }

declare global {
  interface Window {
    /** The design system: every component, the sample data and the rules. */
    ConeRedGantt: {
      Icon(p: IconProps): ReactElement; /** The kit's icon names, and where the glyphs come from (Lucide, ISC). */ ICON_NAMES: string[]; ICON_NODES: Record<string, [string, Record<string, string>][]>; ICON_SOURCE: { name: string; version: string; licence: string; url: string }; Button(p: ButtonProps): ReactElement; IconButton(p: IconButtonProps): ReactElement;
      Segmented(p: SegmentedProps): ReactElement; InfoTip(p: InfoTipProps): ReactElement; Select(p: SelectProps): ReactElement; /** Places a popover against the window beside its anchor; null until placed. */ usePlaced(open: boolean, anchor: { current: HTMLElement | null }, pop: { current: HTMLElement | null }, opts?: { /** A spacing token: the gap to the anchor. */ gap?: string; /** A spacing token: moves it that far to the left. */ dx?: string; match?: boolean; fit?: boolean; onLost?: () => void }): { left: number; top: number; maxHeight?: number; minWidth?: number } | null; Toggle(p: ToggleProps): ReactElement; SearchField(p: SearchFieldProps): ReactElement; FilterChip(p: FilterChipProps): ReactElement; Stepper(p: StepperProps): ReactElement;
      StatusPill(p: StatusPillProps): ReactElement; Tag(p: TagProps): ReactElement; Counter(p: CounterProps): ReactElement;
      Avatar(p: AvatarProps): ReactElement; Skel(p: SkelProps): ReactElement;
      /** A size token's value in px (`tokenPx('sp-8')` = 8), a duration's in ms; read from the stylesheet. */ tokenPx(name: string): number; tokenMs(name: string): number; /** A token's value as written, for an SVG attribute. */ tokenRaw(name: string): string;
      StateView(p: StateViewProps): ReactElement; StatusStrip(p: StatusStripProps): ReactElement | null; ChartSkeleton(p: ChartSkeletonProps): ReactElement;
      TimeScale(p: TimeScaleProps): ReactElement; NonWorkingDays(p: NonWorkingDaysProps): ReactElement; TodayLine(p: TodayLineProps): ReactElement;
      GanttBar(p: GanttBarProps): ReactElement[]; Milestone(p: MilestoneProps): ReactElement[]; DependencyLayer(p: DependencyLayerProps): ReactElement;
      LoadStrip(p: LoadStripProps): ReactElement; PaymentMarker(p: PaymentMarkerProps): ReactElement[] | null; GanttGrid(p: GanttGridProps): ReactElement;
      AppSidebar(p: AppSidebarProps): ReactElement; NAV_GROUPS: [string, View[]][]; VIEW_ICON: Record<View, string>; FilterBar(p: FilterBarProps): ReactElement; FilterPanel(p: { anchor: { current: HTMLElement | null }; onClose: () => void; onReset?: (() => void) | null; children: ReactNode }): ReactElement; useShowSummary(): boolean; CompareBar(p: CompareBarProps): ReactElement;
      TextInput(p: TextInputProps): ReactElement; NumberInput(p: NumberInputProps): ReactElement; DateField(p: DateFieldProps): ReactElement;
      parseNumber(text: string, lang: Lang): number | null;
      ChangeLog(p: ChangeLogProps): ReactElement; ChangeGroup(p: ChangeGroupProps): ReactElement; EditFoot(p: EditFootProps): ReactElement; SummaryBar(p: SummaryBarProps): ReactElement; MonthTable(p: MonthTableProps<any>): ReactElement; EvmCard(p: EvmCardProps): ReactElement; TrendChart(p: TrendChartProps): ReactElement | null;
      Dialog(p: DialogProps): ReactElement; ItemDialog(p: ItemDialogProps): ReactElement | null; PaymentDialog(p: PaymentDialogProps): ReactElement; UnplacedDialog(p: UnplacedDialogProps): ReactElement; FeeRows(p: { data: GanttDataShape; list: GanttCost[]; onOpen?: ((id: string) => void) | null; onAdd?: (() => void) | null }): ReactElement; MultiSelect(p: { label: string; options: { value: string; label: string; hint?: string }[]; values: string[]; onChange: (v: string[]) => void; /** A filter: nothing chosen means all, said as a value. */ allLabel?: string; /** A choice still to make, faint. */ placeholder?: string; readOnly?: boolean }): ReactElement; DayRateRows(p: { day: DayRate; date: IsoDate | null; amount: number | null; currency: string; data: GanttDataShape; error?: string | null; lock?: boolean }): ReactElement | null; useDayRate(data: GanttDataShape, date: IsoDate | null, currency: string, getRate?: PaymentEdit['getRate'], keep?: { date: IsoDate; rate?: number | null; rateSource?: 'nbu' | 'manual'; currency?: string } | null): DayRate; ProblemsDialog(p: ProblemsDialogProps): ReactElement; SettingsDialog(p: SettingsDialogProps): ReactElement; ProjectsSetupDialog(p: ProjectsSetupDialogProps): ReactElement; PeopleSetupDialog(p: PeopleSetupDialogProps): ReactElement; ToggleList(p: ToggleListProps): ReactElement;
      ChangesList(p: ChangesListProps): ReactElement; Legend(p: LegendProps): ReactElement;
      PortfolioView(p: PortfolioViewProps): ReactElement | null; ProjectView(p: ProjectViewProps): ReactElement | null;
      CostsView(p: CostsViewProps): ReactElement | null; FinanceView(p: FinanceViewProps): ReactElement; usePayDraft(data: GanttDataShape, edit?: RateWriter | null): PayDraft; PayPeriods(p: PayPeriodsProps): ReactElement; ProjectFinanceDialog(p: ProjectFinanceDialogProps): ReactElement; BaselineDialog(p: BaselineDialogProps): ReactElement; CostDialog(p: CostDialogProps): ReactElement; Pref(p: PrefProps): ReactElement; ReadRow(p: { name: ReactNode; hint?: ReactNode; children: ReactNode }): ReactElement; PrefGroup(p: { title?: ReactNode; /** Said in place of the card when the group has nothing. */ empty?: string | null; children?: ReactNode }): ReactElement;
      PeopleView(p: PeopleViewProps): ReactElement | null; PaymentsView(p: PaymentsViewProps): ReactElement | null; ChangesView(p: ChangesViewProps): ReactElement | null; GanttApp(p: GanttAppProps): ReactElement;
      /** The sample plan (invented names and dates, the real shape). */
      GanttData: GanttDataShape;
      /** The chart's rules as pure functions; nothing is stored, everything is recomputed on load. */
      GanttRules: {
        progress(data: GanttDataShape, item: GanttItem): { est: number; spent: number; ratio: number } | null;
        criticalPath(data: GanttDataShape, epicKey: string): Set<string>;
        placeOf(data: GanttDataShape, item: GanttItem): { start: IsoDate; due: IsoDate; from: 'own' | 'parent' | 'epic' } | null; weeklyLoad(data: GanttDataShape, personId: string, mondays: DayNum[], opts?: { loadUnder?: number; loadOver?: number }): WeekLoad[];
        warnings(data: GanttDataShape, opts?: { blockedLimit?: number; horizonWeeks?: number }): GanttWarning[];
        warningText(data: GanttDataShape, w: GanttWarning, L: GanttLang): string;
        /** The people with open work assigned to them (Jira's Assignee). */
        assigned(data: GanttDataShape): GanttPerson[];
        /** Earned value in hours (20/80 earning rule) for the company, a project, a milestone or an item with its sub-tasks; null with no estimates. */
        evm(data: GanttDataShape, scope: { all: true } | { project: string | string[] } | { epic: string } | { key: string }): EvmFigures | null;
        /** SPI and CPI below this (0.9) are a problem (lowSpi, lowCpi) and are drawn in the danger ink. */
        EVM_LIMIT: number;
        /** An index's status: good (≥ 1), warn (EVM_LIMIT…1), bad (below), null with none. */
        evmTier(x: number | null): 'good' | 'warn' | 'bad' | null;
        /** Whether a project is ongoing work with no end date. */ ongoing(data: GanttDataShape, projectId: string): boolean;
        /** Whole days off (part-day absences are not in it). */
        offDays(data: GanttDataShape, personId: string): Set<DayNum>;
        /** Absences for part of a day by day: the hours, the note, the share of the working day. */
        partOff(data: GanttDataShape, personId: string): Map<DayNum, { hours: number; note: string | null; share: number }>;
        timeOffIn(data: GanttDataShape, personId: string, from: IsoDate, to: IsoDate): { from: IsoDate; to: IsoDate; note: string | null; hours?: number | null }[];
        offNote(data: GanttDataShape, personId: string, day: DayNum): string | null;
        kids(data: GanttDataShape, key: string): GanttItem[];
        planAt(data: GanttDataShape, iso: IsoDate): Record<string, { start: IsoDate | null; due: IsoDate | null; existed: boolean; closedAfter: boolean }>;
        changes(data: GanttDataShape, from: IsoDate, to: IsoDate): ChangesListProps['rows'];
        milestoneMoves(epic: GanttItem): { first: IsoDate | null; current: IsoDate | null; moves: number };
        shift(a: IsoDate | null, b: IsoDate | null): number | null;
        DEFAULTS: { blockedLimit: number; horizonWeeks: number };
      };
      /** What the views share: filters, range, compared plan, links. */
      /** The list column's width the viewer drags (GanttGrid reads it; GanttApp provides it from Settings). */
      GanttLayoutContext: Context<{ /** The views' summary shown (Settings `summary`). */ summary?: boolean; labelW: number | null; onLabelW: (w: number | null) => void; colW?: Record<string, number>; onColW?: (key: string, w: number | null) => void } | null>;
      GanttView: { /** What a list filter keeps: null for all, else the values. */ chosen<T extends string>(list?: T[] | T | 'all' | null): T[] | null; context(data: GanttDataShape, o: { filters: Filters; compare?: IsoDate | null; warnings?: GanttWarning[]; L?: GanttLang }): unknown; visibleWarnings(data: GanttDataShape, w: GanttWarning[], f: Filters): GanttWarning[]; linksFor(data: GanttDataShape, keys: string[], critical: Set<string>): GanttGridProps['links']; payMarker(data: GanttDataShape, p: GanttPayment, L: GanttLang, o?: { amount?: boolean; tail?: boolean }): NonNullable<GanttRow['pays']>[number]; /** The plan without the projects the settings hide; `full` keeps the whole plan. */ /** The plan with Settings' priorities and hours a month applied. */ withSettings(data: GanttDataShape, s: GanttSettingsShape): GanttDataShape; visiblePlan(data: GanttDataShape, s: GanttSettingsShape): GanttDataShape & { full: GanttDataShape; hiddenCount: number; hiddenIds: string[]; switchedOff: number }; /** Drops problems about hidden projects. */ onlyVisible(plan: GanttDataShape & { hiddenIds?: string[] }, w: GanttWarning[]): GanttWarning[]; /** Projects in priority order: ranked (1…100) highest first, then those with 0 (no priority yet), each group by name. */ byPriority<T extends { name: string; priority: number }>(list: T[], prioOf?: (p: T) => number): T[] };
      /** Payments: dates, state, month totals and the four payment warnings; amounts only from the local file. */
      /** The reporting currency, the planning rates, the calendar months (shared by payments and procurements). */
      GanttMoney: { reporting(data: GanttDataShape): string; toReporting(data: GanttDataShape, amount: number, currency: string): number; currencies(data: GanttDataShape): string[]; monthsBetween(from: DayNum, to: DayNum): { from: DayNum; to: DayNum }[] };
      /** Procurements: per project (direct) and shared (indirect), what they cost a month in the reporting currency. */
      GanttFinance: { BASES: GanttRate['basis'][]; PERIODS: FinancePeriod[]; rates(data: GanttDataShape): GanttRate[]; ratesOf(data: GanttDataShape, person: string): GanttRate[]; rateOn(data: GanttDataShape, person: string, day: IsoDate): GanttRate | null;
        hourly(data: GanttDataShape, r: GanttRate | null): number; monthHours(data: GanttDataShape, person: string): number; impliedHourly(data: GanttDataShape, person: string, r: Pick<GanttRate, 'amount' | 'currency'>): number;
        labour(data: GanttDataShape, from: DayNum, to: DayNum): { hours: number; cost: number; unrated: number; idle: number; byProject: Record<string, { hours: number; cost: number; unrated: number }> };
        sharedSplit(data: GanttDataShape, from: DayNum, to: DayNum): { byProject: Record<string, number>; total: number; procurement: number; idle: number; unallocated: number };
        directCost(data: GanttDataShape, pid: string, from: DayNum, to: DayNum): number; received(data: GanttDataShape, pid: string, from: DayNum, to: DayNum): { sum: number; estimated: boolean };
        span(data: GanttDataShape, period: FinancePeriod): { from: DayNum; to: DayNum }; budgetOf(data: GanttDataShape, pid: string): GanttBudget | null; forecast(data: GanttDataShape, pid: string): FinanceForecast;
        pnl(data: GanttDataShape, period: FinancePeriod, opts?: { project?: string | string[] }): { from: DayNum; to: DayNum; rows: FinanceRow[]; total: Omit<FinanceRow, 'project' | 'forecast'>; unallocated: number; idle: number; sharedProcurement: number };
        months(data: GanttDataShape, period: FinancePeriod, opts?: { project?: string | string[] }): FinanceMonth[];
        edit: { saveRate(list: GanttRate[], r: GanttRate): GanttRate[]; dropRate(list: GanttRate[], id: string): GanttRate[]; saveBudget(list: GanttBudget[], b: GanttBudget): GanttBudget[] } };
      GanttCosts: { KINDS: GanttCost['kind'][]; BILLING: GanttCost['billing'][]; all(data: GanttDataShape): GanttCost[]; byId(data: GanttDataShape, id: string): GanttCost | null; forProject(data: GanttDataShape, pid: string): GanttCost[]; shared(data: GanttDataShape): GanttCost[]; state(data: GanttDataShape, c: GanttCost): 'planned' | 'active' | 'ended' | 'paid'; perMonth(data: GanttDataShape, c: GanttCost): number; inMonth(data: GanttDataShape, c: GanttCost, from: DayNum, to: DayNum): number; months(data: GanttDataShape, from: DayNum, to: DayNum, opts?: { project?: string | string[] }): { from: DayNum; to: DayNum; direct: number; shared: number; total: number }[]; thisMonth(data: GanttDataShape, opts?: { project?: string | string[] }): { from: DayNum; to: DayNum; direct: number; shared: number; total: number }; onceUsd(data: GanttDataShape, c: GanttCost): number; /** Where a cost goes: `{projectId: share}`, empty when shared. */ shares(data: GanttDataShape, c: Pick<GanttCost, 'kind' | 'project'> & { payments?: string[] }): Record<string, number>; fees(data: GanttDataShape, opts?: { project?: string | 'all'; payment?: string }): GanttCost[]; edit: { save(list: GanttCost[], c: GanttCost): GanttCost[]; drop(list: GanttCost[], id: string): GanttCost[] } };
      GanttPay: { info(data: GanttDataShape, p: GanttPayment): GanttPaymentInfo; 
        /** The payment with one receipt added (no index), replaced or removed; pure. */
        edit: { receipt(p: GanttPayment, r: GanttPayment['received'][number], index?: number | null): GanttPayment; dropReceipt(p: GanttPayment, index: number): GanttPayment; }; toUsd(data: GanttDataShape, amount: number, currency: string): number; receiptUsd(data: GanttDataShape, p: GanttPayment, r: GanttPayment['received'][number]): number | null; overdue(data: GanttDataShape, opts?: { project?: string | 'all' }): { usd: number; count: number; oldestDays: number; ids: string[] }; reporting(data: GanttDataShape): string; forProject(data: GanttDataShape, pid: string): GanttPayment[]; forEpic(data: GanttDataShape, key: string): GanttPayment[]; byKey(data: GanttDataShape, key: string): GanttPayment | null; months(data: GanttDataShape, from: DayNum, to: DayNum, opts?: { project?: string | 'all' }): MoneyMonth[]; warnings(data: GanttDataShape): GanttWarning[] };
      /** The page's words: `make(lang)` is one language, cached; GanttApp passes it down through the context. */
      GanttI18n: { make(l: Lang): GanttLang; LANGS: Lang[] };
      GanttI18nContext: unknown;
      /** The current language in any component; Russian outside a provider. */
      useI18n(): GanttLang;
      /** The viewer's settings: bounds, defaults, read and kept in this browser. */
      GanttSettings: { DEFAULTS: GanttSettingsShape; BOUNDS: { blockedLimit: [number, number]; horizonWeeks: [number, number]; hoursMonth: [number, number]; loadUnder: [number, number]; loadOver: [number, number]; labelW: [number, number]; colW: [number, number] }; /** `lang`, `theme`, `labelW`, `colW`, `rail`: always this browser's. */ PERSONAL: string[]; clamp(s: Partial<GanttSettingsShape>): GanttSettingsShape; load(): GanttSettingsShape; save(s: Partial<GanttSettingsShape>): void; personal(s: GanttSettingsShape): Pick<GanttSettingsShape, 'lang' | 'theme'>; shared(s: GanttSettingsShape): Omit<GanttSettingsShape, 'lang' | 'theme'> };
      /** The plan's lookups, built once per plan object. */
      GanttIndex: { of(data: GanttDataShape): { kids(key: string): GanttItem[]; subtasksUnder(key: string): GanttItem[]; blockersOf(key: string): GanttItem[]; memo<T>(name: string, key: string, compute: () => T): T }; /** The projects a scope names: null for all, else ids. */ projects(scope?: string | string[] | 'all' | null): string[] | null };
      /** Calendar arithmetic; the words for dates are in `GanttLang`. */
      GanttDates: { dayNum(iso: IsoDate | null): DayNum | null; isoOf(n: DayNum): IsoDate; addDays(iso: IsoDate, n: number): IsoDate; weekday(n: DayNum): number; isWeekend(n: DayNum): boolean; mondayOf(n: DayNum): DayNum; workingDays(a: DayNum, b: DayNum): number; [k: string]: unknown };
      /** The chart's sizes, read from the tokens (--label-w, --row-h, --row-h-person). */
      chartSizes(): { labelW: number; rowH: number; rowHPerson: number };
      ZOOM_PPD: Record<Zoom, number>;
      parseGanttRoute(hash: string): GanttRoute;
      ganttRouteHash(r: GanttRoute): string;
    };
  }
}
