// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a change to the statuses and types is kept under, the address of the one who made it in one spelling, and that
 * the plan's tasks are drawn by the lists it leaves.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import { changeWork } from '../../src/application/work.ts';
import { makeEmail } from '../factories.ts';
import { MemoryTasks } from '../memoryTasks.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeOwnTask, makeTold } from '../ownTasks.ts';
import { MemoryProjects } from '../projects.ts';
import { MemoryPayments } from '../support.ts';
import { makeMoving, makeStatusAdded, makeStatusEdited, statusCalled } from '../work.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** What this store's lists are changed with: the plan has one task of «Harbor», kept in Vikha. */
function changingWork(work: MemoryWork): { readonly work: MemoryWork; readonly plan: PlanService } {
  const projects = new MemoryProjects([makeHarbor()]);
  const ownTasks = new MemoryTasks(work, projects);
  ownTasks.kept.set('ACME-1', { ...makeTold(makeOwnTask('ACME-1')), task: makeOwnTask('ACME-1') });
  return { work, plan: new PlanService({ ...makePlanSources(new MemoryPayments()), projects, ownTasks }) };
}

/** Who makes a change of these tests. */
const DANA = { rights: OWNERS_RIGHTS, by: makeEmail(), comment: '', moving: makeMoving() } as const;

test('a change is kept under its maker’s address in small letters, with their reason', async () => {
  const store = new MemoryWork();
  const changer = { ...DANA, by: makeEmail().toUpperCase(), comment: 'Agreed' };
  await changeWork(changingWork(store), makeStatusAdded(), changer);
  assert.deepEqual(store.lines, [{ by: makeEmail(), comment: 'Agreed', summary: 'Added the status «Testing»' }]);
});

test('what the example adds is kept as the example’s', async () => {
  const store = new MemoryWork();
  await changeWork(changingWork(store), makeStatusAdded(), { ...DANA, isExample: true });
  assert.deepEqual([...store.example], ['new-1']);
});

test('a status renamed is what the plan calls it at once', async () => {
  const sources = changingWork(new MemoryWork());
  const named = async (): Promise<unknown> => (await sources.plan.last()).plan.items.at(-1)?.statusName;
  const before = await named();
  await changeWork(sources, makeStatusEdited(statusCalled(sources.work.lists, 'todo'), { name: 'Next' }), DANA);
  assert.deepEqual([before, await named()], [null, 'Next']);
});
