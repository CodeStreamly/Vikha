// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Procurements, referral fees and the company's other costs: what their window may record, checked, and the id of a
 * new one.
 *
 * @remarks
 * The author is a person of the plan; the comment (up to 2000 characters) and the summary (up to 500) are given. A new
 * one comes with no id, an edit or a delete with the id of the one it changes. A title; an amount from 0 below a
 * trillion; a currency code; days as YYYY-MM-DD, the last not before the first;
 * seats a whole number from 1, or none; the project and the owner, when given, are of the plan; a note up to 2000
 * characters. A fee is paid once and names client payments our database holds; only a fee names payments. Another cost
 * of the company (`overhead`) has its category, and nothing else has one. In another currency than the reporting one, a
 * rate given is above zero and has its source.
 */
import { COST_CATEGORIES, type CostChange, type GanttCost } from '@vikha/domain';
import { isDay } from './days.ts';
import { changeProblem, MAX_AMOUNT, REPORTING, RefusedError } from './recording.ts';

/** A currency code. */
const CURRENCY = /^[A-Z]{3,5}$/u;

/** A procurement's id: `CO`, a dash and three or more digits. */
const ID = /^CO-(\d{3,})$/u;

/** The longest note. */
const MAX_NOTE = 2000;

/** The longest title or vendor. */
const MAX_TEXT = 200;

/** What is said of a day that is none. */
const NO_DAY = 'a day as YYYY-MM-DD is needed';

/** What is said of a field of a cost that is not as it must be, by the field's name. */
export const NOT_TAKEN = {
  kind: 'this kind of cost is not kept: it is a tool, a contractor, another purchase, a fee or one of «Other costs»',
  category: `say its category, one of: ${COST_CATEGORIES.join(', ')}`,
  billing: 'say how it is paid: once, every month or every year',
  amount: 'the amount is 0 or more',
  rate: 'the rate must be above zero',
  seats: 'seats: a whole number, 1 or more',
  from: `from: ${NO_DAY}`,
  to: `to: ${NO_DAY}`,
} as const;

/** What a procurement may refer to: the plan's people and projects, those it may be given to, and our database's payments. */
export interface Known {
  readonly people: ReadonlySet<string>;
  /** Whose a procurement may be, as its person knows them. */
  readonly owners: ReadonlySet<string | null>;
  readonly projects: ReadonlySet<string>;
  readonly payments: ReadonlySet<string>;
}

/** What is wrong with the change itself; null when nothing is. */
function changeOf(change: CostChange, cost: GanttCost, known: Known): string | null {
  const problem = changeProblem(change, known.people);
  if (problem !== null) return problem;
  if (change.action === 'cost.add' && cost.id !== null) return 'a new procurement has no id: the server gives it';
  if (change.action !== 'cost.add' && cost.id === null) return 'which procurement: an edit or a delete needs its id';
  return null;
}

/** A day as given, or a refusal naming the field. */
function dayOf(value: string, name: 'from' | 'to'): string {
  if (!isDay(value)) throw new RefusedError(NOT_TAKEN[name]);
  return value;
}

/** Whether the title, the vendor and the note fit. */
function textFits(cost: GanttCost): boolean {
  return cost.title.trim() !== '' && cost.title.length <= MAX_TEXT && cost.vendor.length <= MAX_TEXT;
}

/** What is wrong with the text, the days and the seats; null when nothing is. */
function shapeOf(cost: GanttCost): string | null {
  if (!textFits(cost)) return 'say what we buy (up to 200 characters), and the vendor in up to 200';
  if (cost.note.length > MAX_NOTE) return 'the note is up to 2000 characters';
  const first = dayOf(cost.from, 'from');
  if (cost.to !== null && dayOf(cost.to, 'to') < first) return 'the last day is not before the first';
  if (cost.seats !== null && cost.seats < 1) return NOT_TAKEN.seats;
  return null;
}

/** What is wrong with the rate of another currency; null when nothing is. */
function rateOf(cost: GanttCost): string | null {
  const { rate } = cost;
  if (cost.currency === REPORTING || rate === null || rate === undefined) return null;
  if (!(rate > 0 && rate < MAX_AMOUNT)) return NOT_TAKEN.rate;
  if (cost.rateSource !== 'nbu' && cost.rateSource !== 'manual') return 'the rate needs its source (nbu or manual)';
  return null;
}

/** What is wrong with the amount and the currency; null when nothing is. */
function moneyOf(cost: GanttCost): string | null {
  if (!(cost.amount >= 0 && cost.amount < MAX_AMOUNT)) return NOT_TAKEN.amount;
  if (!CURRENCY.test(cost.currency)) return 'a currency code is needed (USD, EUR, USDT)';
  return rateOf(cost);
}

/** The project or the owner named that the plan does not have; null when both are known or not named. */
function unknownRef(cost: GanttCost, known: Known): string | null {
  const refs = [
    ['project', cost.project, known.projects],
    ['owner', cost.owner, known.owners],
  ] as const;
  const wrong = refs.find(([, value, held]) => value !== null && !held.has(value));
  return wrong === undefined ? null : `${wrong[0]} ${String(wrong[1])} is not on the plan`;
}

/** What is wrong with the category: another cost has one and nothing else does; null when nothing is. */
function categoryOf({ kind, category }: GanttCost): string | null {
  if (kind === 'overhead') return category === undefined ? NOT_TAKEN.category : null;
  return category === undefined ? null : 'only a cost of «Other costs» has a category';
}

/** What is wrong with what it refers to; null when nothing is. */
function refsOf(cost: GanttCost, known: Known): string | null {
  const unknown = unknownRef(cost, known);
  if (unknown !== null) return unknown;
  if (cost.payments !== undefined && cost.kind !== 'fee') return 'only a fee names the client payments it was paid for';
  if (cost.kind === 'fee' && cost.billing !== 'once') return 'a fee is paid once';
  const missing = (cost.payments ?? []).filter((id) => !known.payments.has(id));
  return missing.length > 0 ? `no client payment ${missing.join(', ')} in our database` : null;
}

/**
 * The procurement to keep for this change, as sent (its log is the database's).
 *
 * @throws RefusedError with the reason the window shows.
 */
export function checked(cost: GanttCost, change: CostChange, known: Known): GanttCost {
  const problems = [
    ...[changeOf(change, cost, known), shapeOf(cost), moneyOf(cost)],
    ...[categoryOf(cost), refsOf(cost, known)],
  ];
  const problem = problems.find((found): found is string => found !== null);
  if (problem !== undefined) throw new RefusedError(problem);
  const { payments, ...rest } = cost;
  const kept: GanttCost = { ...rest, title: cost.title.trim(), vendor: cost.vendor.trim(), log: [] };
  return payments === undefined ? kept : { ...kept, payments };
}

/** The id of a new procurement: one above the highest `CO-NNN` held. */
export function nextId(held: readonly string[]): string {
  const numbers = held.flatMap((id) => {
    const found = ID.exec(id);
    return found?.[1] === undefined ? [] : [Number(found[1])];
  });
  return `CO-${String(Math.max(0, ...numbers) + 1).padStart(3, '0')}`;
}
