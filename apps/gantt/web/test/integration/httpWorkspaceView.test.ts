// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings over HTTP: the request that reads them, and how each answer comes back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpWorkspaceView } from '../../src/infrastructure/httpWorkspaceView.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeWorkspaceView } from '../settingUp.ts';

void test('read is GET /api/workspace and answers the workspace as the server sends it', async () => {
  const fields = { project: 'customfield_1', start: 'customfield_2' };
  const tracker = { ...makeWorkspaceView().tracker, fields, statuses: { Doing: 'In Progress' as const } };
  const s = fakeServer(200, { workspace: makeWorkspaceView({ tracker }) });
  assert.deepEqual(await httpWorkspaceView(s.fetchFn).read(), makeWorkspaceView({ tracker }));
  assert.deepEqual(s.calls, ['GET /api/workspace']);
});

void test('an empty copy, and a person who may not see the settings, read none', async () => {
  const answers = [
    await httpWorkspaceView(fakeServer(200, { workspace: null }).fetchFn).read(),
    await httpWorkspaceView(
      fakeServer(403, { error: 'You may not view the settings of this workspace' }).fetchFn,
    ).read(),
  ];
  assert.deepEqual(answers, [null, null]);
});

void test('a field the page does not read is left out; a workspace it cannot read refuses the answer', async () => {
  const extra = { ...makeWorkspaceView(), secret: 'x', tracker: { ...makeWorkspaceView().tracker, token: 'y' } };
  assert.deepEqual(await httpWorkspaceView(fakeServer(200, { workspace: extra }).fetchFn).read(), makeWorkspaceView());
  const tracker = makeWorkspaceView().tracker;
  const broken: readonly (readonly [string, unknown])[] = [
    ['name', 7],
    ['timezone', null],
    ['team', [{ id: 'dev-1', name: 'Dana' }]],
    ['team', 'everyone'],
    ['tracker', { ...tracker, tokenSet: 'yes' }],
    ['tracker', { ...tracker, fields: { project: 'customfield_1' } }],
    ['tracker', { ...tracker, statuses: { Doing: 'Somewhere' } }],
    ['tracker', null],
  ];
  const answers = [...broken.map(([part, value]) => ({ ...makeWorkspaceView(), [part]: value })), 'none'];
  const read = (workspace: unknown) => httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read();
  assert.deepEqual(await outcomesOf(answers, read), Array<string>(9).fill('HTTP 200'));
});

void test("the server's other refusals are the rejection", async () => {
  const s = fakeServer(500, { error: 'Something went wrong on the server', code: 'r-1' });
  await assert.rejects(httpWorkspaceView(s.fetchFn).read(), /Something went wrong on the server/u);
});
