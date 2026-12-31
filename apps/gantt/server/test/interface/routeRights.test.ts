// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What each route takes of whoever asks, told by the rights guard itself with no work behind it: which acts of a role,
 * each alone, let a person through, and what everybody else is told.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { askedByNobody, letThroughBy, openGuard } from '../routeRights.ts';

/** Each route that takes a right: the acts of which one is enough, and what one who has none may not do. */
const TAKES = [
  ['POST /api/people/pm-1/card', ['contracts.change', 'people.change'], 'edit the people'],
  ['PUT /api/notes', ['people.see'], 'view the people'],
  ['PUT /api/settings', ['settings.change'], 'edit the settings'],
  ['GET /api/workspace', ['settings.see'], 'view the settings'],
  ['PUT /api/workspace', ['settings.change'], 'edit the settings'],
  ['POST /api/workspace/tracker', ['settings.change'], 'edit the settings'],
  ['POST /api/workspace/work', ['settings.change'], 'edit the settings'],
  ['GET /api/workspace/calendar', ['settings.change'], 'edit the settings'],
  ['DELETE /api/workspace/calendar', ['settings.change'], 'edit the settings'],
  ['GET /api/rates', ['payments.see', 'costs.see', 'contracts.see'], 'view the money'],
  ['POST /api/payments', ['payments.create'], 'edit the money'],
  ['POST /api/payments/ACME-1', ['payments.create', 'payments.change', 'payments.delete'], 'edit the money'],
  ['POST /api/costs', ['costs.create', 'costs.change', 'costs.delete'], 'edit the money'],
  ['POST /api/updates', ['settings.change'], 'edit the settings'],
  ['POST /api/updates/check', ['settings.change'], 'edit the settings'],
  ['PUT /api/updates/channel', ['settings.change'], 'edit the settings'],
  ['PUT /api/updates/night', ['settings.change'], 'edit the settings'],
  ['GET /api/members', ['people.see', 'settings.see', 'roles.see'], 'view the people'],
  ['PUT /api/members', ['roles.change'], 'edit the people'],
  ['POST /api/invitations', ['people.create'], 'edit the people'],
  ['POST /api/workspace/roles', ['roles.create', 'roles.change', 'roles.delete'], 'edit the roles'],
] as const;

/** The routes of tasks: everybody on the team has tasks of their own, so whose the task is, is judged by the work. */
const OF_TASKS = ['POST /api/problems/marks', 'POST /api/tasks', 'POST /api/tasks/HARB-2'];

test.each(TAKES)('%s is let through by any of %j alone, and nobody else may %s', async (request, acts, does) => {
  const guard = await openGuard();
  assert.deepEqual(
    [await letThroughBy(guard, request, 'all'), await guard(request, {})],
    [acts, `You may not ${does} of this workspace`],
  );
});

test('a right over one’s own record alone opens a card, whose it is judged by the work, and nothing of everybody’s', async () => {
  const guard = await openGuard();
  const opened = await Promise.all(
    TAKES.map(async ([request]) => [request, await letThroughBy(guard, request, 'own')]),
  );
  assert.deepEqual(
    opened.filter(([, acts]) => acts?.length !== 0),
    [['POST /api/people/pm-1/card', ['contracts.change', 'people.change']]],
  );
});

test('a task is reached by everybody on the team and by no client', async () => {
  const [member, client] = [await openGuard(), await openGuard('client')];
  const answers = OF_TASKS.map(async (request) => [await member(request, {}), await client(request, {})]);
  const each = ['through', 'You may not edit the tasks of this workspace'];
  assert.deepEqual(await Promise.all(answers), [each, each, each]);
});

test('on a server what the whole copy shares is the copy’s owner’s, whatever a role has', async () => {
  const guard = await openGuard();
  const can = { settings: { do: ['see', 'change'], whose: 'all' } } as const;
  const routes = ['POST /api/updates', 'POST /api/updates/check', 'PUT /api/updates/channel', 'PUT /api/updates/night'];
  assert.deepEqual(await Promise.all(routes.map((request) => guard(request, can, 'a server'))), [
    'Only the owner of this copy starts an update',
    'Only the owner of this copy asks for new releases',
    'Only the owner of this copy changes the update channel',
    'Only the owner of this copy turns the night updates on or off',
  ]);
});

/** What takes all of the copy's data: the file, and that whoever asked for it has it. */
const OF_ALL_DATA = ['POST /api/backup', 'PUT /api/backup'];

test.each(OF_ALL_DATA)('%s is the copy’s owner’s alone, whatever a role has and wherever it lives', async (save) => {
  const guard = await openGuard();
  const can = { settings: { do: ['see', 'change'], whose: 'all' } } as const;
  assert.deepEqual(
    [
      await letThroughBy(guard, save, 'all'),
      await guard(save, {}),
      await guard(save, can),
      await guard(save, can, 'a server'),
    ],
    [
      [],
      'You may not edit the settings of this workspace',
      'Only the owner of this copy saves all of its data',
      'Only the owner of this copy saves all of its data',
    ],
  );
});

test.each(OF_ALL_DATA)(
  '%s that names nobody goes through on the copy’s own machine, never on a server',
  async (save) => {
    assert.deepEqual(
      [await askedByNobody(save, 'its own machine'), await askedByNobody(save, 'a server')],
      ['through', 'Only the owner of this copy saves all of its data'],
    );
  },
);

test('a route whose path only holds another’s, or goes on after it, takes nothing even of a client', async () => {
  const guard = await openGuard('client');
  const longer = [...OF_ALL_DATA, ...TAKES.map(([request]) => request), ...OF_TASKS].flatMap((request) => {
    const hasMore = /\/api\/(payments|tasks)/u.test(request);
    return [request.replace(' ', ' /own'), ...(hasMore ? [] : [`${request}/more`])];
  });
  const answers = await Promise.all(
    [...longer, 'POST /api/tasksheet'].map(async (request) => [request, await guard(request, {})]),
  );
  assert.deepEqual(
    answers.filter(([, answer]) => answer !== 'through'),
    [],
  );
});
