// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings over HTTP: the AI, the automations and what the environment sets read from the answer,
 * and a save sent as `PUT /api/workspace`, its refusals the person's to read.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError } from '../../src/application/ports.ts';
import { httpWorkspaceView } from '../../src/infrastructure/httpWorkspaceView.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer } from '../fixtures.ts';
import { makeAutomation, makeWorkspaceChange, makeWorkspaceView } from '../settingUp.ts';

/** Why a save was made. */
const WHY = { comment: 'Moved', summary: 'Name: Acme → Lumen Works' };

void test('the AI with every setting, the automations and what the environment sets are read as sent', async () => {
  const ai = { on: true, provider: 'anthropic' as const, model: 'sonnet' as const, effort: 'max' as const };
  const habits = { guide: 'Be brief', meetings: true, sessions: 'own' as const };
  const view = makeWorkspaceView({ ai: { ...ai, ...habits }, automations: [makeAutomation()], fixed: ['site'] });
  const read = await httpWorkspaceView(fakeServer(200, { workspace: view }).fetchFn).read();
  assert.deepEqual(read, view);
});

void test('an automation whose id, template, kind and project are texts is read with them', async () => {
  const automation = makeAutomation({ id: 'auto-1', template: 'weekly-report', kind: 'report', project: 'ACME' });
  const view = makeWorkspaceView({ automations: [automation] });
  const read = await httpWorkspaceView(fakeServer(200, { workspace: view }).fetchFn).read();
  assert.deepEqual(read?.automations, [automation]);
});

void test('an AI with none of its settings chosen is read with none of them', async () => {
  const view = makeWorkspaceView({ ai: { on: false, provider: 'anthropic' } });
  const read = await httpWorkspaceView(fakeServer(200, { workspace: view }).fetchFn).read();
  assert.deepStrictEqual(read?.ai, { on: false, provider: 'anthropic' });
});

void test('an AI, an automation or a fixed part the page cannot read refuses the answer whole', async () => {
  const ai = { on: false, provider: 'anthropic' };
  const broken: readonly (readonly [string, unknown])[] = [
    ['ai', { ...ai, on: 'no' }],
    ['ai', { ...ai, provider: 'other' }],
    ['ai', { ...ai, model: 'large' }],
    ['ai', { ...ai, effort: 'some' }],
    ['ai', { ...ai, guide: 7 }],
    ['ai', { ...ai, meetings: 'yes' }],
    ['ai', { ...ai, sessions: 'all' }],
    ['automations', [{ ...makeAutomation(), trigger: 'hourly' }]],
    ['automations', [{ ...makeAutomation(), action: 'call' }]],
    ['automations', [{ ...makeAutomation(), channel: 'fax' }]],
    ['automations', [{ ...makeAutomation(), on: 'yes' }]],
    ['automations', [{ ...makeAutomation(), id: 7 }]],
    ['automations', 'none'],
    ['fixed', ['site', 'name']],
  ];
  const answers = broken.map(([part, value]) => ({ ...makeWorkspaceView(), [part]: value }));
  const read = (workspace: unknown) => httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read();
  assert.deepEqual(await outcomesOf(answers, read), Array<string>(14).fill('HTTP 200'));
});

void test('a save is PUT /api/workspace with the change and why, and answers the workspace after it', async () => {
  const s = fakeServer(200, { workspace: makeWorkspaceView({ name: 'Lumen Works' }) });
  const after = await httpWorkspaceView(s.fetchFn).save(makeWorkspaceChange(), WHY);
  assert.deepEqual(
    [after.name, s.calls],
    ['Lumen Works', [`PUT /api/workspace ${JSON.stringify({ workspace: makeWorkspaceChange(), why: WHY })}`]],
  );
});

void test('a save the server refuses is a refusal with its reason; any other failure is an error', async () => {
  const save = (status: number) =>
    httpWorkspaceView(fakeServer(status, { error: 'You may not edit the settings' }).fetchFn).save(
      makeWorkspaceChange(),
      WHY,
    );
  const outcomes = await Promise.all(
    [400, 401, 403, 422, 500].map((status) =>
      save(status).then(
        () => 'saved',
        (error: unknown) => [error instanceof RequestRefusedError, error instanceof Error ? error.message : ''],
      ),
    ),
  );
  assert.deepEqual(outcomes, [
    ...Array<[boolean, string]>(4).fill([true, 'You may not edit the settings']),
    [false, 'You may not edit the settings'],
  ]);
});

void test('a save answered with no workspace, or with none the page can read, is an error', async () => {
  const [none, broken] = [
    httpWorkspaceView(fakeServer(200, { workspace: null }).fetchFn).save(makeWorkspaceChange(), WHY),
    httpWorkspaceView(fakeServer(200, { workspace: 'none' }).fetchFn).save(makeWorkspaceChange(), WHY),
  ];
  await assert.rejects(none, { message: 'The server kept no workspace' });
  await assert.rejects(broken, (error: unknown) => !(error instanceof RequestRefusedError));
});

void test('#386 AC5: the example’s delete is DELETE /api/workspace/example, and answers the workspace after it', async () => {
  const s = fakeServer(200, { workspace: makeWorkspaceView({ example: false }) });
  const after = await httpWorkspaceView(s.fetchFn).clearExample();
  assert.deepEqual([after, s.calls], [makeWorkspaceView(), ['DELETE /api/workspace/example']]);
});

void test('#386 AC5: an example the server does not delete is a refusal with its reason', async () => {
  const refused = httpWorkspaceView(fakeServer(422, { error: 'The workspace holds no example' }).fetchFn);
  await assert.rejects(refused.clearExample(), new RequestRefusedError('The workspace holds no example'));
});
