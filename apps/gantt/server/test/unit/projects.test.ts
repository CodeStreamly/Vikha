// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The projects a workspace knows: a renamed one stays itself with its old name kept, two are never made one by a
 * guess, and a project is found by its id, its name or a former name.
 */
import assert from 'node:assert/strict';
import type { GanttProject } from '@vikha/domain';
import { test } from 'vitest';
import { isSameName } from '../../src/domain/projectNames.ts';
import { projectNamed, projectNow, projectOf, recognized } from '../../src/domain/projects.ts';
import { projectsSeen } from '../../src/domain/sourcedProjects.ts';
import { sourcedTasks } from '../support.ts';
import { makeKnown, makeLumen, makeSeen, originTasks } from '../projects.ts';

/** The day the tasks are read. */
const TODAY = '2026-12-10';

/** The website after it was called «Acme Shop», until 5 Dec 2026 under its first name. */
function makeRenamed(): ReturnType<typeof makeKnown> {
  return makeKnown({
    name: 'Acme Shop',
    sources: [{ id: 't-1', name: 'Acme Shop' }],
    formerNames: [{ name: 'Acme — Website', until: '2026-12-05' }],
  });
}

/** A project of the chart. */
function makeProject(id: string, name: string, former: readonly string[] = []): GanttProject {
  return { id, name, priority: 0, team: [], formerNames: former.map((one) => ({ name: one, until: null })) };
}

test('AC1: a project renamed at its source keeps its id, its old name kept with the day it stopped', () => {
  assert.deepEqual(recognized([makeKnown()], [makeSeen({ name: 'Acme Shop' })], TODAY), [
    { ...makeRenamed(), formerNames: [{ name: 'Acme — Website', until: TODAY }] },
  ]);
});

test('AC1: a project called its first name again keeps the other name alone', () => {
  assert.deepEqual(recognized([makeRenamed()], [makeSeen()], TODAY), [
    makeKnown({ formerNames: [{ name: 'Acme Shop', until: TODAY }] }),
  ]);
});

test('AC1: a third name keeps the two before it, each with its day', () => {
  const [project] = recognized([makeRenamed()], [makeSeen({ name: 'Acme Store' })], TODAY);
  assert.deepEqual(project?.formerNames, [
    { name: 'Acme — Website', until: '2026-12-05' },
    { name: 'Acme Shop', until: TODAY },
  ]);
});

test('AC1: a name written with other signs or case is no other name', () => {
  assert.deepEqual(recognized([makeKnown()], [makeSeen({ name: 'ACME Website' })], TODAY), [
    makeKnown({ name: 'ACME Website', sources: [{ id: 't-1', name: 'ACME Website' }] }),
  ]);
});

test('a project whose source says the same, or is not in the tasks, is the very same one', () => {
  const [known, gone] = [makeKnown(), makeKnown({ id: 'app', name: 'App', sources: [{ id: 't-2', name: 'App' }] })];
  const next = recognized([known, gone], [makeSeen()], TODAY);
  assert.deepEqual([next.length, next[0] === known, next[1] === gone], [2, true, true]);
});

test('AC1: two projects that swap their names stay themselves, neither keeping the name the other now has', () => {
  const app = makeKnown({ id: 'app', name: 'App', sources: [{ id: 't-2', name: 'App' }] });
  const seen = [makeSeen({ name: 'App' }), makeSeen({ id: 't-2' })];
  assert.deepEqual(
    recognized([makeKnown(), app], seen, TODAY).map(({ id, name, formerNames }) => [id, name, formerNames]),
    [
      ['acmewebsite', 'App', []],
      ['app', 'Acme — Website', []],
    ],
  );
});

test('AC1: a project met first after its rename has the name its tasks were read with among the former ones', () => {
  assert.deepEqual(recognized([], [makeSeen({ name: 'Acme Shop', earlier: ['Acme — Website'] })], TODAY), [
    { ...makeRenamed(), id: 'acmeshop', formerNames: [{ name: 'Acme — Website', until: TODAY }] },
  ]);
});

test('a source not known yet joins the only project whose source is called so, with the names it was read with', () => {
  assert.deepEqual(recognized([makeKnown()], [makeSeen({ id: 't-9', earlier: ['Acme Old'] })], TODAY), [
    makeKnown({
      sources: ['t-1', 't-9'].map((id) => ({ id, name: 'Acme — Website' })),
      formerNames: [{ name: 'Acme Old', until: TODAY }],
    }),
  ]);
});

test('a new project under a name another one only had is a project of its own, with an id no other has or had', () => {
  const seen = [makeSeen({ name: 'Acme Shop' }), makeSeen({ id: 't-2' }), makeSeen({ id: 't-3', name: 'Acme Shop 2' })];
  const taken = [makeRenamed(), makeKnown({ id: 'acmewebsite2', name: 'Other', sources: [] })];
  const next = recognized(taken, seen, TODAY);
  assert.deepEqual(
    next.map(({ id, name }) => [id, name]),
    [
      ['acmewebsite', 'Acme Shop'],
      ['acmewebsite2', 'Other'],
      ['acmewebsite3', 'Acme — Website'],
      ['acmeshop2', 'Acme Shop 2'],
    ],
  );
});

test('an id a former name gave is not given to a new project of that name', () => {
  const shop = { ...makeRenamed(), id: 'acmeshop' };
  const next = recognized([shop], [makeSeen({ id: 't-2' })], TODAY);
  assert.deepEqual(
    next.map(({ id }) => id),
    ['acmeshop', 'acmewebsite2'],
  );
});

test('a source named as two projects are is a third one, never a guess between them', () => {
  const twins = [makeKnown(), makeKnown({ id: 'twin', sources: [{ id: 't-2', name: 'Acme — Website' }] })];
  const next = recognized(twins, [makeSeen({ id: 't-3' })], TODAY);
  assert.deepEqual(
    next.map(({ id }) => id),
    ['acmewebsite', 'twin', 'acmewebsite2'],
  );
});

