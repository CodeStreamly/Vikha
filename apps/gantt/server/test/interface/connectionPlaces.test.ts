// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A connected AI client's other workspaces in Settings → Connections: told only to the person who let it in, moved as a
 * whole or not at all, ended everywhere, and left alone by a change in one workspace.
 *
 * @remarks
 * Acme's settings are asked at its address, where Ola is the owner; the client's grant there is `client-2`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { AnswerAt } from '../hostBrowser.ts';
import {
  givenIn,
  IN_ACME,
  IN_QUILLBROOK,
  letIntoBoth,
  lettingIn,
  makeOmar,
  makePlaceRow,
  makeQuillbrook,
  makeQuillbrookRow,
  quillbrookRanOut,
  reachIn,
  rowsIn,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';
import { makeMembership } from '../switching.ts';

/** What Acme's and Quillbrook's rows say of the client let into both. */
const BOTH = [makePlaceRow({ rights: 'propose' }), makeQuillbrookRow({ rights: 'read' })];

/** Where the client stood when it was let into both. */
const WAS = [IN_ACME, IN_QUILLBROOK];

/** Move the client of this grant from where the page showed it to these workspaces. */
function moved({ browser }: LettingIn, body: unknown, grant = 'client-2'): Promise<AnswerAt> {
  return toConnections(browser, { path: `/${grant}/places`, method: 'PUT', body });
}

test('AC6: the person who let the client in is told where else it works', async () => {
  const { browser } = await letIntoBoth();
  assert.deepEqual(reachIn(await toConnections(browser)), [{ places: BOTH, elsewhere: undefined }]);
});

test('AC6: a workspace this browser does not show the client in is told as elsewhere, by no name and no number', async () => {
  const made = await letIntoBoth();
  givenIn(made.store, 'quill-1', makeOmar());
  assert.deepEqual(reachIn(await toConnections(made.browser)), [
    { places: [makePlaceRow({ rights: 'propose' }), makeQuillbrookRow()], elsewhere: true },
  ]);
});

test('AC6: an owner is told nothing of the other workspaces of a client somebody else let in', async () => {
  const { browser, store } = await letIntoBoth();
  store.grants.forEach((grant) => Object.assign(grant, { person: makeOmar() }));
  assert.deepEqual(reachIn(await toConnections(browser)), [{ places: undefined, elsewhere: undefined }]);
});

test('AC6: disconnected in one workspace’s Settings, the client goes on in the other with the token it has', async () => {
  const { browser, foundWith, store } = await letIntoBoth();
  await toConnections(browser, { path: '/client-2', method: 'DELETE' });
  assert.deepEqual([standing(store), await foundWith()], [['quill-1 read Ola'], ['quillbrook']]);
});

test('AC6: other rights in one workspace’s Settings leave the other’s as they are', async () => {
  const { browser, store } = await letIntoBoth();
  await toConnections(browser, { path: '/client-2', method: 'PUT', body: { rights: 'read' } });
  assert.deepEqual(standing(store), ['workspace-1 read Ola', 'quill-1 read Ola']);
});

test('AC6: another workspace’s grant is no client of this one’s', async () => {
  const { browser, store } = await letIntoBoth();
  const answer = await toConnections(browser, { path: '/client-2-quill-1', method: 'DELETE' });
  assert.deepEqual([answer.status, standing(store).length], [404, 2]);
});

test('AC5: a workspace is added to a connected client, which works there with the token it has', async () => {
  const made = await lettingIn();
  await made.allow([IN_ACME]);
  await made.exchange();
  const answer = await moved(made, { workspaces: [IN_ACME, IN_QUILLBROOK], was: [IN_ACME] });
  assert.deepEqual(
    [answer.status, reachIn(answer), await made.foundWith()],
    [200, [{ places: BOTH, elsewhere: undefined }], ['acme', 'quillbrook']],
  );
});

test('AC5: a client is moved to another set of workspaces and rights at once, and answered as listed after', async () => {
  const made = await letIntoBoth();
  const answer = await moved(made, { workspaces: [{ id: 'quill-1', rights: 'propose' }], was: WAS });
  assert.deepEqual(
    [answer.status, reachIn(answer), standing(made.store)],
    [
      200,
      [{ places: [makePlaceRow(), makeQuillbrookRow({ rights: 'propose' })], elsewhere: undefined }],
      ['quill-1 propose Ola'],
    ],
  );
});

test('AC2: a client that stands elsewhere than the page showed is left as it is, with the rows as they are', async () => {
  const made = await letIntoBoth();
  const answer = await moved(made, { workspaces: [IN_ACME], was: [IN_ACME] });
  assert.deepEqual(answer.body, {
    error: 'The workspaces changed since they were shown: look at them and choose again',
    kind: 'changed',
    places: BOTH,
  });
  assert.deepEqual([answer.status, standing(made.store)], [409, ['workspace-1 propose Ola', 'quill-1 read Ola']]);
});

test('AC2: a workspace the person is not in is added to no client', async () => {
  const made = await letIntoBoth();
  const answer = await moved(made, { workspaces: [...WAS, { id: 'lumen-1', rights: 'read' }], was: WAS });
  assert.deepEqual([answer.status, rowsIn(answer, 'places')], [409, BOTH]);
});

test('AC6: taken out of the last workspace known here, a client goes on elsewhere and is listed no more', async () => {
  const made = await letIntoBoth();
  givenIn(made.store, 'quill-1', makeOmar());
  const answer = await moved(made, { workspaces: [], was: [IN_ACME] });
  assert.deepEqual([answer.status, reachIn(answer), standing(made.store)], [200, [], ['quill-1 read Omar']]);
});

test('AC6: taken out of the last workspace it works in, a client is ended', async () => {
  const made = await letIntoBoth();
  const answer = await moved(made, { workspaces: [], was: WAS });
  assert.deepEqual([reachIn(answer), standing(made.store), await made.foundWith()], [[], [], 401]);
});

test('what is elsewhere stays when the rest is moved', async () => {
  const made = await letIntoBoth();
  givenIn(made.store, 'quill-1', makeOmar());
  const answer = await moved(made, { workspaces: [{ id: 'workspace-1', rights: 'read' }], was: [IN_ACME] });
  assert.deepEqual([answer.status, standing(made.store)], [200, ['workspace-1 read Ola', 'quill-1 read Omar']]);
});

test.each([
  ['taken out', 'propose', [IN_ACME], 200],
  ['given fewer rights', 'propose', [IN_ACME, IN_QUILLBROOK], 200],
  ['left as it is', 'read', [IN_ACME, IN_QUILLBROOK], 200],
  ['left as it is', 'propose', [IN_ACME, { id: 'quill-1', rights: 'propose' }], 200],
  ['given more rights', 'read', [IN_ACME, { id: 'quill-1', rights: 'propose' }], 409],
] as const)('a workspace whose sign-in ran out is %s, from %s', async (_, had, workspaces, status) => {
  const made = await quillbrookRanOut(had);
  const answer = await moved(made, { workspaces, was: [IN_ACME, { id: 'quill-1', rights: had }] });
  assert.equal(answer.status, status);
});

test('a workspace whose sign-in ran out is added to no client', async () => {
  const made = await quillbrookRanOut('read');
  await made.store.revokeGrant('client-2-quill-1');
  const answer = await moved(made, { workspaces: WAS, was: [IN_ACME] });
  assert.deepEqual([answer.status, standing(made.store)], [409, ['workspace-1 propose Ola']]);
});

test.each([
  ['read', 'propose', 409],
  ['propose', 'read', 200],
] as const)('one whose role there is client moves a client from %s to %s: answered %i', async (had, rights, status) => {
  const made = await letIntoBoth({ Ola: [makeMembership({ id: 'workspace-1' }), makeQuillbrook()] });
  await made.store.setRights('client-2-quill-1', had);
  made.workspaces.memberships.forEach((theirs) => theirs.splice(1, 1, makeQuillbrook({ role: 'client' })));
  const answer = await moved(made, {
    workspaces: [IN_ACME, { id: 'quill-1', rights }],
    was: [IN_ACME, { id: 'quill-1', rights: had }],
  });
  assert.equal(answer.status, status);
});

test('a move without where the page showed the client, or with a workspace twice, is malformed', async () => {
  const made = await letIntoBoth();
  const answers = [
    await moved(made, { workspaces: [IN_ACME] }),
    await moved(made, { workspaces: [IN_ACME, IN_ACME], was: WAS }),
  ];
  assert.deepEqual([answers.map(({ status }) => status), standing(made.store).length], [[400, 400], 2]);
});

test('ended everywhere, the client is refused in every workspace', async () => {
  const made = await letIntoBoth();
  givenIn(made.store, 'quill-1', makeOmar());
  const answer = await toConnections(made.browser, { path: '/client-2/everywhere', method: 'DELETE' });
  assert.deepEqual([answer.status, reachIn(answer), standing(made.store), await made.foundWith()], [200, [], [], 401]);
});

test('a client somebody else let in is moved and ended everywhere by nobody but them, and one unknown by nobody', async () => {
  const made = await letIntoBoth();
  made.store.grants.forEach((grant) => Object.assign(grant, { person: makeOmar() }));
  const answers = [
    await moved(made, { workspaces: [], was: [] }),
    await toConnections(made.browser, { path: '/client-2/everywhere', method: 'DELETE' }),
    await moved(made, { workspaces: [], was: [] }, 'client-9'),
    await toConnections(made.browser, { path: '/client-9/everywhere', method: 'DELETE' }),
  ];
  const theirs = { error: 'Only the person who let this client in changes where else it works' };
  const gone = { error: 'This client is not connected any more' };
  assert.deepEqual(
    [answers.map(({ status, body }) => [status, body]), standing(made.store).length],
    [
      [
        [403, theirs],
        [403, theirs],
        [404, gone],
        [404, gone],
      ],
      2,
    ],
  );
});

test('AC6: a call of a client in several workspaces that names none is counted nowhere', async () => {
  const { store, foundWith } = await letIntoBoth();
  await foundWith();
  assert.deepEqual(
    [...store.grants.values()].map(({ lastUsedAt }) => lastUsedAt),
    [null, null],
  );
});

test('a client ended by somebody while it is being moved is answered as not connected any more', async () => {
  const made = await letIntoBoth();
  made.store.move = async () => {
    await Promise.all(['client-2', 'client-2-quill-1'].map((grant) => made.store.revokeGrant(grant)));
    return false;
  };
  const answer = await moved(made, { workspaces: [IN_ACME], was: WAS });
  assert.deepEqual([answer.status, answer.body], [404, { error: 'This client is not connected any more' }]);
});

test('a client that is somebody else’s by the time it is to be moved is told to be theirs', async () => {
  const made = await letIntoBoth();
  made.store.move = () => {
    for (const workspace of ['workspace-1', 'quill-1']) givenIn(made.store, workspace, makeOmar());
    return Promise.resolve(false);
  };
  const { status } = await moved(made, { workspaces: [IN_ACME], was: WAS });
  assert.deepEqual([status, standing(made.store).length], [403, 2]);
});
