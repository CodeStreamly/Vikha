// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a project is called is changed from the page only by one who may edit the chart or the workspace's settings and
 * sees the project; who changed it and why is read only by them and by one who may see the settings.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), Nadia owning the copy.
 */
import assert from 'node:assert/strict';
import type { CostAction, GanttProject, MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read, toCopy } from '../authorizing.ts';
import { termsOf } from '../../src/domain/stored.ts';
import { makeLogEntry, makeStoredTool } from '../factories.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import {
  keptUnderId,
  makeKnown,
  makeLumen,
  makeProjectChange,
  renamingCopy,
  tasksBesideLumen,
  type Renaming,
} from '../projects.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import type { AccessRole } from '../setAreas.ts';

/** Dana's client over this copy, Dana given this access over her role's: a manager's unless given. */
function clientOf(copy: Renaming, access: MemberAccess, role: AccessRole = 'manager'): Promise<DanasClient> {
  return danasClient('read', { dana: { access, role }, swapped: { plan: copy.plans, projects: copy.naming } });
}

/** Dana's client, Dana given this access over her role's: a member's unless given. */
async function client(access: MemberAccess, role: AccessRole = 'member'): Promise<DanasClient> {
  return clientOf(await renamingCopy(), access, role);
}

/** The rename a page sends, any of it given otherwise. */
function makeRename(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return { project: { name: 'Acme Shop', code: 'shop' }, seen: 0, change: makeProjectChange(), ...over };
}

/** The website changed by Dana with this body. */
async function saved(dana: DanasClient, body = makeRename(), id = 'acmewebsite'): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(posted(`/api/projects/${id}`, body))));
}

/** The names, and the histories, of the projects of the plan Dana opens. */
async function opened(dana: DanasClient): Promise<(readonly [string, number])[]> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/plan'))));
  const log = z.array(z.unknown()).default([]);
  const { plan } = z
    .object({ plan: z.object({ projects: z.array(z.object({ name: z.string(), log })) }) })
    .parse(answer);
  return plan.projects.map((project) => [project.name, project.log.length]);
}

/** The right to edit the settings. */
const SETTINGS: MemberAccess = { areas: { settings: 'edit' } };

/** The website as answered once Dana renamed it. */
function makeAnswer(): Omit<GanttProject, 'priority' | 'team'> {
  const summary =
    'Project changed: name «Acme — Website» → «Acme Shop»; code none → «SHOP»; former names added: «Acme — Website»';
  const before = { name: 'Acme — Website', code: null, formerNames: [], step: 0 };
  return {
    ...{ id: 'acmewebsite', name: 'Acme Shop', code: 'SHOP' },
    formerNames: [{ name: 'Acme — Website', until: '2026-12-03' }],
    log: [{ ...makeProjectChange('project.edit', { by: 'dev-1', summary }), at: '2026-12-03T14:05', before }],
  };
}

test('AC2: a rename is recorded by the person it comes from, not the one the page names, and shown on the plan', async () => {
  const dana = await client(SETTINGS);
  assert.deepEqual(await saved(dana), [200, { project: makeAnswer() }]);
  assert.deepEqual(await opened(dana), [['Acme Shop', 1]]);
  const restore = { step: 0, seen: 1, change: makeProjectChange('project.restore') };
  assert.equal((await saved(dana, restore))[0], 200);
  assert.deepEqual(await opened(dana), [['Acme — Website', 2]]);
});

test('AC2: a manager, who may only see the settings, renames a project opened to them, and reads its history', async () => {
  const dana = await client({ projects: ['acmewebsite'] }, 'manager');
  assert.deepEqual(await saved(dana), [200, { project: makeAnswer() }]);
  assert.deepEqual(await opened(dana), [['Acme Shop', 1]]);
});

test('AC7: a member, who may only see the chart, changes nothing', async () => {
  const dana = await client({});
  assert.deepEqual(await saved(dana), [403, { error: 'You may not change what the projects are called' }]);
  assert.deepEqual(await opened(dana), [['Acme — Website', 0]]);
});

test('AC7: a manager gets on a project of another manager the answer of one that does not exist', async () => {
  const dana = await client({ projects: ['elsewhere'] }, 'manager');
  assert.deepEqual(
    [await saved(dana), await saved(dana, makeRename(), 'nowhere')],
    [
      [404, { error: 'no project acmewebsite on the chart' }],
      [404, { error: 'no project nowhere on the chart' }],
    ],
  );
});

