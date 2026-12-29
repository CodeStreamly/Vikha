// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project made of the tracker's one over HTTP (#729): the list to pick from, the making, and what each person is told.
 *
 * @remarks
 * Dana signs in, Nadia owning the copy; the workspace reads Acme's website, and Lumen Works's app is still to pick.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeSeedTeam } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeKnown } from '../projects.ts';
import { listedTo, makePickBody, makePicking, pickedBy, pickerOf } from '../picking.ts';
import { ERROR } from '../serving.ts';
import { makeHarbor } from '../ownProjects.ts';
import { makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** The refusal of one who makes no projects. */
const REFUSED = [403, { error: 'Only someone who may make projects in this workspace makes one' }];

/** The refusal where no tracker is connected. */
const NOT_CONNECTED = {
  error: 'No tracker is connected to this workspace: its address, account and token are set in the settings',
  reason: 'not-connected',
};

/** «Pier», made of Lumen Works's app in the tracker. */
const PIER = makeKnown({
  id: 'pier',
  name: 'Pier',
  sources: [{ id: 'https://acme.example project 10002', name: 'Lumen App' }],
});

/** Dana, a manager on «Harbor» alone, a project kept in Vikha. */
const LIMITED = { role: 'manager', access: { projects: ['harbor'] } } as const;

test('AC3: every project of the tracker is offered, one the workspace reads as taken', async () => {
  assert.deepEqual(await listedTo(await pickerOf(await makePicking())), [
    200,
    {
      account: 'Pat Lee',
      projects: [
        { key: 'ACME', name: 'Acme Website', taken: true },
        { key: 'LUM', name: 'Lumen App', taken: false },
      ],
    },
  ]);
});

test('AC3: a project picked is made by the name and key of the tracker, with no dates, on the plan at once', async () => {
  const picking = await makePicking();
  const [status, answer] = await pickedBy(await pickerOf(picking));
  const { project } = z.object({ project: z.record(z.string(), z.unknown()) }).parse(answer);
  const { log, ...made } = project;
  const tracker = { key: 'LUM', name: 'Lumen App' };
  assert.deepEqual([status, made], [200, { id: 'lumenapp', name: 'Lumen App', code: 'LUM', trackerProject: tracker }]);
  assert.equal(z.array(z.unknown()).parse(log).length, 1);
  const { plan } = await picking.memory.copy.parts().plans.last();
  assert.deepEqual(
    plan.projects.map(({ id }) => id),
    ['lumenapp'],
  );
});

test('AC3: the workspace reads the project picked from now on, its settings’ history saying who added it', async () => {
  const picking = await makePicking();
  const before = picking.memory.copy.held()?.settings;
  await pickedBy(await pickerOf(picking));
  const { copy, store } = picking.memory;
  const tracker = { ...makeWorkspaceSettings().tracker, projects: ['ACME', 'LUM'] };
  assert.deepEqual(copy.held()?.settings, { ...before, tracker });
  const summary = 'The tracker’s project LUM is read too: a project was made together with it';
  assert.deepEqual(store.log.at(-1), { by: makeEmail(), comment: '', summary });
});

test('AC3: the pull of its tasks starts by itself, and one that fails is told to whoever keeps the server', async () => {
  const picking = await makePicking();
  assert.equal((await pickedBy(await pickerOf(picking)))[0], 200);
  assert.deepEqual(
    picking.reports.reports.map(([error, context]) => [error instanceof Error && error.message, context]),
    [['No tracker account', { source: 'project picked' }]],
  );
});

test('AC3: an address kept with slashes at its end makes the project of the same source as its tasks name', async () => {
  const tracker = { ...makeWorkspaceSettings().tracker, site: 'https://acme.example//' };
  const settings = makeWorkspaceSettings({ tracker, team: makeSeedTeam() });
  const picking = await makePicking({ draft: { settings } });
  assert.equal((await pickedBy(await pickerOf(picking)))[0], 200);
  assert.deepEqual(picking.memory.projects.known[0]?.sources, [
    { id: 'https://acme.example project 10002', name: 'Lumen App', key: 'LUM' },
  ]);
});

test('AC3: a name and a code typed stay, whatever the tracker calls it', async () => {
  const body = makePickBody('lum', { name: 'Harbor', code: 'HRB' });
  const [, answer] = await pickedBy(await pickerOf(await makePicking()), body);
  const shown = z.object({ project: z.object({ name: z.string(), code: z.string() }) }).parse(answer).project;
  assert.deepEqual(shown, { name: 'Harbor', code: 'HRB' });
});

test('AC3: a manager limited to some projects has the one picked opened to them', async () => {
  const picking = await makePicking({ known: [makeHarbor()] });
  assert.equal((await pickedBy(await pickerOf(picking, LIMITED)))[0], 200);
  assert.deepEqual(picking.memory.projects.openedTo, [makeEmail()]);
});

test('AC5: a taken project names the one that has it only to who sees that one', async () => {
  const picking = await makePicking({ known: [PIER, makeHarbor()] });
  const told = await Promise.all(
    [{ role: 'manager' } as const, LIMITED].map(async (dana) => {
      const [, answer] = await listedTo(await pickerOf(picking, dana));
      return z.object({ projects: z.array(z.unknown()) }).parse(answer).projects[1];
    }),
  );
  const taken = { key: 'LUM', name: 'Lumen App', taken: true };
  assert.deepEqual(told, [{ ...taken, project: 'Pier' }, taken]);
});

test('AC5: one taken since the list was read is refused, by whom only to who sees that project, nothing made', async () => {
  const picking = await makePicking({ known: [PIER, makeHarbor()] });
  const seeing = await pickedBy(await pickerOf(picking));
  const limited = await pickedBy(await pickerOf(picking, LIMITED));
  const [error, kind] = ['The tracker’s project LUM is taken already', 'jira-taken'];
  assert.deepEqual(seeing, [409, { error: `${error}: by «Pier»`, kind, holder: 'Pier' }]);
  assert.deepEqual(limited, [409, { error, kind }]);
  assert.deepEqual([picking.memory.projects.openedTo, picking.memory.store.log.length], [[], 0]);
});

test.each(['member', 'finance', 'client'] as const)(
  'AC6: a %s who may edit all else gets neither the list nor a project, the tracker not asked',
  async (role) => {
    const picking = await makePicking();
    const dana = await pickerOf(picking, { role, access: { areas: { chart: 'edit', settings: 'edit' } } });
    assert.deepEqual([await listedTo(dana), await pickedBy(dana)], [REFUSED, REFUSED]);
    assert.deepEqual([picking.jira.asked, picking.memory.projects.known], [[], []]);
  },
);

test.each([
  ['no token', { secrets: makeWorkspaceSecrets({ trackerToken: '' }) }],
  ['no address', { settings: makeWorkspaceSettings({ tracker: { ...makeWorkspaceSettings().tracker, site: '' } }) }],
  ['no account', { settings: makeWorkspaceSettings({ tracker: { ...makeWorkspaceSettings().tracker, email: '' } }) }],
  ['invented data alone', { settings: makeWorkspaceSettings({ origin: 'demo' }) }],
])('AC4: a workspace with %s has no tracker connected, for the list and for a pick', async (_what, draft) => {
  const dana = await pickerOf(await makePicking({ draft }));
  assert.deepEqual(
    [await listedTo(dana), await pickedBy(dana)],
    [
      [409, NOT_CONNECTED],
      [409, NOT_CONNECTED],
    ],
  );
});

test('AC4: a tracker connected with no project chosen yet offers its projects', async () => {
  const tracker = { ...makeWorkspaceSettings().tracker, projects: [] };
  const dana = await pickerOf(await makePicking({ draft: { settings: makeWorkspaceSettings({ tracker }) } }));
  const [status, answer] = await listedTo(dana);
  const { projects } = z.object({ projects: z.array(z.object({ taken: z.boolean() })) }).parse(answer);
  assert.deepEqual([status, projects], [200, [{ taken: false }, { taken: false }]]);
});

test('AC3: where the environment sets the tracker’s token, the projects are read with that one', async () => {
  const picking = await makePicking({ fixed: { token: 'token-2' } });
  await listedTo(await pickerOf(picking));
  const [basic] = picking.jira.asked.map(({ headers }) => headers?.['Authorization'] ?? '');
  const signedIn = Buffer.from((basic ?? '').replace('Basic ', ''), 'base64').toString();
  assert.equal(signedIn, `${makeEmail('pm')}:token-2`);
});

test('AC3: a tracker that does not let the account in says so in words, with no kind of refusal guessed', async () => {
  const picking = await makePicking();
  picking.jira.refusing = 401;
  const dana = await pickerOf(picking);
  const [status, answer] = await listedTo(dana);
  assert.deepEqual([status, Object.keys(z.record(z.string(), z.string()).parse(answer))], [422, ['error']]);
  assert.doesNotMatch(JSON.stringify(answer), /token-1/u);
  assert.equal((await pickedBy(dana))[0], 422);
});

test('AC3: a project the tracker shows no more is refused at the pick, nothing kept', async () => {
  const picking = await makePicking();
  const error = 'The tracker shows no project GONE to this account: it is gone, or closed to it';
  assert.deepEqual(await pickedBy(await pickerOf(picking), makePickBody('GONE')), [422, { error }]);
  assert.deepEqual(picking.memory.projects.known, []);
});

test('AC3: where the environment sets what is read, a pick is refused and nothing is made', async () => {
  const picking = await makePicking({ fixed: { project: 'ACME' } });
  const error = "The copy's environment sets which projects of the tracker are read: add this one there";
  assert.deepEqual(await pickedBy(await pickerOf(picking)), [422, { error }]);
  assert.deepEqual(picking.memory.projects.known, []);
});

test('AC7: a project whose key starts as the tasks of one kept in Vikha do is refused, with the reason', async () => {
  const picking = await makePicking({ known: [makeHarbor({ code: 'LUM' })] });
  const [status, answer] = await pickedBy(await pickerOf(picking));
  assert.equal(status, 422);
  assert.match(ERROR.parse(answer).error, /LUM/u);
  assert.deepEqual(picking.memory.projects.openedTo, []);
});

test.each([
  ['dates of its own', { start: '2026-12-07', deadline: null }],
  ['no key', { tracker: {} }],
  ['a key no tracker has', { tracker: { key: 'LUM" OR 1' } }],
  ['more said of the tracker', { tracker: { key: 'LUM', source: 'x' } }],
])('AC3: a project of the tracker sent with %s is malformed', async (_what, over) => {
  const [status] = await pickedBy(await pickerOf(await makePicking()), makePickBody('LUM', over));
  assert.equal(status, 400);
});
