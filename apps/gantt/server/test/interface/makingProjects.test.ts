// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made in Vikha itself over HTTP: by the owner and a manager of the workspace alone, whatever else a person
 * may edit, and the page is told who they are.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`), Nadia owning the copy unless Dana is said to.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { without } from '../../src/domain/recording.ts';
import { posted, read, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { renamingCopy, type Renaming } from '../projects.ts';
import { ERROR } from '../serving.ts';

/** Dana's client over this copy, Dana kept so: a manager unless given. */
function clientOf(copy: Renaming, dana: Partial<WorkspaceMember> = { role: 'manager' }): Promise<DanasClient> {
  return danasClient('read', { dana, swapped: { plan: copy.plans, projects: copy.naming } });
}

/** The project the page sends, any of the body given otherwise. */
function makeBody(over: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return { project: makeAsked(), change: makeAdding(), ...over };
}

/** The answer to Dana making a project with this body. */
async function made(dana: DanasClient, body = makeBody()): Promise<[number, unknown]> {
  return read(await dana.fetch(fromDana(posted('/api/projects', body))));
}

/** Whether the page is told that Dana makes projects. */
async function offered(dana: DanasClient): Promise<unknown> {
  const [, answer] = await read(await dana.fetch(fromDana(toCopy('/api/session'))));
  return z.object({ person: z.object({ newProjects: z.unknown().optional() }) }).parse(answer).person.newProjects;
}

/** The refusal of one who makes no projects. */
const REFUSED = [403, { error: 'Only the owner and the managers of this workspace make projects' }];

test('AC1: a manager makes a project, recorded by them, and it is on the plan at once', async () => {
  const copy = await renamingCopy();
  const dana = await clientOf(copy);
  const summary = 'New project «Harbor»: code «HARB»; start 2026-12-07; deadline 2027-02-26';
  const log = [{ ...makeAdding({ by: 'dev-1', summary }), at: '2026-12-03T14:05' }];
  const project = {
    ...{ id: 'harbor', name: 'Harbor', code: 'HARB', own: true },
    start: '2026-12-07',
    deadline: '2027-02-26',
    log,
  };
  assert.deepEqual(await made(dana), [200, { project }]);
  const { plan } = await copy.plans.last();
  assert.deepEqual(plan.projects.at(-1), { ...project, priority: 0, team: [] });
});

test('AC1: a manager limited to some projects has the new one opened to them, by their own email', async () => {
  const copy = await renamingCopy();
  const dana = await clientOf(copy, { role: 'manager', access: { projects: ['acmewebsite'] } });
  assert.equal((await made(dana))[0], 200);
  assert.deepEqual(copy.projects.openedTo, [makeEmail()]);
});

test('AC6: only the owner and a manager are offered a new project, and anybody else is refused it, nothing made', async () => {
  const copy = await renamingCopy();
  const areas = { chart: 'edit', settings: 'edit' } as const;
  const others = await Promise.all(
    (['member', 'finance', 'client'] as const).map((role) => clientOf(copy, { role, access: { areas } })),
  );
  assert.deepEqual(await Promise.all(others.map((dana) => made(dana))), [REFUSED, REFUSED, REFUSED]);
  assert.deepEqual(await Promise.all(others.map(offered)), [undefined, undefined, undefined]);
  assert.deepEqual(copy.projects.openedTo, []);
  const swapped = { plan: copy.plans, projects: copy.naming };
  const owner = await danasClient('read', { owner: makeEmail(), swapped });
  assert.deepEqual([await offered(owner), await offered(await clientOf(copy))], [true, true]);
  assert.equal((await made(owner))[0], 200);
});

test('AC5: a name another project has is refused with its kind, the name and the project that has it, nothing made', async () => {
  const copy = await renamingCopy();
  const dana = await clientOf(copy);
  assert.deepEqual(await made(dana, makeBody({ project: makeAsked({ name: 'Acme \u2014 Website' }) })), [
    422,
    {
      error: '«Acme \u2014 Website» is taken by «Acme \u2014 Website»',
      ...{ field: 'name', kind: 'name-taken', name: 'Acme \u2014 Website' },
      holder: { name: 'Acme \u2014 Website', former: false },
    },
  ]);
  assert.deepEqual(copy.projects.openedTo, []);
});

test.each([
  ['a start that is no day', { project: { ...makeAsked(), start: '2026-02-30' } }],
  ['a deadline that is no day', { project: { ...makeAsked(), deadline: 'soon' } }],
  ['no deadline said', { project: { name: 'Harbor', code: null, start: '2026-12-07' } }],
  ['an id of its own', { project: { ...makeAsked(), id: 'acmewebsite' } }],
  ['another action', { change: { ...makeAdding(), action: 'project.edit' } }],
])('a new project with %s is malformed', async (_what, over) => {
  const [status, answer] = await made(await clientOf(await renamingCopy()), makeBody(over));
  assert.equal(status, 400);
  assert.match(ERROR.parse(answer).error, /^not a new project the chart sends: /u);
});

test('AC1: former names need not be said', async () => {
  const project = without(makeAsked(), ['formerNames']);
  const [status] = await made(await clientOf(await renamingCopy()), makeBody({ project }));
  assert.equal(status, 200);
});

test('on a copy without sign-in one who entered by no name makes a project as its owner', async () => {
  const copy = await renamingCopy();
  const swapped = { plan: copy.plans, projects: copy.naming, signIn: null };
  const nobody = await danasClient('read', { swapped });
  const [status] = await read(await nobody.fetch(posted('/api/projects', makeBody())));
  assert.equal(status, 200);
});

test('AC4: the days of a project made here are changed over HTTP, with a reason', async () => {
  const copy = await renamingCopy();
  const dana = await clientOf(copy);
  await made(dana);
  const change = { ...makeAdding({ comment: 'the client asked' }), action: 'project.edit' };
  const body = { project: { start: '2026-12-14', deadline: null }, seen: 1, change };
  const [status, answer] = await read(await dana.fetch(fromDana(posted('/api/projects/harbor', body))));
  const { project } = z.object({ project: z.object({ start: z.string(), deadline: z.null() }) }).parse(answer);
  assert.deepEqual([status, project], [200, { start: '2026-12-14', deadline: null }]);
});
