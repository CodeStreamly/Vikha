// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * An AI client let into several workspaces at once on the consent window: the rows it is told, the choice taken whole or
 * not at all, each workspace with its own rights and person, and a second consent that replaces the first.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail, makeGrantPerson } from '../factories.ts';
import { ACME, HOME, QUILLBROOK } from '../hostBrowser.ts';
import {
  IN_ACME,
  givenIn,
  IN_QUILLBROOK,
  letIntoBoth,
  lettingIn,
  makeOmar,
  makePlaceRow,
  makeQuillbrook,
  makeQuillbrookRow,
  makeUnaddressedRow,
  quillbrookRanOut,
  ranOut,
  reachIn,
  rowsIn,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';
import { makeMembership } from '../switching.ts';

/** Lumen Works as a browser kept it, whose sign-in ran out. */
const LUMEN = { id: 'lumen-1', name: 'Lumen Works' };

/** The row of Lumen Works, whose sign-in ran out. */
function makeLumenRow(): Record<string, unknown> {
  return makeUnaddressedRow({ ...LUMEN, email: 'dana@acme.example', person: null, role: null, expired: true });
}

test('AC1: the window is told every workspace this browser entered, with who is entered there, the role and whether it ran out', async () => {
  const { browser, window } = await lettingIn({
    Ola: [makeMembership({ id: 'workspace-1' })],
    Omar: [makeQuillbrook({ role: 'manager', logo: 'data:image/png;base64,AA' })],
  });
  ranOut(browser, LUMEN);
  assert.deepEqual(rowsIn(await window(), 'places'), [
    makeLumenRow(),
    makeQuillbrookRow({ person: 'Omar', role: 'manager', logo: 'data:image/png;base64,AA' }),
    makePlaceRow(),
  ]);
});

test('AC2: the client is let into each workspace chosen with its own rights, for the person entered there', async () => {
  const { allow, exchange, store } = await lettingIn({
    Ola: [makeMembership({ id: 'workspace-1' })],
    Omar: [makeQuillbrook()],
  });
  const { status } = await allow([IN_ACME, IN_QUILLBROOK]);
  const before = standing(store);
  assert.deepEqual(
    [status, before, await exchange(), standing(store)],
    [200, [], 200, ['quill-1 read Omar', 'workspace-1 propose Ola']],
  );
});

test('AC2: a person who left one workspace since the window was shown lets the client into none', async () => {
  const { workspaces, allow, store } = await lettingIn();
  workspaces.memberships.forEach((theirs) => theirs.splice(1));
  const answer = await allow([IN_ACME, IN_QUILLBROOK]);
  assert.deepEqual(answer.body, {
    error: 'The workspaces changed since they were shown: look at them and choose again',
    kind: 'changed',
    workspaces: [makePlaceRow()],
    redirect: null,
  });
  assert.deepEqual([answer.status, store.codes.size], [409, 0]);
});

test('AC2: a workspace whose sign-in ran out is given to no client, and its row says so', async () => {
  const { browser, allow, store } = await lettingIn();
  ranOut(browser, LUMEN);
  const answer = await allow([IN_ACME, { id: LUMEN.id, rights: 'read' }]);
  assert.deepEqual(
    [answer.status, rowsIn(answer, 'workspaces'), store.codes.size],
    [409, [makeLumenRow(), makePlaceRow(), makeQuillbrookRow()], 0],
  );
});

test('AC2: a person whose role in a workspace is client lets no client into it, and its row says why', async () => {
  const { allow, store } = await lettingIn({
    Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook({ role: 'client' })],
  });
  const answer = await allow([IN_QUILLBROOK]);
  assert.deepEqual(
    [answer.status, rowsIn(answer, 'workspaces'), store.codes.size],
    [409, [makePlaceRow(), makeQuillbrookRow({ role: 'client', off: 'role' })], 0],
  );
});

test.each([
  ['no workspace', []],
  ['a workspace twice', [IN_ACME, { id: 'workspace-1', rights: 'read' } as const]],
])('AC2: a choice of %s is malformed and lets the client in nowhere', async (_, chosen) => {
  const { allow, store } = await lettingIn();
  assert.deepEqual([(await allow(chosen)).status, store.codes.size], [400, 0]);
});

test('AC5: signing in again shows what the client may do in each workspace now', async () => {
  const { window } = await letIntoBoth();
  assert.deepEqual(rowsIn(await window(), 'places'), [
    makePlaceRow({ rights: 'propose' }),
    makeQuillbrookRow({ rights: 'read' }),
  ]);
});

test('AC5: a second consent disconnects the workspace not chosen once its code is exchanged, not before', async () => {
  const { allow, exchange, foundWith, store } = await letIntoBoth();
  await allow([{ id: 'quill-1', rights: 'propose' }]);
  const before = await foundWith();
  await exchange('secret-4');
  assert.deepEqual(
    [before, standing(store), await foundWith(), await foundWith('secret-5')],
    [['acme', 'quillbrook'], ['quill-1 propose Ola'], 401, ['quillbrook']],
  );
});