test('projects of names with no Latin letter are apart, as are names of signs alone', () => {
  const seen = ['Κήπος', 'Αυλή', '—', '?'].map((name, at) => makeSeen({ id: `t-${String(at)}`, name }));
  assert.deepEqual(
    recognized([], seen, TODAY).map(({ id, name }) => [id, name]),
    [
      ['none', 'Κήπος'],
      ['none2', 'Αυλή'],
      ['none3', '—'],
      ['none4', '?'],
    ],
  );
});

test('the tasks tell each project of a source once, with each other name they were read with once', () => {
  const [first, second, third] = [originTasks('Shop'), originTasks('Shop', 'Shop!'), originTasks('Shop', 'Mall')];
  assert.deepEqual(projectsSeen([...sourcedTasks(), ...first, ...second, ...third]), [
    { id: 't-1', name: 'Shop', earlier: ['Acme — Website', 'Mall'] },
  ]);
});

test('a task with an empty project name tells of none', () => {
  const tasks = originTasks('').slice(0, 1);
  assert.deepEqual([projectsSeen(tasks), tasks.map(projectOf([makeKnown()]))], [[], [null]]);
});

test('a task is of the project of its source, else of the one its tracker called so, else of its name alone', () => {
  const app = makeKnown({ id: 'app', name: 'App', sources: [] });
  const of = projectOf([makeRenamed(), app]);
  const [named] = originTasks('Whatever');
  const [plain] = sourcedTasks();
  assert.ok(named !== undefined && plain !== undefined);
  assert.deepEqual(
    [named, { ...plain, project: 'APP' }, { ...plain, project: 'Acme Shop' }, plain, { ...plain, project: null }].map(
      (task) => of(task)?.id ?? null,
    ),
    ['acmewebsite', 'app', 'acmewebsite', 'acmewebsite', null],
  );
  assert.deepEqual(of(plain)?.name, 'Acme Shop');
});

test('AC1: a record kept under the id a former name gave is of the project that had it, when one alone did', () => {
  const shop = { ...makeRenamed(), id: 'acmeshop' };
  const twin = { ...shop, id: 'twin' };
  assert.deepEqual(
    [
      projectNow([shop], 'acmewebsite'),
      projectNow([shop], 'acmeshop'),
      projectNow([shop], 'elsewhere'),
      projectNow([shop], null),
      projectNow([shop, twin], 'acmewebsite'),
      projectNow([shop, makeKnown()], 'acmewebsite'),
      projectNow([makeKnown({ id: 'cafe', formerNames: [{ name: 'Κήπος', until: null }] })], 'none'),
    ],
    ['acmeshop', 'acmeshop', 'elsewhere', null, 'acmewebsite', 'acmewebsite', 'none'],
  );
});

test('AC4: a project is found by its id, its name in any case, then a former name; never one of several', () => {
  const projects = [
    makeProject('a', 'Acme — Shop', ['Lumen Works', 'Garden']),
    makeProject('b', 'Lumen Works', ['Garden']),
    makeProject('c', 'Twin'),
    makeProject('d', 'TWIN', ['Yard']),
  ];
  assert.deepEqual(
    ['b', 'acme shop', 'lumen works', 'Yard', 'Garden', 'Twin', 'Nobody', ' '].map((said) =>
      projectNamed(projects, said),
    ),
    ['b', 'a', 'b', 'd', null, null, null, null],
  );
});

test('a project with no former names is found by its name alone', () => {
  const plain: GanttProject = { id: 'a', name: 'Acme', priority: 0, team: [] };
  assert.deepEqual([projectNamed([plain], 'ACME'), projectNamed([plain], 'Lumen')], ['a', null]);
});

test('a name typed with its accent apart is the same name; one that differs by a vowel sign is another', () => {
  const projects = [makeProject('a', 'Caf\u00e9'), makeProject('b', '\u0915'), makeProject('c', '\u0915\u093f')];
  assert.deepEqual(
    ['Cafe\u0301', '\u0915', '\u0915\u093f'].map((said) => projectNamed(projects, said)),
    ['a', 'b', 'c'],
  );
});

test('names of signs alone are one whatever space is around them; «ß» and «ss» are two letters apart', () => {
  assert.deepEqual([isSameName(' — ', '—'), isSameName('Straße', 'Strasse')], [true, false]);
});

test('a source that joins a project tells no former name twice', () => {
  const known = makeKnown({ formerNames: [{ name: 'Acme Old', until: null }] });
  const [project] = recognized([known], [makeSeen({ id: 't-9', earlier: ['ACME OLD'] })], TODAY);
  assert.deepEqual(project?.formerNames, [{ name: 'Acme Old', until: null }]);
});

test('AC1: a project of two sources, one renamed, takes the name and leaves the other source as it was', () => {
  const app = { id: 't-2', name: 'Website app' };
  const two = makeKnown({ sources: [{ id: 't-1', name: 'Acme — Website' }, app] });
  const [renamed] = recognized([two], [makeSeen({ name: 'Acme Shop' })], '2026-12-03');
  assert.deepEqual([renamed?.name, renamed?.sources], ['Acme Shop', [{ id: 't-1', name: 'Acme Shop' }, app]]);
});

test('a source that joins one project leaves the others the very same ones', () => {
  const [website, lumen] = [makeKnown({ sources: [] }), makeLumen()];
  const [joined, left] = recognized([website, lumen], [makeSeen()], '2026-12-03');
  assert.deepEqual([joined?.sources, left === lumen], [[{ id: 't-1', name: 'Acme — Website' }], true]);
});
