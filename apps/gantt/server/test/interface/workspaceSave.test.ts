// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings saved over HTTP: `PUT /api/workspace` keeps them for one who may edit the settings, logged
 * with who and why, and answers what the copy runs on after it; anyone else, a malformed body and a value the copy's
 * environment sets are refused.
 *
 * @remarks
 * Called without a socket, as the router answers; Dana (`access-1`) owns the workspace unless a test makes her a
 * manager. The copy without sign-in is entered by name on `localhost`, as Ola.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceChange, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { EntryService } from '../../src/application/entry.ts';
import { makeApp } from '../../src/interface/http.ts';
import { MemoryMembers, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeNameCookie } from '../switching.ts';
import { asDana, makeSignedInApp } from '../signedIn.ts';
import { makeWorkspaceChange } from '../workspaces.ts';

/** Dana as a manager of Nadia's workspace, her rights changed by hand as given: her requests. */
async function asManager(access: WorkspaceMember['access']): ReturnType<typeof asDana> {
  const members = new MemoryMembers();
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access });
  await members.keep('workspace-1', { member, by: makeEmail('nadia'), note: '' });
  return asDana(makeEmail('nadia'), members);
}

/** A save's body: the change, and why. */
function saveOf(workspace: WorkspaceChange | Record<string, unknown>): string {
  return JSON.stringify({ workspace, why: { comment: ' Moved ', summary: 'Name: Acme → Lumen Works' } });
}

/** A field of an answer's workspace. */
function partOf(body: unknown, key: string): unknown {
  const workspace: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'workspace') : null;
  return typeof workspace === 'object' && workspace !== null ? Reflect.get(workspace, key) : null;
}

test('the owner’s save is kept, logged as theirs with why, and read back as the copy runs on it', async () => {
  const { app, memory } = await makeSignedInApp(makeEmail());
  const tracker = { ...makeWorkspaceChange().tracker, site: 'https://lumen.example//' };
  const body = saveOf(makeWorkspaceChange({ tracker, token: 'token-2' }));
  const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', Cookie: 'vikha_access=access-1' };
  const init = { method: 'PUT', body, headers: { ...headers, 'Content-Length': String(body.length) } };
  const answer = await app.fetch(new Request('http://127.0.0.1/api/workspace', init));
  const read: unknown = await answer.json();
  assert.deepEqual(
    [answer.status, partOf(read, 'name'), partOf(read, 'timezone'), memory.store.kept?.settings.tracker.site],
    [200, 'Lumen Works', 'Europe/Warsaw', 'https://lumen.example'],
  );
  assert.deepEqual(
    [memory.store.log, memory.store.kept?.secrets.trackerToken],
    [[{ by: makeEmail(), comment: 'Moved', summary: 'Name: Acme → Lumen Works' }], 'token-2'],
  );
});

test('a manager may not save the settings, and the workspace stays as it was', async () => {
  const send = await asManager({});
  assert.deepEqual(await send('/api/workspace', 'PUT', saveOf(makeWorkspaceChange({ token: 'token-2' }))), [
    403,
    { error: 'You may not edit the settings of this workspace' },
  ]);
});

test('a time zone the copy cannot count days in, and a part the window does not send, are malformed', async () => {
  const send = await asDana(makeEmail());
  const [zone, extra] = [
    await send('/api/workspace', 'PUT', saveOf(makeWorkspaceChange({ timezone: 'Mars/Base' }))),
    await send('/api/workspace', 'PUT', saveOf({ ...makeWorkspaceChange(), source: 'vikha' })),
  ];
  assert.deepEqual([zone[0], extra[0]], [400, 400]);
});

test('a tracker address with a login, a query or a fragment in it, on plain http or not on the web, is malformed', async () => {
  const send = await asDana(makeEmail());
  const sites = [
    `https://${['me', 'secret'].join(':')}@lumen.example`,
    'https://lumen.example?x=1',
    'https://lumen.example#x',
    'http://lumen.example',
    'file:///etc',
  ];
  const answers = await Promise.all(
    sites.map(async (site) => {
      const tracker = { ...makeWorkspaceChange().tracker, site };
      return (await send('/api/workspace', 'PUT', saveOf(makeWorkspaceChange({ tracker, token: 'token-2' }))))[0];
    }),
  );
  assert.deepEqual(answers, [400, 400, 400, 400, 400]);
});

test('a tracker on https, and a tracker not set yet, are kept as sent', async () => {
  const { app, memory } = await makeSignedInApp(makeEmail());
  const keep = async (site: string): Promise<[number, string | undefined]> => {
    const body = saveOf(makeWorkspaceChange({ tracker: { ...makeWorkspaceChange().tracker, site }, token: 'token-2' }));
    const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', Cookie: 'vikha_access=access-1' };
    const init = { method: 'PUT', body, headers: { ...headers, 'Content-Length': String(body.length) } };
    const answer = await app.fetch(new Request('http://127.0.0.1/api/workspace', init));
    return [answer.status, memory.store.kept?.settings.tracker.site];
  };
  const secure = await keep('https://lumen.example');
  assert.deepEqual(
    [secure, await keep('')],
    [
      [200, 'https://lumen.example'],
      [200, ''],
    ],
  );
});

test('a save that changes what the copy’s environment sets is refused with the part named', async () => {
  const send = await asDana(makeEmail(), new MemoryMembers(), { project: 'ACME' });
  assert.deepEqual(await send('/api/workspace', 'PUT', saveOf(makeWorkspaceChange({ token: 'token-2' }))), [
    422,
    { error: "The copy's environment sets these settings; change them there: project" },
  ]);
});

/** A save sent to a copy without sign-in, with this Cookie header: its status and body. */
async function savedNamed(memory: MemoryCopy, cookie: string): Promise<[number, unknown]> {
  const root = folder();
  const over = { workspace: memory.copy, entry: new EntryService(memory.copy) };
  const app = makeApp({ ...(await services(root, new KeptReports())), ...over }, { static: root, hosts: new Set() });
  const body = saveOf(makeWorkspaceChange({ token: 'token-2' }));
  const headers = { Host: 'localhost', 'Content-Type': 'application/json', 'Content-Length': String(body.length) };
  const init = { method: 'PUT', body, headers: { ...headers, Cookie: cookie } };
  const answer = await app.fetch(new Request('http://localhost/api/workspace', init));
  const read: unknown = await answer.json();
  return [answer.status, read];
}

test('on a copy without sign-in the one entered by name saves, and nobody entered saves nothing', async () => {
  const memory = await openKeptCopy();
  await new EntryService(memory.copy).enter('Ola');
  const [nobody, ola] = [await savedNamed(memory, ''), await savedNamed(memory, makeNameCookie())];
  assert.deepEqual([nobody, ola[0], memory.store.log.length], [[401, { error: 'Enter first' }], 200, 1]);
});

test('a manager given the settings edit right is refused 403 on another calendar, and it stays as it was', async () => {
  const send = await asManager({ areas: { settings: 'edit' } });
  assert.deepEqual(await send('/api/workspace', 'PUT', saveOf(makeWorkspaceChange({ token: 'token-2' }))), [
    403,
    { error: "Only the workspace's owner changes the calendar time off is read from" },
  ]);
});
