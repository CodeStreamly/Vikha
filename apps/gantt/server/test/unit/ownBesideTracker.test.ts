// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made in Vikha itself beside a tracker that later names one of its own the same: two projects, each under an
 * id of its own, and no task of the tracker's lands on ours.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { NamingAsked } from '../../src/domain/changingProjects.ts';
import { projectOf } from '../../src/domain/projects.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { harborMade, makeAsked, makeMaker, makeAdding, tasksBeside } from '../ownProjects.ts';
import { keptUnderId, makeKnown, makeProjectChange, renamingCopy, type Renaming } from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The ids of the plan's projects with whether each is ours, and the project of the task it names so, once the tracker answers this. */
async function drawn(copy: Renaming, tasks: SourcedTask[]): Promise<unknown[]> {
  copy.tracker.tasks = tasks;
  const { plan } = await copy.plans.refresh();
  const task = plan.items.find(({ key }) => key === 'AC-6');
  return [plan.projects.map(({ id, own = false }) => [id, own]), task?.project];
}

/** The same answer of the tracker read twice. */
async function drawnTwice(copy: Renaming, tasks: SourcedTask[]): Promise<unknown[]> {
  return [await drawn(copy, tasks), await drawn(copy, tasks)];
}

/** The project made in Vikha changed so, over the line that made it. */
async function changed(copy: Renaming, asked: NamingAsked): Promise<void> {
  await copy.naming.change({ id: 'harbor', seen: 1, rights: OWNERS_RIGHTS }, asked, makeProjectChange());
}

/** The website, ours, and the tracker's own under a free id, with its task on it. */
const APART = [
  [
    ['acmewebsite', false],
    ['harbor', true],
    ['harbor2', false],
  ],
  'harbor2',
];

test.each([
  ['with an id of its own', 't-9'],
  ['by its name alone', undefined],
])('a project the tracker brings later %s under our project’s name is another one, on every read', async (_how, id) => {
  const copy = await renamingCopy();
  await harborMade(copy);
  assert.deepEqual(await drawnTwice(copy, tasksBeside('Harbor', id)), [APART, APART]);
});

test.each([
  ['with an id of its own', 't-9'],
  ['by its name alone', undefined],
])(
  'a project the tracker brings later %s under a name ours only had is another one, on every read',
  async (_how, id) => {
    const copy = await renamingCopy();
    await harborMade(copy, { name: 'Pier', formerNames: ['Harbor'] });
    const both = [
      [
        ['acmewebsite', false],
        ['harbor2', false],
        ['pier', true],
      ],
      'harbor2',
    ];
    assert.deepEqual(await drawnTwice(copy, tasksBeside('Harbor', id)), [both, both]);
  },
);

test('the tracker’s project keeps its id when ours is renamed out of the name they shared', async () => {
  const copy = await renamingCopy();
  await harborMade(copy);
  await drawn(copy, tasksBeside('Harbor'));
  await changed(copy, { name: 'Pier' });
  const [projects, task] = await drawn(copy, tasksBeside('Harbor'));
  assert.deepEqual(projects, [
    ['acmewebsite', false],
    ['harbor2', false],
    ['harbor', true],
  ]);
  assert.equal(task, 'harbor2');
});

test('two projects of the tracker whose names make our id each keep one of their own', async () => {
  const copy = await renamingCopy();
  await harborMade(copy);
  const [first, second] = [tasksBeside('Harbor'), tasksBeside('Harbor \u00e9')];
  const tasks = [...first, ...second.filter(({ item }) => item.key === 'AC-6')].map((task, at) =>
    at < first.length ? task : { ...task, item: { ...task.item, key: 'AC-60' } },
  );
  await drawn(copy, tasks);
  const { plan } = await copy.plans.refresh();
  assert.deepEqual(
    plan.items.filter(({ key }) => key.startsWith('AC-6')).map(({ key, project }) => [key, project]),
    [
      ['AC-6', 'harbor2'],
      ['AC-60', 'harbor3'],
    ],
  );
});

test('a project named once with small letters and once with capitals stays one beside ours', async () => {
  const copy = await renamingCopy();
  await harborMade(copy);
  const more = tasksBeside('HARBOR').filter(({ item }) => item.key === 'AC-6');
  await drawn(copy, [
    ...tasksBeside('Harbor'),
    ...more.map((task) => ({ ...task, item: { ...task.item, key: 'AC-60' } })),
  ]);
  assert.deepEqual(
    copy.projects.known.map(({ id }) => id),
    ['acmewebsite', 'harbor', 'harbor2'],
  );
});

test('AC1: a project made here is on the plan with no task, and a payment kept before under its name stays off it', async () => {
  const copy = await renamingCopy();
  await keptUnderId(copy, 'PL-5', 'harbor');
  const made = await harborMade(copy);
  const { plan } = await copy.plans.last();
  assert.deepEqual(
    [made.id, plan.projects.at(-1), plan.payments?.filter(({ project }) => project === 'harbor2')],
    ['harbor2', { ...made, priority: 0, team: [] }, []],
  );
});

test('AC1: a manager limited to some projects has the new one opened to them, and one who sees every project needs nothing', async () => {
  const copy = await renamingCopy();
  await copy.naming.add(makeMaker(['acmewebsite']), makeAsked(), makeAdding());
  await copy.naming.add(makeMaker(), makeAsked({ name: 'Pier' }), makeAdding());
  assert.deepEqual(copy.projects.openedTo, ['dana@acme.example', null]);
});

test('a request that names nobody opens the new project to nobody', async () => {
  const copy = await renamingCopy();
  await copy.naming.add({ ...makeMaker(['acmewebsite']), email: null }, makeAsked(), makeAdding());
  assert.deepEqual(copy.projects.openedTo, [null]);
});

test('AC5: the project that has the name is not named to a maker who does not see it', async () => {
  const { naming } = await renamingCopy();
  const taken = naming.add(makeMaker([]), makeAsked({ name: 'Acme — Website' }), makeAdding());
  await assert.rejects(taken, { message: '«Acme — Website» is taken by another project', holder: null });
});

test('a project of the tracker that no task names any more leaves the plan, and ours stays', async () => {
  const copy = await renamingCopy();
  await harborMade(copy, { name: 'Pier' });
  await drawn(copy, tasksBeside('Harbor', 't-9'));
  const [projects] = await drawn(copy, tasksBeside('Acme — Website', 't-1'));
  assert.deepEqual(
    [projects, copy.projects.known.map(({ id }) => id)],
    [
      [
        ['acmewebsite', false],
        ['pier', true],
      ],
      ['acmewebsite', 'pier', 'harbor'],
    ],
  );
});

test('a name that a project of the tracker had gives the id it makes, as only ours gives way to a free one', () => {
  const formerNames = [{ name: 'Harbor', until: null }];
  const [task] = tasksBeside('Harbor').filter(({ item }) => item.key === 'AC-6');
  const named = [makeKnown({ formerNames }), makeKnown({ formerNames, own: makeAsked() })].map((known) =>
    task === undefined ? null : projectOf([known])(task)?.id,
  );
  assert.deepEqual(named, ['harbor', 'harbor2']);
});
