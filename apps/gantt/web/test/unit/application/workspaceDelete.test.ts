// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page's use cases: who gets the form, the delete then the copy's start, and which failures are
 * the page's to report.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError, type WorkspaceServer } from '../../../src/application/ports.ts';
import type { PageSession, SessionSource } from '../../../src/application/session.ts';
import { deleteWorkspace, openDelete } from '../../../src/application/workspaceDelete.ts';
import { fakeNamedCall } from '../../calls.ts';
import { reporter } from '../../fixtures.ts';
import { makeSignedInPerson } from '../../signingIn.ts';

/** A session source answering this session, or failing with this error. */
function fakeSession(session: PageSession | Error): SessionSource {
  return {
    read: () => (session instanceof Error ? Promise.reject(session) : Promise.resolve(session)),
    signOut: () => Promise.resolve(),
  };
}

/** A workspace server that deletes, or refuses or fails with this error; the names it was given. */
function fakeWorkspace(failure: Error | null = null): WorkspaceServer & { readonly names: string[] } {
  const { names, call } = fakeNamedCall(failure);
  return { names, remove: call };
}

/** The switch to another workspace, or its refusal; the ids it was asked for. */
function fakeSwitch(failure: Error | null = null): { open: (id: string) => Promise<void>; readonly opened: string[] } {
  const { names, call } = fakeNamedCall(failure);
  return { opened: names, open: call };
}

void test('a person signed in gets the form, the workspace the link names opened first; a link that names none opens nothing', async () => {
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  const [workspaces, went] = [fakeSwitch(), [] as string[]];
  const ports = { session, workspaces, reporter: reporter(), go: (url: string) => went.push(url) };
  const shown = [await openDelete(ports, 'lumen-1'), await openDelete(ports, ''), await openDelete(ports, null)];
  assert.deepEqual([shown, workspaces.opened, went], [[true, true, true], ['lumen-1'], []]);
});

void test('a workspace the person cannot open gets no form: reported, and they are sent to the start', async () => {
  const session = fakeSession({ person: makeSignedInPerson(), ways: ['google'], names: [] });
  const workspaces = fakeSwitch(new Error('No sign-in of this browser belongs to that workspace'));
  const [went, seen] = [[] as string[], reporter()];
  const isShown = await openDelete({ session, workspaces, reporter: seen, go: (url) => went.push(url) }, 'lumen-1');
  const report = ['No sign-in of this browser belongs to that workspace', { action: 'open the workspace to delete' }];
  assert.deepEqual([isShown, went, seen.reports], [false, ['/'], [report]]);
});

void test('a person not signed in gets no form and is sent to the start, which asks them to sign in', async () => {
  const went: string[] = [];
  const session = fakeSession({ person: null, ways: ['google'], names: [] });
  assert.deepEqual(
    [
      await openDelete({ session, workspaces: fakeSwitch(), reporter: reporter(), go: (url) => went.push(url) }, null),
      went,
    ],
    [false, ['/']],
  );
});

void test('a session that cannot be read is reported and the person is sent to the start', async () => {
  const [went, seen] = [[] as string[], reporter()];
  const session = fakeSession(new Error('HTTP 502'));
  const isLetIn = await openDelete(
    { session, workspaces: fakeSwitch(), reporter: seen, go: (url) => went.push(url) },
    'lumen-1',
  );
  assert.deepEqual([isLetIn, went, seen.reports], [false, ['/'], [['HTTP 502', { action: 'read the session' }]]]);
});

void test('the workspace named is deleted, then the browser goes to the copy’s start', async () => {
  const [workspace, went] = [fakeWorkspace(), [] as string[]];
  const ports = {
    session: fakeSession(new Error('unused')),
    workspace,
    reporter: reporter(),
    go: (url: string) => went.push(url),
  };
  await deleteWorkspace(ports, 'Acme');
  assert.deepEqual([workspace.names, went], [['Acme'], ['/']]);
});

void test("the server's refusal rejects for the form to say, sends nobody anywhere and reports nothing", async () => {
  const [seen, went] = [reporter(), [] as string[]];
  const workspace = fakeWorkspace(new RequestRefusedError("Type the workspace's name, Acme, to delete it"));
  const ports = {
    session: fakeSession(new Error('unused')),
    workspace,
    reporter: seen,
    go: (url: string) => went.push(url),
  };
  await assert.rejects(deleteWorkspace(ports, 'Lumen Works'), /Type the workspace's name, Acme, to delete it/u);
  assert.deepEqual([went, seen.reports], [[], []]);
});

void test('a failure of the server rejects for the form to say and is reported', async () => {
  const [seen, went] = [reporter(), [] as string[]];
  const ports = {
    session: fakeSession(new Error('unused')),
    workspace: fakeWorkspace(new Error('HTTP 500')),
    reporter: seen,
    go: (url: string) => went.push(url),
  };
  await assert.rejects(deleteWorkspace(ports, 'Acme'), /HTTP 500/u);
  assert.deepEqual([went, seen.reports], [[], [['HTTP 500', { action: 'delete the workspace' }]]]);
});
