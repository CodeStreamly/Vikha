// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The name a project leaves when it is renamed, in Vikha or by its source: it joins the names the project had when no
 * other project is or was called so, nor has the id it reads as.
 */
import assert from 'node:assert/strict';
import type { ProjectsSeen } from '@vikha/domain';
import { test } from 'vitest';
import { changedProject } from '../../src/domain/changingProjects.ts';
import { recognized, type KnownProject } from '../../src/domain/projects.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import {
  makeChanging,
  makeKnown,
  makeLumen,
  makeProjectChange,
  makeProjectStep,
  makeSeen,
  originTasks,
  renamingCopy,
  type Renaming,
} from '../projects.ts';
import { rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** The day the projects are renamed. */
const TODAY = '2026-12-03';

/** Another name than «Lumen», read as the id its former name gives. */
const LIKE_LUMEN = 'Lumen \u00e9';

/** «Acme Shop», called «Acme — Website» till 1 Nov 2026, under the id its name now gave. */
function makeShop(): KnownProject {
  const formerNames = [{ name: 'Acme — Website', until: '2026-11-01' }];
  return makeKnown({ id: 'acmeshop', name: 'Acme Shop', sources: [{ id: 't-1', name: 'Acme Shop' }], formerNames });
}

/** A second «Acme — Website», under an id of its own. */
function makeSecond(over: Partial<KnownProject> = {}): KnownProject {
  return makeKnown({ id: 'acmewebsite2', sources: [{ id: 't-2', name: 'Acme — Website' }], ...over });
}

/** A project of no Latin id called this, known by the source's id `t-1`. */
function makeCalled(name: string, over: Partial<KnownProject> = {}): KnownProject {
  return makeKnown({ id: 'site', name, sources: [{ id: 't-1', name }], ...over });
}

/** The tasks of Acme Shop, and one of the second project, called this now. */
function besideShop(name: string): SourcedTask[] {
  return originTasks('Acme Shop').map((task) =>
    task.item.key === 'AC-6' ? { ...task, project: name, origin: { id: 't-2', readAs: name } } : task,
  );
}

/** A copy of both projects, the fixtures' payments kept under `acmewebsite`. */
async function shopsCopy(second = makeSecond()): Promise<Renaming> {
  const copy = await renamingCopy([makeShop(), second]);
  copy.tracker.tasks = besideShop('Acme — Website');
  return copy;
}

/** The second project as kept: its name now, the names it had and what its history says it was called. */
function secondOf({ projects }: Renaming): unknown[] {
  return projects.known
    .filter(({ id }) => id === 'acmewebsite2')
    .map(({ name, formerNames, log = [] }) => [name, formerNames, log.map(({ before }) => before?.name)]);
}

/** The projects the plan's payments are of. */
async function paidFor({ plans }: Renaming): Promise<unknown[] | undefined> {
  return (await plans.last()).plan.payments?.map(({ id, project }) => [id, project]);
}

/** The fixtures' payments, each of Acme Shop. */
const SHOPS = ['PL-1', 'PL-2', 'PL-5'].map((id) => [id, 'acmeshop']);

/** The names the project had once it is called «Garden» beside these: in Vikha, and by its source. */
function left(held: KnownProject, others: readonly KnownProject[]): string[][] {
  const { project } = changedProject([held, others], { name: 'Garden' }, makeChanging());
  const [seen] = recognized([held, ...others], [makeSeen({ name: 'Garden' })], TODAY);
  return [project, seen].map((one) => one?.formerNames.map(({ name }) => name) ?? []);
}

test('a project renamed in Vikha leaves a name another had to that one, whoever renames it, and its history says it', async () => {
  const after = async (projects: ProjectsSeen): Promise<unknown[]> => {
    const copy = await shopsCopy();
    await copy.naming.change(
      { id: 'acmewebsite2', seen: 0, ...saverOf(rightsOn(projects)) },
      { name: 'Garden' },
      makeProjectChange(),
    );
    return [secondOf(copy), await paidFor(copy)];
  };
  const left = [[['Garden', [], ['Acme — Website']]], SHOPS];
  assert.deepEqual([await after('all'), await after(['acmewebsite2'])], [left, left]);
});

test('a project its tracker renames leaves a name another had to that one', async () => {
  const copy = await shopsCopy();
  copy.tracker.tasks = besideShop('Garden');
  await copy.plans.refresh();
  assert.deepEqual([secondOf(copy), await paidFor(copy)], [[['Garden', [], []]], SHOPS]);
});

test('a project put back before a line of its history leaves its name to the project that had it', async () => {
  const before = { name: 'Garden', code: null, formerNames: [] };
  const copy = await shopsCopy(makeSecond({ log: [makeProjectStep({ before })] }));
  const opened = { id: 'acmewebsite2', seen: 1, ...BY_ITSELF } as const;
  await copy.naming.change(opened, { step: 0 }, makeProjectChange('project.restore'));
  assert.deepEqual([secondOf(copy), await paidFor(copy)], [[['Garden', [], ['Garden', 'Acme — Website']]], SHOPS]);
});

test('the summary tells of a name left either that it joins the names the project had, or that it is not kept', () => {
  const summary = (others: readonly KnownProject[]): string =>
    changedProject([makeSecond(), others], { name: 'Garden', formerNames: ['Acme — Website'] }, makeChanging()).step
      .summary;
  const renamed = 'Project changed: name «Acme — Website» → «Garden»';
  const notKept = '«Acme — Website» not kept among the former names, as it leads to another project';
  assert.deepEqual(
    [summary([]), summary([makeShop()])],
    [`${renamed}; former names added: «Acme — Website»`, `${renamed}; ${notKept}`],
  );
});

test('a name only written otherwise leaves none, so the summary tells of none', () => {
  const { step } = changedProject([makeSecond(), []], { name: 'ACME WEBSITE' }, makeChanging());
  assert.equal(step.summary, 'Project changed: name «Acme — Website» → «ACME WEBSITE»');
});

test('a name left is not kept when another project is called so, by its name or its code, or was', () => {
  const [none, lumen] = [[[], []], [makeLumen()]];
  assert.deepEqual(
    ['LUMEN WORKS', 'lw', 'Lumen'].map((name) => left(makeCalled(name), lumen)),
    [none, none, none],
  );
});

test('nor when it reads as the id of another project, or as one a former name of another gives', () => {
  assert.deepEqual(
    ['Lumen Works \u00e9', LIKE_LUMEN].map((name) => left(makeCalled(name), [makeLumen()])),
    [
      [[], []],
      [[], []],
    ],
  );
});

test('a name left is kept beside others when it reads as an id the project already has, or as none', () => {
  const formerNames = [{ name: 'Lumen \u00f6', until: '2026-11-01' }];
  const held = [
    makeCalled(LIKE_LUMEN, { id: 'lumen' }),
    makeCalled(LIKE_LUMEN, { formerNames }),
    makeCalled('Κήπος'),
    makeCalled('Yard'),
  ];
  const others = [makeLumen(), makeKnown({ id: 'none', name: 'Αυλή', sources: [] })];
  assert.deepEqual(
    held.map((project) => left(project, others)),
    [
      [[LIKE_LUMEN], [LIKE_LUMEN]],
      [
        ['Lumen \u00f6', LIKE_LUMEN],
        ['Lumen \u00f6', LIKE_LUMEN],
      ],
      [['Κήπος'], ['Κήπος']],
      [['Yard'], ['Yard']],
    ],
  );
});

/** The names the project had once one who sees it alone calls it «Garden» beside these, records kept under these ids. */
function leftToOne(held: KnownProject, others: readonly KnownProject[], kept: readonly string[] = []): string[] {
  const changing = makeChanging({ rights: rightsOn([held.id]), keptUnder: new Set(kept) });
  return changedProject([held, others], { name: 'Garden' }, changing).project.formerNames.map(({ name }) => name);
}

test('one who sees only some projects leaves theirs only an old name they could give it by hand', () => {
  const [works, own] = [makeCalled('Works'), makeCalled('Works', { id: 'works' })];
  const alike = makeKnown({ id: 'yard', name: 'Works \u00e9', sources: [] });
  assert.deepEqual(
    [
      leftToOne(works, []),
      leftToOne(works, [], ['works']),
      leftToOne(works, [alike]),
      leftToOne(own, [alike], ['works']),
    ],
    [['Works'], [], [], ['Works']],
  );
});

test('one who sees every project leaves it an old name that reads as an id records are kept under', () => {
  const changing = makeChanging({ keptUnder: new Set(['works']) });
  const { project } = changedProject([makeCalled('Works'), []], { name: 'Garden' }, changing);
  assert.deepEqual(project.formerNames, [{ name: 'Works', until: TODAY }]);
});

test('a renamed project keeps the names it had before, though another is or was called so', () => {
  const formerNames = ['Lumen', 'Lumen Works'].map((name) => ({ name, until: null }));
  assert.deepEqual(left(makeCalled('Yard', { formerNames }), [makeLumen()]), [
    ['Lumen', 'Lumen Works', 'Yard'],
    ['Lumen', 'Lumen Works', 'Yard'],
  ]);
});

test('of two projects renamed in one read, neither keeps a name that both leave or that reads as one id', () => {
  const former = (names: readonly [string, string]): string[][] => {
    const known = names.map((name, at) =>
      makeKnown({ id: `site${String(at)}`, name, sources: [{ id: `t-${String(at)}`, name }] }),
    );
    const seen = known.map((_, at) => makeSeen({ id: `t-${String(at)}`, name: `Garden ${String(at)}` }));
    return recognized(known, seen, TODAY).map(({ formerNames }) => formerNames.map(({ name }) => name));
  };
  assert.deepEqual(
    [former(['Yard', 'YARD']), former(['Yard', 'Yard \u00e9']), former(['Yard', 'Orchard'])],
    [
      [[], []],
      [[], []],
      [['Yard'], ['Orchard']],
    ],
  );
});

test('a source met for the first time brings no name another project had, to a new project or to the one it joins', () => {
  const earlier = ['Acme — Website', 'Yard'];
  const second = makeSecond({ name: 'Garden', sources: [] });
  const seen = [makeSeen({ id: 't-9', name: 'Garden', earlier })];
  const names = (known: readonly KnownProject[]): unknown[] =>
    recognized(known, seen, TODAY).map(({ id, formerNames }) => [id, ...formerNames.map(({ name }) => name)]);
  assert.deepEqual(
    [names([makeShop()]), names([makeShop(), second])],
    [
      [
        ['acmeshop', 'Acme — Website'],
        ['garden', 'Yard'],
      ],
      [
        ['acmeshop', 'Acme — Website'],
        ['acmewebsite2', 'Yard'],
      ],
    ],
  );
});
