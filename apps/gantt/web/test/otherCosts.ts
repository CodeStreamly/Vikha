// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's other costs on the page: the office rent, a plan of two projects with hours logged on both, and a
 * server that keeps costs in memory.
 */
import type { GanttCost as KeptCost } from '@vikha/domain';
import type { CostChange, GanttCost } from '../../design-system/index.d.ts';
import type { CostsStore } from '../src/application/ports.ts';
import type { ServerPlan } from '../src/domain/plan.ts';
import { fee, plan } from './fixtures.ts';

/** The rent of the office, 1800 USD a month from January 2026 for the whole company, as its window sends a new one. */
export function makeRent(over: Partial<GanttCost> = {}): GanttCost {
  const { payments: _payments, ...cost } = fee({ title: 'Office rent', vendor: 'Harbor Estates', amount: 1800 });
  return { ...cost, kind: 'overhead', category: 'rent', billing: 'month', from: '2026-01-01', ...over };
}

/**
 * The plan on 31 December 2026 with these costs: Dana logged 30 hours on a task of «Site» that month and 10 on one of
 * «App».
 */
export function makeTwoProjects(costs: readonly GanttCost[] = []): ServerPlan {
  const { items, ...empty } = plan(['AC-1', 'AC-2']);
  const [site, app] = ['site', 'app'];
  const line = { person: 'dev-1', date: '2026-12-10' };
  return {
    ...empty,
    ...{ today: '2026-12-31', asOf: '2026-12-31T19:40', historyStart: '2026-01-01' },
    people: [{ id: 'dev-1', name: 'Dana Reyes', short: 'Dana', norm: 40 }],
    projects: [
      { id: site, name: 'Site', priority: 1, team: ['dev-1'] },
      { id: app, name: 'App', priority: 2, team: ['dev-1'] },
    ],
    items: items.map((item, at) => ({ ...item, project: at === 0 ? site : app })),
    worklogs: [
      { ...line, key: 'AC-1', hours: 30 },
      { ...line, key: 'AC-2', hours: 10 },
    ],
    payments: [],
    costs: [...costs],
  };
}

/** A server that keeps costs in memory, giving each new one the next id. */
export class FakeCosts implements CostsStore {
  /** Every save asked for, in order. */
  readonly asked: [GanttCost, CostChange][] = [];

  /** Keep the cost with its change in the history. */
  keep(cost: GanttCost, change: CostChange): Promise<KeptCost> {
    this.asked.push([cost, change]);
    const { rule: _rule, sourcing: _sourcing, ...said } = cost;
    const id = cost.id ?? `CO-00${String(this.asked.length)}`;
    return Promise.resolve({ ...said, id, log: [{ ...change, at: '2026-12-31T14:05' }] });
  }
}
