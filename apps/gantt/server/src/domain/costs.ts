// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Procurements and referral fees: what the procurement window may record, checked, and the id of a new one.
 *
 * @remarks
 * The author is a person of the plan; the comment (up to 2000 characters) and the summary (up to 500) are given. A new
 * one comes with no id, an edit or a delete with the id of the one it changes. A title; an amount from 0 below a
 * trillion; a currency code; a billing the design system knows; days as YYYY-MM-DD, the last not before the first;
 * seats a whole number from 1, or none; the project and the owner, when given, are of the plan; a note up to 2000
 * characters. A fee is paid once and names client payments our database holds; only a fee names payments. In another
 * currency than the reporting one, a rate given is above zero and has its source.
 */
import type { CostChange, GanttCost } from '@vikha/domain';
import { isDay } from './days.ts';
import { changeProblem, MAX_AMOUNT, REPORTING, RefusedError } from './recording.ts';

/** The kinds of procurement. */
const KINDS = new Set(['tool', 'contractor', 'other', 'fee']);

/** The billings the chart knows. */
const BILLING = new Set(['month', 'year', 'once']);

/** A currency code. */
const CURRENCY = /^[A-Z]{3,5}$/u;

/** A procurement's id: `CO`, a dash and three or more digits. */
const ID = /^CO-(\d{3,})$/u;

/** The longest note. */
const MAX_NOTE = 2000;

/** The longest title or vendor. */
const MAX_TEXT = 200;

/** What a procurement may refer to: the plan's people and projects, and our database's payments. */
interface Known {
  readonly people: ReadonlySet<string>;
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
function dayOf(value: string, name: string): string {
  if (!isDay(value)) throw new RefusedError(`${name}: a day as YYYY-MM-DD is needed`);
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
  if (cost.seats !== null && cost.seats < 1) return 'seats: a whole number, 1 or more';
  return null;
}

/** What is wrong with the rate of another currency; null when nothing is. */
function rateOf(cost: GanttCost): string | null {
  const { rate } = cost;
  if (cost.currency === REPORTING || rate === null || rate === undefined) return null;
  if (!(rate > 0 && rate < MAX_AMOUNT)) return 'the rate must be above zero';
  if (cost.rateSource !== 'nbu' && cost.rateSource !== 'manual') return 'the rate needs its source (nbu or manual)';
  return null;
}

/** What is wrong with the amount, the currency, the kind and the billing; null when nothing is. */
function moneyOf(cost: GanttCost): string | null {
  if (!(cost.amount >= 0 && cost.amount < MAX_AMOUNT)) return 'the amount is 0 or more';
  if (!CURRENCY.test(cost.currency)) return 'a currency code is needed (USD, EUR, USDT)';
  if (!BILLING.has(cost.billing) || !KINDS.has(cost.kind)) return 'a kind and a billing the chart knows are needed';
  return rateOf(cost);
}

/** The project or the owner named that the plan does not have; null when both are known or not named. */
function unknownRef(cost: GanttCost, known: Known): string | null {
  const refs = [
    ['project', cost.project, known.projects],
    ['owner', cost.owner, known.people],
  ] as const;
  const wrong = refs.find(([, value, held]) => value !== null && !held.has(value));
  return wrong === undefined ? null : `${wrong[0]} ${String(wrong[1])} is not on the plan`;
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
  const problems = [changeOf(change, cost, known), shapeOf(cost), moneyOf(cost), refsOf(cost, known)];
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
