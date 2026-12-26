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
import {
  fakeSession,
  fakeWorkspaceSource,
  makeSignedInPerson,
  makeTwoWorkspaceRows,
  makeWorkspaceRow,
} from '../../signingIn.ts';

/** A workspace server that answers a delete so, the copy's last unless told, or fails with this error; the names it was given. */
function fakeWorkspace(
  failure: Error | null = null,
  isLast: boolean | null = true,
): WorkspaceServer & { readonly names: string[] } {
  const { names, call } = fakeNamedCall(failure);
  return { names, remove: (name) => call(name).then(() => isLast) };
}

/** What opening the page did: where it sent the browser, whom it asked to sign in, what it reported. */
interface Opening {
  readonly went: string[];
  readonly asked: PageSession[];
  readonly seen: ReturnType<typeof reporter>;
  readonly ports: Parameters<typeof openDelete>[0];
}

/** The delete page at this host, its link naming Lumen Works. */
function makePageAt(hostname: string): Opening['ports']['at'] {
  return { hostname, pathname: '/workspace/delete', search: '?workspace=ws-2', hash: '' };
}

/** The page opened by whoever this session names, over these workspaces: Acme, open, their own, unless given others. */
function makeOpening(
  session: PageSession | Error,
  workspaces = fakeWorkspaceSource(makeTwoWorkspaceRows()).source,
  at = makePageAt('vikha.local'),
): Opening {
  const [went, asked, seen] = [[] as string[], [] as PageSession[], reporter()];
  const ports = {
    session: fakeSession(session),
    workspaces,
    at,
    reporter: seen,
    lead: (url: string) => went.push(url),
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
  const acme = { person: SIGNED_IN.person, workspace: { id: 'ws-1', name: 'Acme', last: false }, role: 'owner' };
  assert.deepEqual([shown, steps, went, asked], [[acme, acme, acme], ['open ws-1'], [], []]);
});

void test('#266: the role is the one in the workspace open now, not the one the session was read with', async () => {
  const rows = makeTwoWorkspaceRows().map((row) => ({ ...row, current: row.id === 'ws-2' }));
  const { ports } = makeOpening(SIGNED_IN, fakeWorkspaceSource(rows).source);
  const lumen = await openDelete(ports, 'ws-2');
  assert.deepEqual([lumen?.workspace, lumen?.role], [{ id: 'ws-2', name: 'Lumen Works', last: false }, 'member']);
});