test('AC5: a workspace whose sign-in ran out is not told to be connected by a client no live sign-in of the browser let in', async () => {
  const { browser, window, store, allow, exchange } = await lettingIn();
  await allow([IN_ACME]);
  await exchange();
  store.grants.forEach((grant) => Object.assign(grant, { workspace: 'lumen-1', person: makeGrantPerson() }));
  ranOut(browser, LUMEN);
  assert.deepEqual(rowsIn(await window(), 'places'), [makeLumenRow(), makePlaceRow(), makeQuillbrookRow()]);
});

test('AC5: a workspace whose sign-in ran out tells what the client may do there, and not chosen it is left', async () => {
  const { window, allow, exchange, store } = await quillbrookRanOut('read');
  const [row] = z.array(z.unknown()).parse(rowsIn(await window(), 'places'));
  await allow([IN_ACME]);
  await exchange('secret-4');
  const quillbrook = { id: 'quill-1', name: 'Quillbrook' };
  const expired = { email: makeEmail(), person: null, role: null, expired: true };
  assert.deepEqual(
    [row, standing(store)],
    [makeUnaddressedRow({ ...quillbrook, ...expired, rights: 'read' }), ['workspace-1 propose Ola']],
  );
});

/** What Settings → Connections says of the client's other workspaces, and the client's grants once it is let go everywhere. */
async function letGo({ browser, store }: LettingIn): Promise<[elsewhere: unknown, left: string[]]> {
  const [told] = z.array(z.object({ elsewhere: z.unknown() })).parse(reachIn(await toConnections(browser)));
  await toConnections(browser, { path: '/client-3/everywhere', method: 'DELETE' });
  return [told?.elsewhere, standing(store)];
}

test('AC5: where the window did not show the client it goes on, by its new tokens and as one with the rest', async () => {
  const made = await letIntoBoth({ Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook()] });
  made.workspaces.memberships.forEach((theirs) => theirs.splice(1));
  await made.allow([{ id: 'workspace-1', rights: 'read' }]);
  await made.exchange('secret-4');
  assert.deepEqual(
    [standing(made.store), await made.foundWith(), await letGo(made)],
    [['workspace-1 read Ola', 'quill-1 read Ola'], 401, [true, []]],
  );
});

test('AC5: where somebody else let the client in it stays as they let it in, apart from what this person gives', async () => {
  const made = await letIntoBoth();
  givenIn(made.store, 'quill-1', makeOmar());
  await made.allow([{ id: 'workspace-1', rights: 'read' }]);
  await made.exchange('secret-4');
  assert.deepEqual(
    [standing(made.store), await letGo(made)],
    [
      ['quill-1 read Omar', 'workspace-1 read Ola'],
      [undefined, ['quill-1 read Omar']],
    ],
  );
});

test.each([
  ['the rights it has', 'propose', 'propose', 200],
  ['fewer', 'propose', 'read', 200],
  ['more', 'read', 'propose', 409],
] as const)(
  'AC5: one whose role there is client keeps a client in the workspace with %s: %s to %s, answered %i',
  async (...of) => {
    const [, had, rights, status] = of;
    const { allow, store, workspaces } = await letIntoBoth({
      Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook()],
    });
    await store.setRights('client-2-quill-1', had);
    workspaces.memberships.forEach((theirs) => theirs.splice(1, 1, makeQuillbrook({ role: 'client' })));
    assert.equal((await allow([IN_ACME, { id: 'quill-1', rights }])).status, status);
  },
);

test('AC7: a workspace joined since is not opened to a client let in before', async () => {
  const { workspaces, foundWith, window, allow, exchange } = await lettingIn({
    Ola: [makeMembership({ id: 'workspace-1' })],
  });
  await allow([IN_ACME]);
  await exchange();
  workspaces.memberships.forEach((theirs, email) => {
    if (email.startsWith('ola-')) theirs.push(makeQuillbrook());
  });
  assert.deepEqual(
    [await foundWith(), rowsIn(await window(), 'places')],
    [['acme'], [makePlaceRow({ rights: 'propose' }), makeQuillbrookRow()]],
  );
});

test('at a workspace’s own address that one alone is offered and taken', async () => {
  const { window, allow, store } = await lettingIn();
  const offered = rowsIn(await window(QUILLBROOK), 'places');
  const other = await allow([IN_ACME], QUILLBROOK);
  const own = await allow([IN_QUILLBROOK], QUILLBROOK);
  assert.deepEqual([offered, other.status, own.status, store.codes.size], [[makeQuillbrookRow()], 409, 200, 1]);
});

test('AC3: a client in several workspaces finds at a workspace’s own address none: its tokens are of the copy’s', async () => {
  const { foundWith } = await letIntoBoth();
  assert.deepEqual(
    [await foundWith('secret-2', HOME), await foundWith('secret-2', ACME)],
    [['acme', 'quillbrook'], 401],
  );
});
