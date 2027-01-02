// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project renamed in Vikha over a tracker that goes on naming it: what the plan shows, how long the name holds, and
 * how a file and a record find the project.
 */
import assert from 'node:assert/strict';
import type { ProjectsSeen } from '@vikha/domain';
import { test } from 'vitest';
import { ConflictError } from '../../src/domain/conflict.ts';
import { NotFoundError } from '../../src/application/money.ts';
import type { NamingAsked } from '../../src/domain/changingProjects.ts';
import { knownWith, projectNamed, projectOf } from '../../src/domain/projects.ts';
import { projectShown } from '../../src/domain/projectShown.ts';
import { makeCalendar, makeCalendarSources } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import {
  makeKnown,
  makeLumen,
  makeProjectChange,
  originTasks,
  renamingCopy,
  tasksBesideLumen,
  type Renaming,
} from '../projects.ts';
import { makePlanSources } from '../moneyServices.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { MemoryPayments, sourcedTasks } from '../support.ts';
import { MemoryTimeOff } from '../timeOff.ts';
import { rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The website opened at this version by one who sees every project. */
function makeOpened(seen = 0): Parameters<Renaming['naming']['change']>[0] {
  return { id: 'acmewebsite', seen, ...BY_ITSELF };
}

/** The website changed so in this copy. */
function change(copy: Renaming, asked: NamingAsked, seen = 0): ReturnType<Renaming['naming']['change']> {
  const action = 'step' in asked ? 'project.restore' : 'project.edit';
  return copy.naming.change(makeOpened(seen), asked, makeProjectChange(action));
}

/** The name and the former names of the plan's projects. */
async function named(copy: Renaming): Promise<(readonly [string, string, string[]])[]> {
  const { plan } = await copy.plans.last();
  return plan.projects.map(({ id, name, formerNames = [] }) => [id, name, formerNames.map((one) => one.name)]);
}

test('AC2: the plan shows the new name at once, its payments still on the project', async () => {
  const copy = await renamingCopy();
  const paid = (await copy.plans.last()).plan.payments?.map(({ id, project }) => [id, project]);
  const answered = await change(copy, { name: 'Acme Shop', code: 'shop' });
  const { plan } = await copy.plans.last();
  assert.deepEqual(plan.projects, [{ ...answered, priority: 0, team: ['dev-1', 'pm-1'] }]);
  assert.deepEqual([answered.id, answered.name, answered.code], ['acmewebsite', 'Acme Shop', 'SHOP']);
  assert.deepEqual(
    plan.payments?.map(({ id, project }) => [id, project]),
    paid,
  );
});

test('AC2: a step is put back over the version it was opened on, as a line of its own', async () => {
  const copy = await renamingCopy();
  await change(copy, { name: 'Acme Shop' });
  const back = await change(copy, { step: 0 }, 1);
  assert.deepEqual(
    [back.name, back.formerNames, back.log?.map(({ action, before }) => [action, before?.name, before?.step])],
    [
      'Acme — Website',
      [{ name: 'Acme Shop', until: '2026-12-03' }],
      [
        ['project.edit', 'Acme — Website', 0],
        ['project.restore', 'Acme Shop', 1],
      ],
    ],
  );
});

test('AC2: a change opened before another was saved is refused, and nothing changes', async () => {
  const copy = await renamingCopy();
  await change(copy, { name: 'Acme Shop' });
  await assert.rejects(change(copy, { name: 'Acme Portal' }), ConflictError);
  assert.deepEqual(await named(copy), [['acmewebsite', 'Acme Shop', ['Acme — Website']]]);
});

test('AC2: the name given in Vikha holds until the tracker itself calls the project something else', async () => {
  const copy = await renamingCopy();
  await change(copy, { name: 'Acme Shop' });
  await copy.plans.refresh();
  const held = await named(copy);
  copy.tracker.tasks = originTasks('Acme Portal');
  await copy.plans.refresh();
  assert.deepEqual(
    [held, await named(copy)],
    [
      [['acmewebsite', 'Acme Shop', ['Acme — Website']]],
      [['acmewebsite', 'Acme Portal', ['Acme — Website', 'Acme Shop']]],
    ],
  );
});

test('AC2: a project of a tracker with no ids is renamed too, its tasks still naming it as before', async () => {
  const copy = await renamingCopy();
  copy.tracker.tasks = sourcedTasks();
  await change(copy, { name: 'Acme Shop' });
  const held = await named(copy);
  copy.tracker.tasks = originTasks('Acme — Website');
  await copy.plans.refresh();
  const shop = [['acmewebsite', 'Acme Shop', ['Acme — Website']]];
  assert.deepEqual([held, await named(copy)], [shop, shop]);
  assert.deepEqual(copy.projects.known[0]?.sources, [{ id: 't-1', name: 'Acme — Website' }]);
});

test('AC7: a project its person does not see, and one the plan does not show, are not found alike', async () => {
  const copy = await renamingCopy([makeLumen()]);
  const refused = (id: string, projects: ProjectsSeen): Promise<void> =>
    assert.rejects(
      copy.naming.change({ id, seen: 0, ...saverOf(rightsOn(projects)) }, { name: 'Acme Shop' }, makeProjectChange()),
      new NotFoundError(id),
    );
  await refused('acmewebsite', ['lumenworks']);
  await refused('lumenworks', 'all');
  assert.deepEqual(copy.projects.known, [makeLumen(), makeKnown()]);
});

test('AC3: a name is taken by a project kept or shown alone, never by the project itself', async () => {
  const copy = await renamingCopy([makeLumen()]);
  await assert.rejects(change(copy, { name: 'LW' }), { field: 'name', message: '«LW» is taken by «Lumen Works»' });
  copy.tracker.tasks = [...sourcedTasks(), ...sourcedTasks().map((task) => ({ ...task, project: 'Omega' }))].map(
    (task, at) => ({ ...task, item: { ...task.item, key: `AC-${String(at)}`, parent: null } }),
  );
  await copy.plans.refresh();
  await assert.rejects(change(copy, { name: 'omega' }), { message: '«omega» is taken by «Omega»' });
});

test('AC4: a line of the payments file finds the project by its code, its name in Vikha and its former name', async () => {
  const copy = await renamingCopy();
  await change(copy, { name: 'Acme Shop', code: 'SHP', formerNames: ['Storefront'] });
  const { plan } = await copy.plans.last();
  assert.deepEqual(
    ['acmewebsite', 'shp', 'acme shop', 'storefront', 'Acme — Website', 'nobody'].map((said) =>
      projectNamed(plan.projects, said),
    ),
    ['acmewebsite', 'acmewebsite', 'acmewebsite', 'acmewebsite', 'acmewebsite', null],
  );
});

test('AC4: a name goes before a code, a code before a former name, and one said of two is not certain', () => {
  const plan = [
    makeKnown({ id: 'one', name: 'Alpha' }),
    makeKnown({ id: 'two', name: 'Beta', code: 'ALPHA', formerNames: [{ name: 'Gamma', until: null }] }),
    makeKnown({ id: 'three', name: 'Delta', code: 'GAMMA' }),
    makeKnown({ id: 'four', name: 'Zeta', code: 'TWIN' }),
    makeKnown({ id: 'five', name: 'Eta', code: 'TWIN' }),
    makeKnown({ id: 'six', name: 'Theta' }),
    makeKnown({ id: 'seven', name: 'Theta' }),
    makeKnown({ id: 'eight', name: 'Iota', code: 'THETA' }),
  ].map((project) => ({ ...projectShown(project), priority: 0, team: [] }));
  assert.deepEqual(
    ['alpha', 'gamma', 'twin', 'theta'].map((said) => projectNamed(plan, said)),
    ['one', 'three', null, null],
  );
});

test('AC4: a line that names no project finds none, a project that has no name neither', () => {
  const plan = [{ ...projectShown(makeKnown({ id: 'one', name: '' })), priority: 0, team: [] }];
  assert.deepEqual(
    ['', '  ', 'one'].map((said) => projectNamed(plan, said)),
    [null, null, 'one'],
  );
});

test('a project the tracker names as another was renamed to in Vikha is on the plan beside it', async () => {
  const copy = await renamingCopy();
  await change(copy, { name: 'Lumen Works' });
  copy.tracker.tasks = tasksBesideLumen().map((task) =>
    task.project === 'Lumen Works' ? { ...task, origin: { id: 't-9', readAs: 'Lumen Works' } } : task,
  );
  await copy.plans.refresh();
  assert.deepEqual(await named(copy), [
    ['acmewebsite', 'Lumen Works', ['Acme — Website']],
    ['lumenworks', 'Lumen Works', []],
  ]);
});

test('a task that names a renamed project by its first name alone, with no source, is on that project', () => {
  const renamed = makeKnown({ name: 'Acme Shop' });
  assert.deepEqual(
    sourcedTasks()
      .slice(0, 1)
      .map(projectOf([renamed])),
    [renamed],
  );
});

test('the projects known and shown are each there once', () => {
  const shown = [makeKnown({ name: 'Other' }), makeKnown({ id: 'app', name: 'App' })].map((project) => ({
    ...projectShown(project),
    ...{ priority: 0, team: [] },
  }));
  assert.deepEqual(knownWith([makeKnown()], shown), [makeKnown(), makeKnown({ id: 'app', name: 'App', sources: [] })]);
});

test('the plan is built again after a rename with the days away as last read, and a refused one builds nothing', async () => {
  const copy = await renamingCopy();
  let [events, builds] = [0, 0];
  const read = (): Promise<never> => {
    events += 1;
    return Promise.reject(new Error('the calendar is away'));
  };
  const calendar = makeCalendarSources({ ...makeCalendar(), events: read });
  const sources = makePlanSources(copy.payments);
  const tasks = {
    ...sources.tasks,
    tasks: () => {
      builds += 1;
      return sources.tasks.tasks();
    },
  };
  const plans = new PlanService({ ...sources, tasks, calendar });
  const { notes } = await plans.last();
  assert.equal(await plans.rebuiltAfter(() => Promise.resolve('saved'), BY_ITSELF.heldStill), 'saved');
  await assert.rejects(plans.rebuiltAfter(() => Promise.reject(new Error('refused')), BY_ITSELF.heldStill));
  assert.deepEqual([(await plans.last()).notes, events, builds], [notes, 1, 2]);
  assert.ok(notes.some((note) => note.endsWith('the calendar is away')));
});

test('the days away stay on the plan after a rename, one saved before the plan was ever read too', async () => {
  const daysAfter = async (isRead: boolean): Promise<string[]> => {
    const timeOff = new MemoryTimeOff();
    const calendar = makeCalendarSources(makeCalendar(makeTimeOff()), timeOff);
    const plans = new PlanService({ ...makePlanSources(new MemoryPayments()), timeOff, calendar });
    if (isRead) await plans.last();
    await plans.rebuiltAfter(() => Promise.resolve('saved'), BY_ITSELF.heldStill);
    return (await plans.last()).plan.timeOff.map(({ note }) => note);
  };
  const days = ['Vacation — Danka', 'Day off'];
  assert.deepEqual([await daysAfter(true), await daysAfter(false)], [days, days]);
});

test('whoever reads the plan while a change is saved is given the plan after it', async () => {
  const copy = await renamingCopy();
  const saving = change(copy, { name: 'Acme Shop' });
  const read = copy.plans.last().then(() => named(copy));
  await saving;
  assert.deepEqual((await read)[0]?.[1], 'Acme Shop');
});