void test('#464: the form is told the workspace is the copy’s last one only when the server says so', async () => {
  const [acme, lumen] = makeTwoWorkspaceRows().map((row) => ({ ...row, last: row.id === 'ws-1' }));
  const told: unknown[] = [];
  for (const row of [acme, { ...acme, last: false }, makeWorkspaceRow(), { ...lumen, current: true }]) {
    const { ports } = makeOpening(SIGNED_IN, fakeWorkspaceSource([makeWorkspaceRow(row)]).source);
    told.push((await openDelete(ports, null))?.workspace.last);
  }
  assert.deepEqual(told, [true, false, false, false]);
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

void test('a workspace the person cannot open gets no form: reported, and they are sent to the list of theirs', async () => {
  const refusal = new Error('No sign-in of this browser belongs to that workspace');
  const { ports, went, asked, seen } = makeOpening(SIGNED_IN, fakeWorkspaceSource([], refusal).source);
  const shown = await openDelete(ports, 'lumen-1');
  const report = ['No sign-in of this browser belongs to that workspace', { action: 'open the workspace to delete' }];
  assert.deepEqual([shown, went, asked, seen.reports], [null, ['/?pick=workspace'], [], [report]]);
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

/** Acme's delete, answered with this failure (null: deleted), the session then read; where it went and what it did. */
function makeDeleting(failure: Error | null, session: PageSession | Error = SIGNED_IN, isLast: boolean | null = true) {
  const [workspace, went, seen] = [fakeWorkspace(failure, isLast), [] as string[], reporter()];
  const ports = { workspace, session: fakeSession(session), reporter: seen, go: (url: string) => went.push(url) };
  return { remove: () => deleteWorkspace(ports, { name: 'Acme' }), names: workspace.names, went, seen };
}

void test('the workspace named is deleted, then the browser goes to the copy’s start, told whether it was the last', async () => {
  const { remove, names, went } = makeDeleting(null);
  assert.deepEqual([await remove(), names, went], [{ ok: true, last: true }, ['Acme'], ['/']]);
});

void test('#709: deleted at its own address, which is nobody’s then, it leaves the browser at the copy’s own', async () => {
  const gone = makeDeleting(null, { person: null, ways: [], names: [], home: 'https://vikha.local' });
  const unread = makeDeleting(null, new Error('HTTP 502'));
  const done = { ok: true, last: true };
  assert.deepEqual([await gone.remove(), await unread.remove()], [done, done]);
  assert.deepEqual(
    [gone.went, unread.went, unread.seen.reports],
    [['https://vikha.local/'], ['/'], [['HTTP 502', { action: 'read the session' }]]],
  );
});

void test('a workspace that is gone already leaves the browser at the start of its address, which says so', async () => {
  const nowhere = { person: null, ways: [], names: [], home: 'https://vikha.local' };
  const { remove, went, seen } = makeDeleting(null, nowhere, null);
  assert.deepEqual([await remove(), went, seen.reports], [{ ok: true, last: false }, ['/'], []]);
});

void test("the server's refusal rejects for the form to say, sends nobody anywhere and reports nothing", async () => {
  const { remove, went, seen } = makeDeleting(new RequestRefusedError("Type the workspace's name, Acme, to delete it"));
  await assert.rejects(remove(), /Type the workspace's name, Acme, to delete it/u);
  assert.deepEqual([went, seen.reports], [[], []]);
});

void test('a failure of the server rejects for the form to say and is reported', async () => {
  const { remove, went, seen } = makeDeleting(new Error('HTTP 500'));
  await assert.rejects(remove(), /HTTP 500/u);
  assert.deepEqual([went, seen.reports], [[], [['HTTP 500', { action: 'delete the workspace' }]]]);
});

void test('#386 AC1: somebody in no workspace has nothing to delete: sent to the start, not asked to sign in again', async () => {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  const { ports, went, asked } = makeOpening({ person: null, ways: ['google', 'name'], names: ['Ola'], waiting });
  assert.deepEqual([await openDelete(ports, 'lumen-1'), went, asked], [null, ['/'], []]);
});

/** Acme, open, and Lumen Works, each at its own address. */
function makePlaced(): ReturnType<typeof makeTwoWorkspaceRows> {
  return makeTwoWorkspaceRows().map((row, at) => ({
    ...row,
    url: `https://${at === 0 ? 'acme' : 'lumen'}.vikha.local`,
  }));
}

void test('#709 AC1: at the copy’s own address the form opens at the address of the workspace the link names', async () => {
  const rows = makePlaced().map((row) => ({ ...row, current: row.id === 'ws-2' }));
  const { source, steps } = fakeWorkspaceSource(rows);
  const { ports, went } = makeOpening(SIGNED_IN, source);
  assert.deepEqual(
    [await openDelete(ports, 'ws-2'), steps, went],
    [null, ['open ws-2'], ['https://lumen.vikha.local/workspace/delete?workspace=ws-2']],
  );
});

void test('#709 AC2: a link that names none opens the only workspace’s form, never the one of several opened last', async () => {
  const went: unknown[] = [];
  for (const rows of [makePlaced().slice(0, 1), makePlaced()]) {
    const opening = makeOpening(SIGNED_IN, fakeWorkspaceSource(rows).source);
    went.push([await openDelete(opening.ports, null), opening.went]);
  }
  assert.deepEqual(went, [
    [null, ['https://acme.vikha.local/workspace/delete?workspace=ws-2']],
    [null, ['/']],
  ]);
});

void test('#709 AC1: at the workspace’s own address its form is shown, and the browser stays', async () => {
  const { ports, went } = makeOpening(
    SIGNED_IN,
    fakeWorkspaceSource(makePlaced()).source,
    makePageAt('acme.vikha.local'),
  );
  assert.deepEqual([(await openDelete(ports, null))?.workspace.name, went], ['Acme', []]);
});

void test('#709: opened at another workspace’s address, the page goes to the one the link names, and shows no form', async () => {
  const acme = makePageAt('acme.vikha.local');
  const { ports, went } = makeOpening(SIGNED_IN, fakeWorkspaceSource(makePlaced()).source, acme);
  assert.deepEqual(
    [await openDelete(ports, 'ws-2'), went],
    [null, ['https://lumen.vikha.local/workspace/delete?workspace=ws-2']],
  );
});

void test('#709: a link to a workspace that is none of theirs leads to the list, never to the form of the one open', async () => {
  const [acme, refusal] = [makePageAt('acme.vikha.local'), new Error('Not one of yours')];
  const seen: unknown[] = [];
  for (const { source } of [fakeWorkspaceSource(makePlaced()), fakeWorkspaceSource(makePlaced(), refusal)]) {
    const { ports, went } = makeOpening(SIGNED_IN, source, acme);
    seen.push([await openDelete(ports, 'quill-9'), went]);
  }
  const listed = [null, ['/?pick=workspace']];
  assert.deepEqual(seen, [listed, listed]);
});

void test('#709: when the workspaces cannot be read the link’s is not known: reported, the start, and no list', async () => {
  const { ports, went, seen } = makeOpening(SIGNED_IN, fakeWorkspaceSource(new Error('HTTP 502')).source);
  assert.deepEqual(
    [await openDelete(ports, 'ws-2'), went, seen.reports],
    [null, ['/'], [['HTTP 502', { action: 'read the workspaces' }]]],
  );
});

/** The session of a person signed in, at the address of Acme, which they are not in. */
const OUTSIDE_ACME: PageSession = {
  ...{ person: null, ways: ['google'], names: [] },
  outsider: { email: SIGNED_IN.person?.email ?? null, why: 'You are not in the workspace at this address' },
};

void test('#709: at the address of a workspace they are not in, the page goes to their own that the link names', async () => {
  const { source, steps } = fakeWorkspaceSource(makePlaced().slice(1));
  const { ports, went, asked } = makeOpening(OUTSIDE_ACME, source, makePageAt('acme.vikha.local'));
  assert.deepEqual(
    [await openDelete(ports, 'ws-2'), went, asked, steps],
    [null, ['https://lumen.vikha.local/workspace/delete?workspace=ws-2'], [], []],
  );
});

void test('#709: a link to a workspace not theirs, or to none, asks them to sign in there and says nothing more', async () => {
  const seen: unknown[] = [];
  for (const rows of [makePlaced().slice(1), makePlaced().slice(1), new Error('HTTP 502')]) {
    const named = ['ws-1', null, 'ws-2'][seen.length] ?? null;
    const opening = makeOpening(OUTSIDE_ACME, fakeWorkspaceSource(rows).source, makePageAt('acme.vikha.local'));
    seen.push([await openDelete(opening.ports, named), opening.went, opening.asked, opening.seen.reports.length]);
  }
  assert.deepEqual(
    seen,
    [0, 0, 1].map((reported) => [null, [], [OUTSIDE_ACME], reported]),
  );
});

void test('#709: nobody signed in is asked to sign in where they are, whatever workspaces are listed', async () => {
  const signedOut: PageSession = { person: null, ways: ['google'], names: [] };
  const { source } = fakeWorkspaceSource(makePlaced());
  const { ports, went, asked } = makeOpening(signedOut, source, makePageAt('acme.vikha.local'));
  assert.deepEqual([await openDelete(ports, 'ws-2'), went, asked], [null, [], [signedOut]]);
});
