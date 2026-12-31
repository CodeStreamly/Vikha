// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Other costs of the tests: the office rent of the whole company, as the page sends it and as it is kept. */
import type { GanttCost } from '@vikha/domain';
import type { StoredCost } from '../src/domain/stored.ts';
import { makeStoredTool } from './factories.ts';
import { makePlanCost } from './planning.ts';

/** The rent of the office, 1800 USD a month from January 2026, of no project, new (no id); `over` changes some of it. */
export function makeRent(over: Partial<GanttCost> = {}): GanttCost {
  return makePlanCost({
    ...{ id: null, kind: 'overhead', category: 'rent', title: 'Office rent', vendor: 'Harbor Estates' },
    ...{ project: null, amount: 1800, from: '2026-01-01' },
    ...over,
  });
}

/** The rent of the office as the store holds it, 30 USD a month with its last day; `over` changes some of it. */
export function makeStoredRent(over: Partial<StoredCost> = {}): StoredCost {
  return makeStoredTool({
    ...{ id: 'CO-003', kind: 'overhead', category: 'rent', title: 'Office rent', vendor: 'Harbor Estates' },
    ...{ project: null, seats: null },
    ...over,
  });
}