test('AC3: a refusal of one field names it; one of the whole change, and a stale one, only say why', async () => {
  const dana = await client(SETTINGS);
  const [taken, empty] = [makeRename({ project: { code: 'A B' } }), makeRename({ project: {} })];
  assert.deepEqual(
    [await saved(dana, taken), await saved(dana, empty), (await saved(dana, makeRename({ seen: 1 })))[0]],
    [
      [422, { error: 'the code takes 1 to 10 letters and digits, with no spaces', field: 'code' }],
      [422, { error: 'Nothing to change: the project is already called so.' }],
      409,
    ],
  );
});

/** The body of a refusal of this name as the website's: by the project that holds it, when that one is told. */
function makeTaken(name: string, holder?: { name: string; former: boolean }): unknown {
  const whose = holder === undefined ? 'another project' : `«${holder.name}»`;
  const error = `«${name}» is taken by ${whose}`;
  return { error, field: 'name', kind: 'name-taken', name, ...(holder === undefined ? {} : { holder }) };
}

test('AC3: a name taken is refused with its kind, and the project that has it or had it to one who sees it', async () => {
  const named = { name: 'Lumen Works', former: false };
  const answers = async (projects: MemberAccess['projects'], names: readonly string[]): Promise<unknown[]> => {
    const dana = await clientOf(await renamingCopy([makeKnown(), makeLumen()]), projects ? { projects } : {});
    return Promise.all(names.map((name) => saved(dana, makeRename({ project: { name } }))));
  };
  assert.deepEqual(await answers(undefined, ['Lumen Works', 'lw', 'Lumen']), [
    [422, makeTaken('Lumen Works', named)],
    [422, makeTaken('lw', named)],
    [422, makeTaken('Lumen', { ...named, former: true })],
  ]);
  assert.deepEqual(await answers(['acmewebsite'], ['Lumen']), [[422, makeTaken('Lumen')]]);
});

test('AC2: a line the history does not have is refused with its kind', async () => {
  const dana = await client(SETTINGS);
  const restore = { step: 3, seen: 0, change: makeProjectChange('project.restore') };
  const error = 'The history has no such line: there is nothing to restore.';
  assert.deepEqual(await saved(dana, restore), [422, { error, kind: 'step-gone' }]);
});

test('who renamed a project and why goes to one who may see the settings or change the name, and to nobody else', async () => {
  const dana = await client(SETTINGS);
  await saved(dana);
  await dana.setDana({ access: {} });
  const hidden = await opened(dana);
  await dana.setDana({ access: { areas: { settings: 'view' } } });
  const seen = await opened(dana);
  await dana.setDana({ access: { areas: { chart: 'edit' } } });
  assert.deepEqual([hidden, seen, await opened(dana)], [[['Acme Shop', 0]], [['Acme Shop', 1]], [['Acme Shop', 1]]]);
});

test('a body that is no change of a project is refused as malformed', async () => {
  const dana = await client(SETTINGS);
  const bodies = [
    makeRename({ project: { name: 'Acme Shop', own: true } }),
    makeRename({ seen: -1 }),
    makeRename({ change: makeProjectChange('project.restore') }),
    { ...makeRename({ change: makeProjectChange('project.restore') }), step: 0.5 },
  ];
  const answers = await Promise.all(bodies.map((body) => saved(dana, body)));
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 400, 400, 400],
  );
});

test('the former names come with or without their days', async () => {
  const dana = await client(SETTINGS);
  const formerNames = [{ name: 'Storefront', until: '2026-01-01' }, { name: 'The site' }];
  const [status, answer] = await saved(dana, makeRename({ project: { formerNames } }));
  const { project } = z.object({ project: z.object({ formerNames: z.unknown() }) }).parse(answer);
  assert.deepEqual(
    [status, project.formerNames],
    [
      200,
      [
        { name: 'Storefront', until: null },
        { name: 'The site', until: null },
      ],
    ],
  );
});

/** What a manager of these projects is answered on this change of the website's names, and what is kept after it. */
async function named(copy: Renaming, projects: MemberAccess['projects'], project: unknown): Promise<unknown[]> {
  const dana = await clientOf(copy, projects === undefined ? {} : { projects });
  const [status, answer] = await saved(dana, makeRename({ project }));
  const names = copy.projects.known.map(({ name, formerNames }) => [name, ...formerNames.map((one) => one.name)]);
  return status === 200 ? [status, names] : [status, answer, names];
}

