// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project the tasks name by its name alone, beside a former name that gives its id: it is kept as a project of its
 * own, so what is kept for it stays its own once the tasks no longer name it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { NamingAsked } from '../../src/domain/changingProjects.ts';
import type { KnownProject } from '../../src/domain/projects.ts';
import {
  keptUnderId,
  makeKnown,
  makeProjectChange,
  originTasks,
  renamingCopy,
  tasksBesideLumen,
  type Renaming,
} from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** Lumen Works as kept by its name alone. */
function makeAlone(over: Partial<KnownProject> = {}): KnownProject {
  return { id: 'lumenworks', name: 'Lumen Works', sources: [], formerNames: [], ...over };
}

/** The website given these former names by one who sees every project. */
async function named({ naming }: Renaming, asked: NamingAsked): Promise<void> {
  await naming.change({ id: 'acmewebsite', seen: 0, rights: OWNERS_RIGHTS }, asked, makeProjectChange());
}

/** The projects kept beside the website. */
function beside({ projects }: Renaming): KnownProject[] {
  return projects.known.filter(({ id }) => id !== 'acmewebsite');
}

/** The project a payment kept under this id is of, once the tracker names the website alone again. */
async function paidAfter(copy: Renaming, kept: string): Promise<string | null> {
  await keptUnderId(copy, 'PL-5', kept);
  copy.tracker.tasks = originTasks('Acme — Website');
  await copy.plans.refresh();
  const { plan } = await copy.plans.last();
  const isShown = plan.payments?.some(({ id }) => id === 'PL-5') === true;
  return isShown ? 'on the chart' : copy.plans.projectNow(kept);
}

/** What is kept beside the website now, and the project a payment kept for Lumen Works is of once it is gone. */
async function keptAlone(copy: Renaming): Promise<unknown[]> {
  return [beside(copy), await paidAfter(copy, 'lumenworks')];
}

test('a project first shown beside a former name that gives its id is kept, its payment its own once it is gone', async () => {
  const copy = await renamingCopy();
  await named(copy, { formerNames: ['Lumen Works'] });
  const before = beside(copy);
  copy.tracker.tasks = tasksBesideLumen();
  await copy.plans.refresh();
  assert.deepEqual([before, ...(await keptAlone(copy))], [[], [makeAlone()], 'lumenworks']);
});

test('a project shown when another is given a former name that gives its id is kept by that change', async () => {
  const copy = await renamingCopy();
  copy.tracker.tasks = tasksBesideLumen();
  await copy.plans.refresh();
  const before = beside(copy);
  await named(copy, { formerNames: ['Lumen Works \u00e9'] });
  assert.deepEqual([before, ...(await keptAlone(copy))], [[], [makeAlone()], 'lumenworks']);
});

test('a project shown when the source renames another out of a name that reads as its id is kept by that build', async () => {
  const name = 'Lumen Works \u00e9';
  const copy = await renamingCopy([makeKnown({ name, sources: [{ id: 't-1', name }] })]);
  copy.tracker.tasks = tasksBesideLumen();
  await copy.plans.refresh();
  const [website] = copy.projects.known;
  assert.deepEqual(website, makeKnown({ formerNames: [{ name, until: '2026-12-03' }] }));
  assert.deepEqual(await keptAlone(copy), [[makeAlone()], 'lumenworks']);
});

test('a former name whose id no project of the plan has brings a payment kept under it later', async () => {
  const copy = await renamingCopy();
  await named(copy, { formerNames: ['Old Garden'] });
  assert.equal(await paidAfter(copy, 'oldgarden'), 'on the chart');
  assert.deepEqual([copy.plans.projectNow('oldgarden'), beside(copy)], ['acmewebsite', []]);
});

test('a project of its name alone is kept once, though several tasks name it, and written once', async () => {
  const formerNames = ['Lumen Works', 'Acme Website \u00e9'].map((name) => ({ name, until: null }));
  const copy = await renamingCopy([makeKnown({ formerNames })]);
  copy.tracker.tasks = tasksBesideLumen().flatMap((task) =>
    task.item.key === 'AC-6' ? [task, { ...task, item: { ...task.item, key: 'AC-7' } }] : [task],
  );
  await copy.plans.refresh();
  await copy.plans.refresh();
  assert.deepEqual([copy.projects.known, copy.projects.writes], [[makeKnown({ formerNames }), makeAlone()], 1]);
});
