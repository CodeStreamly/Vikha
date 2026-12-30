// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings over HTTP: `GET /api/workspace` gives what the copy really runs on to one who may see the
 * settings, and only one who may edit them saves.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) is on the team, Nadia owns the workspace unless a
 * test makes Dana the owner.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { openCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { asDana, type Send } from '../signedIn.ts';

/** The app over a copy owned by this email, Dana in it with this access (a member of the team by default). */
async function asDanaIn(owner: string, access?: MemberAccess): Promise<Send> {
  const members = new MemoryMembers();
  if (access !== undefined) {
    const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access });
    await members.keep('workspace-1', { member, by: owner, note: '' });
  }
  return asDana(owner, members);
}

test('the owner reads the workspace as the copy runs on it: its name, tracker, calendar, time zone and team', async () => {
  const send = await asDanaIn(makeEmail());
  const [status, body] = await send('/api/workspace');
  const workspace = typeof body === 'object' && body !== null && 'workspace' in body ? body.workspace : null;
  const part = (key: string): unknown =>
    typeof workspace === 'object' && workspace !== null ? Reflect.get(workspace, key) : null;
  assert.deepEqual(
    [status, part('name'), part('calendar'), part('timezone'), part('team')],
    [
      200,
      'Acme',
      'time-off@acme.example',
      'Europe/Kyiv',
      [
        { id: 'dev-1', name: 'Dana', email: makeEmail() },
        { id: 'pm-1', name: 'Pat', email: '' },
      ],
    ],
  );
  assert.deepEqual(part('tracker'), {
    site: 'https://acme.example',
    ...{ projects: ['ACME'], project: 'ACME' },
    email: 'pm@acme.example',
    prioritiesPage: '42',
    tokenSet: true,
    statuses: null,
    fields: null,
  });
});

test('the answer never carries the tracker’s token or the calendar’s secret address', async () => {
  const send = await asDanaIn(makeEmail());
  const text = JSON.stringify((await send('/api/workspace'))[1]);
  assert.deepEqual(
    [text.includes('token-1'), text.includes('trackerToken'), text.includes('timeOffAddress')],
    [false, false, false],
  );
});

test('one who may see the settings reads them and may not save them; a member may not even read them', async () => {
  const [asReader, asMember] = [
    await asDanaIn(makeEmail('nadia'), { areas: { settings: 'view' } }),
    await asDanaIn(makeEmail('nadia')),
  ];
  assert.deepEqual(
    [
      (await asReader('/api/workspace'))[0],
      await asReader('/api/settings', 'PUT', '{}'),
      await asMember('/api/workspace'),
    ],
    [
      200,
      [403, { error: 'You may not edit the settings of this workspace' }],
      [403, { error: 'You may not view the settings of this workspace' }],
    ],
  );
});

test('one who may see the settings gets the window with the team, the people open to them or not', async () => {
  const send = await asDanaIn(makeEmail('nadia'), { areas: { settings: 'view', people: 'none' } });
  const [status, body] = await send('/api/workspace');
  const workspace = typeof body === 'object' && body !== null && 'workspace' in body ? body.workspace : null;
  const team = typeof workspace === 'object' && workspace !== null && 'team' in workspace ? workspace.team : null;
  const people = [
    { id: 'dev-1', name: 'Dana', email: makeEmail() },
    { id: 'pm-1', name: 'Pat', email: '' },
  ];
  assert.deepEqual([status, team], [200, people]);
});

test('a handover of the workspace is still refused: nobody is made the owner from «Team and access»', async () => {
  const send = await asDanaIn(makeEmail());
  const member = workspaceMember({ email: makeEmail('nadia'), person: null, role: 'owner' });
  const answer = await send('/api/members', 'PUT', JSON.stringify({ member, note: 'hands the workspace over' }));
  assert.deepEqual(answer, [403, { error: 'The workspace has one owner; nobody is made the owner here' }]);
});

test('a copy where nobody signs in gives its owner, whoever opens it, the workspace', async () => {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const answer = await app.fetch(new Request('http://127.0.0.1/api/workspace', { headers: { Host: '127.0.0.1' } }));
  const body: unknown = await answer.json();
  assert.deepEqual([answer.status, typeof body === 'object' && body !== null && 'workspace' in body], [200, true]);
});

test('a copy that holds no workspace has no settings to read', async () => {
  const root = folder();
  const empty = { ...(await services(root, new KeptReports())), workspace: (await openCopy()).copy };
  const app = makeApp(empty, { static: root, hosts: new Set() });
  const answer = await app.fetch(new Request('http://127.0.0.1/api/workspace', { headers: { Host: '127.0.0.1' } }));
  assert.deepEqual([answer.status, await answer.json()], [200, { workspace: null }]);
});
