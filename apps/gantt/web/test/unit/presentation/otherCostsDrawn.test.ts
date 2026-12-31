// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The company's other costs in the vendored GanttApp itself: one recorded and deleted in its window, the list of them,
 * and what the design system's profit and loss makes of those the page gives it.
 *
 * @remarks
 * «Undo» is offered in a note drawn past the page a test reads (`test/pressing.ts`), so putting back is tried on the
 * server (`test/interface/otherCosts.test.ts` there).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as React from 'react';
import type { GanttCost } from '../../../../design-system/index.d.ts';
import { saveCost } from '../../../src/application/costs.ts';
import { prepare } from '../../../src/domain/plan.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { FakeCosts, makeRent, makeTwoProjects } from '../../otherCosts.ts';
import { makePressedPage, stretchBrowser } from '../../pressing.ts';
import { makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** «Other costs» with these on the list and the window of `item` open (none: ''), over a server that keeps costs in memory. */
async function openCosts(item: string, costs: readonly GanttCost[] = []) {
  window.location.hash = `#/otherCosts?item=${item}`;
  const page = await makePressedPage(design);
  stretchBrowser();
  const server = new FakeCosts();
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render: page.draw }) } }),
    onCostSave: (cost, change) => saveCost(server, cost, change),
    signedIn: makeSignedInHere(),
  });
  await page.settled(() => {
    draw({ plan: makeTwoProjects(costs), strip: '', state: 'ready' }, {});
    return Promise.resolve();
  });
  return { page, server };
}

void test('AC4: another cost recorded in its window is sent with its category, and stands under it once it is kept', async () => {
  const { page, server } = await openCosts('new');
  await page.write('Name', 'Coworking desks');
  await page.write('Amount', '1800');
  await page.write('Comment', 'the lease');
  await page.press('Add');
  assert.deepEqual(
    server.asked.map(([{ kind, category, project, amount, billing }, { action, comment }]) => [
      ...[kind, category, project, amount, billing],
      ...[action, comment],
    ]),
    [['overhead', 'other', null, 1800, 'month', 'cost.add', 'the lease']],
  );
  assert.match(page.words(), /Other\$1,800Coworking desks\$1,800 a month\$1,800since 31 Dec 2026/u);
  await page.leave();
});

void test('AC4: other costs are listed by their category, each with what it costs a month and its days', async () => {
  const tax = makeRent({ id: 'CO-002', category: 'taxes', title: 'Property tax', amount: 2400, billing: 'year' });
  const review = makeRent({ id: 'CO-003', category: 'legal', title: 'Contract review', amount: 500, billing: 'once' });
  const { page } = await openCosts('', [tax, review, makeRent({ id: 'CO-001', to: '2027-12-31' })]);
  const words = page.words();
  assert.match(words, /Rent\$1,800Office rentHarbor Estates\$1,800 a month\$1,8001 Jan 2026 – 31 Dec 2027/u);
  assert.match(words, /Legal—Contract reviewHarbor Estates\$500 once—1 Jan 2026/u);
  assert.match(words, /Taxes and fees\$200Property taxHarbor Estates\$2,400 a year\$200since 1 Jan 2026/u);
  await page.leave();
});

void test('AC6: another cost deleted in its window is sent whole, with its category, and leaves the list', async () => {
  const { page, server } = await openCosts('CO-001', [makeRent({ id: 'CO-001' })]);
  await page.press('Delete');
  await page.write('Comment', 'moved out');
  await page.press('Delete');
  assert.deepEqual(
    server.asked.map(([{ id, category }, { action, comment }]) => [id, category, action, comment]),
    [['CO-001', 'rent', 'cost.delete', 'moved out']],
  );
  assert.match(page.words(), /No other costs/u);
  await page.leave();
});

/** What December's profit and loss puts on each project with these costs: its own ones, then its share of the company's. */
function december(costs: readonly GanttCost[]): (string | number)[][] {
  const { rows } = design.GanttFinance.pnl(prepare(makeTwoProjects(costs)), 'month');
  return rows.map(({ project, direct, shared }) => [project.id, direct, shared]);
}

void test('AC5: a cost of no project is spread over the projects by the hours logged on each', () => {
  assert.deepEqual(december([makeRent({ id: 'CO-001' })]), [
    ['site', 0, 1350],
    ['app', 0, 450],
  ]);
});

void test('AC5: a cost of one project stays on that project, whole', () => {
  assert.deepEqual(december([makeRent({ id: 'CO-001', project: 'app' })]), [
    ['site', 0, 0],
    ['app', 1800, 0],
  ]);
});
