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
