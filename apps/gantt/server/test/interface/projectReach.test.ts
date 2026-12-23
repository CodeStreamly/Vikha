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
import type { AccessRole, GanttProject, MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { ProjectsService } from '../../src/application/projectChanges.ts';
import { makeProjectChange, renamingCopy } from '../projects.ts';
import { CLOCK } from '../support.ts';

/** Dana's client, Dana given this access over her role's: a member's unless given. */
async function client(access: MemberAccess, role: AccessRole = 'member'): Promise<DanasClient> {
  const { plans, projects: store } = await renamingCopy();
  const projects = new ProjectsService({ store, plans, clock: CLOCK });
  return danasClient('read', { dana: { access, role }, swapped: { plan: plans, projects } });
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