test('a manager of some projects gives theirs no name that reads as the id of another, and nothing is kept', async () => {
  const beside = async (): Promise<Renaming> => {
    const copy = await renamingCopy();
    copy.tracker.tasks = tasksBesideLumen();
    return copy;
  };
  const [name, formerNames] = ['Lumen Works \u00e9', [{ name: 'Lumen Works \u00e9' }]];
  const refused = (field: string, whose: string): unknown[] => [
    422,
    { error: `«${name}» would share its address with ${whose}`, field },
    [['Acme — Website']],
  ];
  assert.deepEqual(
    [
      await named(await beside(), ['acmewebsite'], { name }),
      await named(await beside(), ['acmewebsite', 'lumenworks'], { formerNames }),
      await named(await beside(), undefined, { formerNames }),
    ],
    [
      refused('name', 'another project'),
      refused('formerNames', '«Lumen Works»'),
      [200, [['Acme — Website', name], ['Lumen Works']]],
    ],
  );
});

test('a manager of some projects gives theirs no name read as another’s, which keeps its own once renamed', async () => {
  const garden = { id: 't-2', name: 'Garden' };
  const copy = await renamingCopy([makeKnown(), makeKnown({ id: 'acmewebsite2', name: 'Garden', sources: [garden] })]);
  copy.tracker.tasks = tasksBesideLumen().map((task) =>
    task.item.key === 'AC-6' ? { ...task, project: 'Garden', origin: { id: 't-2', readAs: 'Garden' } } : task,
  );
  const error = '«Garden \u00e9» would share its address with another project';
  assert.deepEqual(await named(copy, ['acmewebsite'], { formerNames: [{ name: 'Garden \u00e9' }] }), [
    422,
    { error, field: 'formerNames' },
    [['Acme — Website'], ['Garden']],
  ]);
  const opened = { id: 'acmewebsite2', seen: 0, rights: OWNERS_RIGHTS } as const;
  const renamed = await copy.naming.change(opened, { name: 'Yard' }, makeProjectChange());
  assert.deepEqual([renamed.name, renamed.formerNames], ['Yard', [{ name: 'Garden', until: '2026-12-03' }]]);
});

test('a manager of some projects gives theirs no name that payments or procurements are kept under', async () => {
  const [paid, bought, moved] = [await renamingCopy(), await renamingCopy(), await renamingCopy()];
  await keptUnderId(paid, 'PL-5', 'oldgarden');
  await bought.procurements.keep(makeStoredTool({ project: 'oldgarden' }), makeLogEntry('cost.add'), 0);
  const held = await moved.payments.get('PL-5');
  assert.ok(held !== null);
  const before = { ...termsOf(held), project: 'oldgarden' };
  await keptUnderId(moved, 'PL-5', 'acmewebsite', { log: [{ ...makeLogEntry('payment.edit'), before }] });
  const asked = { formerNames: [{ name: 'Old Garden' }] };
  const error = '«Old Garden» would share its address with another project';
  const refused = [422, { error, field: 'formerNames' }, [['Acme — Website']]];
  const answers = await Promise.all([paid, bought, moved].map((copy) => named(copy, ['acmewebsite'], asked)));
  assert.deepEqual(answers, [refused, refused, refused]);
  assert.deepEqual(await named(paid, undefined, asked), [200, [['Acme — Website', 'Old Garden']]]);
  const { plan } = await paid.plans.last();
  assert.equal(plan.payments?.find(({ id }) => id === 'PL-5')?.project, 'acmewebsite');
});

test('nor one a deleted procurement is kept under, which is restored to the project it was of', async () => {
  const copy = await renamingCopy();
  const added = makeLogEntry<CostAction>('cost.add');
  await copy.procurements.keep(makeStoredTool({ project: 'oldgarden' }), added, 0);
  await copy.procurements.remove({ id: 'CO-002', seen: 1 }, makeLogEntry('cost.delete'));
  const error = '«Old Garden» would share its address with another project';
  assert.deepEqual(await named(copy, ['acmewebsite'], { formerNames: [{ name: 'Old Garden' }] }), [
    422,
    { error, field: 'formerNames' },
    [['Acme — Website']],
  ]);
  const tool = { ...makeStoredTool({ project: 'oldgarden' }), amount: 30, currency: 'USD', log: [added] };
  const restore = { action: 'cost.restore', by: 'dev-1', comment: '', summary: 'cost.restore' } as const;
  assert.equal((await copy.costs.save(tool, restore, OWNERS_RIGHTS)).project, 'oldgarden');
});
