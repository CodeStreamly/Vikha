// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings over HTTP: the request that reads them, and how each answer comes back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpWorkspaceView } from '../../src/infrastructure/httpWorkspaceView.ts';
import { outcomesOf } from '../calls.ts';
import { fakeServer, makeEmail } from '../fixtures.ts';
import { makeTeamCalendar, makeWorkspaceChange, makeWorkspaceView } from '../settingUp.ts';

void test('read is GET /api/workspace and answers the workspace as the server sends it', async () => {
  const fields = { project: 'customfield_1', start: 'customfield_2' };
  const tracker = { ...makeWorkspaceView().tracker, fields, statuses: { Doing: 'In Progress' as const } };
  const s = fakeServer(200, { workspace: makeWorkspaceView({ tracker }) });
  assert.deepEqual(await httpWorkspaceView(s.fetchFn).read(), makeWorkspaceView({ tracker }));
  assert.deepEqual(s.calls, ['GET /api/workspace']);
});

void test('#410 AC1: every project chosen is read as the choice of all', async () => {
  const tracker = { ...makeWorkspaceView().tracker, projects: 'all' as const };
  const workspace = makeWorkspaceView({ tracker });
  assert.deepEqual(await httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read(), workspace);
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
  const { tracker, holidays } = makeWorkspaceView();
  const broken: readonly (readonly [string, unknown])[] = [
    ['name', 7],
    ['logo', 7],
    ['address', null],
    ['timezone', null],
    ['team', [{ id: 'dev-1', name: 'Dana' }]],
    ['team', 'everyone'],
    ['tracker', { ...tracker, tokenSet: 'yes' }],
    ['tracker', { ...tracker, fields: { project: 'customfield_1' } }],
    ['tracker', { ...tracker, statuses: { Doing: 'Somewhere' } }],
    ['tracker', { ...tracker, projects: 'some' }],
    ['tracker', { ...tracker, projects: ['ACME', 7] }],
    ['tracker', null],
    ['example', 'yes'],
    ['holidays', { ...holidays, country: null }],
    ['holidays', { ...holidays, off: [7] }],
    ['holidays', { ...holidays, own: [{ date: '2026-12-31' }] }],
    ['holidays', { ...holidays, own: [{ name: 'Office closed' }] }],
  ];
  const answers = [...broken.map(([part, value]) => ({ ...makeWorkspaceView(), [part]: value })), 'none'];
  const read = (workspace: unknown) => httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read();
  assert.deepEqual(await outcomesOf(answers, read), Array<string>(18).fill('HTTP 200'));
});

void test('#427 AC1: the team’s calendar is read as the server holds it, and whether one can be connected here', async () => {
  const read = (workspace: unknown) => httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read();
  const held = [
    makeWorkspaceView({ teamCalendar: makeTeamCalendar(), connectsCalendar: true }),
    makeWorkspaceView({ teamCalendar: makeTeamCalendar({ syncedAt: null, why: 'down', unwritten: 2 }) }),
  ];
  assert.deepEqual(await Promise.all(held.map(read)), held);
  const broken = [
    { teamCalendar: { ...makeTeamCalendar(), account: null } },
    { teamCalendar: { ...makeTeamCalendar(), id: 7 } },
    { teamCalendar: { ...makeTeamCalendar(), calendars: [{ id: 'team-calendar', name: 'Time off' }] } },
    { teamCalendar: { ...makeTeamCalendar(), syncedAt: 7 } },
    { teamCalendar: { ...makeTeamCalendar(), why: 'asleep' } },
    { teamCalendar: { ...makeTeamCalendar(), unwritten: 'two' } },
    { teamCalendar: 'none' },
    { connectsCalendar: 'yes' },
  ];
  const answers = broken.map((part) => ({ ...makeWorkspaceView(), ...part }));
  assert.deepEqual(await outcomesOf(answers, read), Array<string>(8).fill('HTTP 200'));
});

void test("the server's other refusals are the rejection", async () => {
  const s = fakeServer(500, { error: 'Something went wrong on the server', code: 'r-1' });
  await assert.rejects(httpWorkspaceView(s.fetchFn).read(), /Something went wrong on the server/u);
});

void test('AC6: where problems go is read as the server keeps it; a choice the page does not know refuses the answer', async () => {
  const read = (workspace: unknown) => httpWorkspaceView(fakeServer(200, { workspace }).fetchFn).read();
  const choices = [
    { to: 'link', link: 'https://forms.lumen.example' },
    { to: 'email', email: makeEmail('help') },
    { to: 'off' },
  ] as const;
  const kept = await Promise.all(
    choices.map(async (problems) => (await read(makeWorkspaceView({ problems })))?.problems),
  );
  assert.deepEqual(kept, choices);
  const broken = [{ to: 'slack' }, { to: 'link' }, { to: 'email', email: 7 }, null].map((problems) => ({
    ...makeWorkspaceView(),
    problems,
  }));
  assert.deepEqual(await outcomesOf(broken, read), Array<string>(4).fill('HTTP 200'));
});

void test('#386 AC5: whether the workspace still holds the example it started from is read with its settings', async () => {
  const read = (example: boolean) =>
    httpWorkspaceView(fakeServer(200, { workspace: makeWorkspaceView({ example }) }).fetchFn).read();
  assert.deepEqual([(await read(true))?.example, (await read(false))?.example], [true, false]);
});

void test('#387 AC3: a save that gives an address not available rejects naming the field, with the server’s reason', async () => {
  const s = fakeServer(409, { error: 'This address is not available: choose another', field: 'address' });
  const why = { comment: '', summary: 'Address: lumen' };
  await assert.rejects(httpWorkspaceView(s.fetchFn).save(makeWorkspaceChange({ address: 'lumen' }), why), {
    name: 'AddressTakenError',
    message: 'This address is not available: choose another',
    field: 'address',
  });
});
