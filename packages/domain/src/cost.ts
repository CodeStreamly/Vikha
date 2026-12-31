// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A procurement as the plan carries it, its kinds, how it is paid and what its window records. */
import type { IsoDate } from './days.ts';
import type { Change, LogEntry } from './history.ts';
import type { RateSource } from './money.ts';

/** What a procurement window records; `cost.restore` is the «Undo» of a delete. */
export type CostAction = 'cost.add' | 'cost.edit' | 'cost.delete' | 'cost.restore';

/** The change a procurement window sends. */
export type CostChange = Change<CostAction>;

/** The kinds of cost: three of procurement, a commission or a referral fee, and the company's other costs (`overhead`). */
export const COST_KINDS = ['tool', 'contractor', 'other', 'fee', 'overhead'] as const;

/** What a cost is. */
export type CostKind = (typeof COST_KINDS)[number];

/** What one of the company's other costs is for. */
export const COST_CATEGORIES = ['rent', 'bank', 'accounting', 'legal', 'taxes', 'office', 'other'] as const;

/** The category an `overhead` is listed under. */
export type CostCategory = (typeof COST_CATEGORIES)[number];

/** How a procurement is paid. */
export type CostBilling = 'month' | 'year' | 'once';

/**
 * A procurement, a referral fee or another cost of the company; `id` is null for a new one.
 *
 * @remarks
 * An `overhead` always has its category and no other kind has one. A cost of no project is the whole company's.
 */
export interface GanttCost {
  id: string | null;
  kind: CostKind;
  category?: CostCategory;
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
