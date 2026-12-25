// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page's use cases: who gets the form, the delete then the copy's start, and which failures are
 * the page's to report.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestRefusedError, type WorkspaceServer } from '../../../src/application/ports.ts';
import type { PageSession } from '../../../src/application/session.ts';
import { deleteWorkspace, openDelete } from '../../../src/application/workspaceDelete.ts';
import { fakeNamedCall } from '../../calls.ts';
import { reporter } from '../../fixtures.ts';
import { fakeSession, fakeWorkspaceSource, makeSignedInPerson, makeTwoWorkspaceRows } from '../../signingIn.ts';

/** A workspace server that deletes, or refuses or fails with this error; the names it was given. */
function fakeWorkspace(failure: Error | null = null): WorkspaceServer & { readonly names: string[] } {
  const { names, call } = fakeNamedCall(failure);
  return { names, remove: call };
}

/** What opening the page did: where it sent the browser, whom it asked to sign in, what it reported. */
interface Opening {
  readonly went: string[];
  readonly asked: PageSession[];
  readonly seen: ReturnType<typeof reporter>;
  readonly ports: Parameters<typeof openDelete>[0];
}

/** The page opened by whoever this session names, over these workspaces: Acme, open, their own, unless given others. */
function makeOpening(
  session: PageSession | Error,
  workspaces = fakeWorkspaceSource(makeTwoWorkspaceRows()).source,
): Opening {
  const [went, asked, seen] = [[] as string[], [] as PageSession[], reporter()];
  const ports = {
    session: fakeSession(session),
    workspaces,
    reporter: seen,
    go: (url: string) => went.push(url),
    askToSignIn: (signedOut: PageSession) => asked.push(signedOut),
  };
  return { went, asked, seen, ports };
}

/** Dana signed in. */
const SIGNED_IN: PageSession = { person: makeSignedInPerson(), ways: ['google'], names: [] };

void test('a person signed in deletes the workspace the link names, opened first; a link that names none opens nothing', async () => {
  const { source, steps } = fakeWorkspaceSource(makeTwoWorkspaceRows());
  const { ports, went, asked } = makeOpening(SIGNED_IN, source);
  const shown = [await openDelete(ports, 'ws-1'), await openDelete(ports, ''), await openDelete(ports, null)];
  const acme = { person: SIGNED_IN.person, workspace: { id: 'ws-1', name: 'Acme' }, role: 'owner' };
  assert.deepEqual([shown, steps, went, asked], [[acme, acme, acme], ['open ws-1'], [], []]);
});

void test('#266: the role is the one in the workspace open now, not the one the session was read with', async () => {
  const rows = makeTwoWorkspaceRows().map((row) => ({ ...row, current: row.id === 'ws-2' }));
  const { ports } = makeOpening(SIGNED_IN, fakeWorkspaceSource(rows).source);
  const lumen = await openDelete(ports, 'ws-2');
  assert.deepEqual([lumen?.workspace, lumen?.role], [{ id: 'ws-2', name: 'Lumen Works' }, 'member']);
});

void test('with no workspace open, or none that could be read, there is nothing to delete: the start, a failure reported', async () => {
  const closed = makeTwoWorkspaceRows().map((row) => ({ ...row, current: false }));
  const [none, unread] = [closed, new Error('HTTP 502')].map((rows) =>
    makeOpening(SIGNED_IN, fakeWorkspaceSource(rows).source),
  );
  if (none === undefined || unread === undefined) throw new Error('two pages are opened');
  assert.deepEqual([await openDelete(none.ports, null), await openDelete(unread.ports, null)], [null, null]);
  assert.deepEqual(
    [none.went, none.seen.reports, unread.went, unread.seen.reports],
    [['/'], [], ['/'], [['HTTP 502', { action: 'read the workspaces' }]]],
  );
});

void test('a workspace the person cannot open gets no form: reported, and they are sent to the start', async () => {
  const refusal = new Error('No sign-in of this browser belongs to that workspace');
  const { ports, went, asked, seen } = makeOpening(SIGNED_IN, fakeWorkspaceSource([], refusal).source);
  const shown = await openDelete(ports, 'lumen-1');
  const report = ['No sign-in of this browser belongs to that workspace', { action: 'open the workspace to delete' }];
  assert.deepEqual([shown, went, asked, seen.reports], [null, ['/'], [], [report]]);
});

void test('a person not signed in gets no form and is asked to sign in on this page, sent nowhere', async () => {
  const signedOut = { person: null, ways: ['google', 'name'], names: ['Omar'] };
  const { ports, went, asked } = makeOpening(signedOut);
  assert.deepEqual([await openDelete(ports, 'lumen-1'), went, asked], [null, [], [signedOut]]);
});

void test('a session that cannot be read is reported and the person is sent to the start', async () => {
  const { ports, went, asked, seen } = makeOpening(new Error('HTTP 502'));
  const shown = await openDelete(ports, 'lumen-1');
  assert.deepEqual(
    [shown, went, asked, seen.reports],
    [null, ['/'], [], [['HTTP 502', { action: 'read the session' }]]],
  );
});

void test('the workspace named is deleted, then the browser goes to the copy’s start', async () => {
  const [workspace, went] = [fakeWorkspace(), [] as string[]];
  const ports = {
    workspace,
    reporter: reporter(),
    go: (url: string) => went.push(url),
  };
  const answer = await deleteWorkspace(ports, { name: 'Acme' });
  assert.deepEqual([answer, workspace.names, went], [{ ok: true }, ['Acme'], ['/']]);
});

void test("the server's refusal rejects for the form to say, sends nobody anywhere and reports nothing", async () => {
  const [seen, went] = [reporter(), [] as string[]];
  const workspace = fakeWorkspace(new RequestRefusedError("Type the workspace's name, Acme, to delete it"));
  const ports = {
    workspace,
    reporter: seen,
    go: (url: string) => went.push(url),
  };
  await assert.rejects(
    deleteWorkspace(ports, { name: 'Lumen Works' }),
    /Type the workspace's name, Acme, to delete it/u,
  );
  assert.deepEqual([went, seen.reports], [[], []]);
});

void test('a failure of the server rejects for the form to say and is reported', async () => {
  const [seen, went] = [reporter(), [] as string[]];
  const ports = {
    workspace: fakeWorkspace(new Error('HTTP 500')),
    reporter: seen,
    go: (url: string) => went.push(url),
  };
  await assert.rejects(deleteWorkspace(ports, { name: 'Acme' }), /HTTP 500/u);
  assert.deepEqual([went, seen.reports], [[], [['HTTP 500', { action: 'delete the workspace' }]]]);
});

void test('#386 AC1: somebody in no workspace has nothing to delete: sent to the start, not asked to sign in again', async () => {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  const { ports, went, asked } = makeOpening({ person: null, ways: ['google', 'name'], names: ['Ola'], waiting });
  assert.deepEqual([await openDelete(ports, 'lumen-1'), went, asked], [null, ['/'], []]);
});
