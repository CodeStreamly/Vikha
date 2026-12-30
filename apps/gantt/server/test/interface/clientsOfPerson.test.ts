// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections as the person's own: every client they let in to a workspace their browser knows stands there,
 * whichever workspace is served, and is moved and ended from there; one connected at a workspace's own address stands in
 * that workspace alone.
 *
 * @remarks
 * Ola's client is the connection `client-2`: its grant in Acme has that id, in Quillbrook `client-2-quill-1`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { ACME, QUILLBROOK, type AnswerAt } from '../hostBrowser.ts';
import {
  givenIn,
  IN_ACME,
  IN_QUILLBROOK,
  letIntoBoth,
  lettingIn,
  makeOmar,
  makePlaceRow,
  makeQuillbrookRow,
  quillbrookRanOut,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';

/** What a client's row says of its connection. */
const ROW = z
  .object({ id: z.string(), key: z.string().optional(), rights: z.string() })
  .extend({ places: z.unknown().optional(), elsewhere: z.boolean().optional(), alone: z.boolean().optional() });

/** When a client was connected and last used, as its row says. */
const TIMES = z.object({ connectedAt: z.string(), lastUsedAt: z.string().nullable() });

/** The clients the answer lists, read so. */
function listedAs<T>({ body }: AnswerAt, row: z.ZodType<T>): T[] {
  return z.object({ clients: z.array(row) }).parse(body).clients;
}

/** Ola's client taken out of Acme, whose Settings are open. */
async function takenOut(): Promise<LettingIn & { readonly answer: AnswerAt }> {
  const made = await letIntoBoth();
  const body = { workspaces: [IN_QUILLBROOK], was: [IN_ACME, IN_QUILLBROOK] };
  return { ...made, answer: await toConnections(made.browser, { path: '/client-2/places', method: 'PUT', body }) };
}

/** The client let in at Acme's own address. */
async function letInAtAcme(): Promise<LettingIn> {
  const made = await lettingIn();
  await made.allow([IN_ACME], ACME);
  await made.exchange('secret-1', ACME);
  return made;
}

test('AC6: a client taken out of the open workspace stays in the list with the others it works in, by the same key', async () => {
  const { browser, answer } = await takenOut();
  const row = { id: 'client-2-quill-1', key: 'client-2', rights: 'read' };
  const listed = [{ ...row, places: [makePlaceRow(), makeQuillbrookRow({ rights: 'read' })] }];
  assert.deepEqual([listedAs(answer, ROW), listedAs(await toConnections(browser), ROW)], [listed, listed]);
});

test('AC5: a client in the open workspace has the key of its connection beside its grant there', async () => {
  const { browser } = await letIntoBoth();
  const read = async (origin: string): Promise<unknown> =>
    listedAs(await toConnections(browser, { origin }), ROW).map(({ id, key }) => [id, key]);
  assert.deepEqual(
    [await read(ACME), await read(QUILLBROOK)],
    [[['client-2', 'client-2']], [['client-2-quill-1', 'client-2']]],
  );
});

test('AC5: a client taken out of the open workspace is added to it again from there', async () => {
  const { browser, store } = await takenOut();
  const body = { workspaces: [IN_ACME, IN_QUILLBROOK], was: [IN_QUILLBROOK] };
  const { status } = await toConnections(browser, { path: '/client-2-quill-1/places', method: 'PUT', body });
  assert.deepEqual([status, standing(store).sort()], [200, ['quill-1 read Ola', 'workspace-1 propose Ola']]);
});

test('AC6: a client that does not work in the open workspace is ended everywhere from there', async () => {
  const { browser, store } = await takenOut();
  const answer = await toConnections(browser, { path: '/client-2-quill-1/everywhere', method: 'DELETE' });
  assert.deepEqual([answer.status, listedAs(answer, ROW), standing(store)], [200, [], []]);
});

test('AC6: rights given and an end in the open workspace alone do not reach a client that is not in it', async () => {
  const { browser, store } = await takenOut();
  const [path, body] = ['/client-2-quill-1', { rights: 'propose' }];
  const answers = [
    await toConnections(browser, { path, method: 'PUT', body }),
    await toConnections(browser, { path, method: 'DELETE' }),
  ];
  assert.deepEqual([answers.map(({ status }) => status), standing(store)], [[404, 404], ['quill-1 read Ola']]);
});

/** What is answered to a move and an end of the client by its grant in Quillbrook. */
async function actedOn({ browser }: LettingIn): Promise<number[]> {
  const [path, body] = ['/client-2-quill-1', { workspaces: [], was: [IN_QUILLBROOK] }];
  const answers = [
    await toConnections(browser, { path: `${path}/places`, method: 'PUT', body }),
    await toConnections(browser, { path: `${path}/everywhere`, method: 'DELETE' }),
  ];
  return answers.map(({ status }) => status);
}

test('a sign-in that ran out proves no client: one that works only there is not listed, nor moved, nor ended', async () => {
  const made = await quillbrookRanOut('read');
  await made.store.revokeGrant('client-2');
  const listed = listedAs(await toConnections(made.browser), ROW);
  assert.deepEqual([listed, await actedOn(made), standing(made.store)], [[], [404, 404], ['quill-1 read Dana']]);
});

test('a client somebody else let in to another workspace is not listed, nor moved, nor ended', async () => {
  const made = await takenOut();
  givenIn(made.store, 'quill-1', makeOmar());
  const listed = listedAs(await toConnections(made.browser), ROW);
  assert.deepEqual([listed, await actedOn(made), standing(made.store)], [[], [404, 404], ['quill-1 read Omar']]);
});

/** Give the client's grant in each workspace its times: Quillbrook's connected first and used last. */
function timed(store: LettingIn['store']): void {
  Object.assign(store.grants.get('client-2') ?? {}, { connectedAt: 1_800_000_600, lastUsedAt: 1_800_001_000 });
  Object.assign(store.grants.get('client-2-quill-1') ?? {}, { connectedAt: 1_800_000_000, lastUsedAt: 1_800_002_000 });
}

test('AC5: a client is first connected and last used over all its workspaces; the times of one unknown here are not told', async () => {
  const [made, hidden] = [await letIntoBoth(), await letIntoBoth()];
  timed(made.store);
  timed(hidden.store);
  givenIn(hidden.store, 'quill-1', makeOmar());
  assert.deepEqual(
    [...listedAs(await toConnections(made.browser), TIMES), ...listedAs(await toConnections(hidden.browser), TIMES)],
    [
      { connectedAt: '2027-01-15T08:00:00.000Z', lastUsedAt: '2027-01-15T08:33:20.000Z' },
      { connectedAt: '2027-01-15T08:10:00.000Z', lastUsedAt: '2027-01-15T08:16:40.000Z' },
    ],
  );
});

test('AC5: a client of the open workspace that was used before it was added there is last used then', async () => {
  const { browser, store } = await letIntoBoth();
  Object.assign(store.grants.get('client-2-quill-1') ?? {}, { lastUsedAt: 1_800_002_000 });
  assert.deepEqual(
    listedAs(await toConnections(browser), TIMES).map(({ lastUsedAt }) => lastUsedAt),
    ['2027-01-15T08:33:20.000Z'],
  );
});

test('AC5: a client connected at a workspace’s own address is said to work there alone, and is listed nowhere else', async () => {
  const { browser } = await letInAtAcme();
  assert.deepEqual(
    [listedAs(await toConnections(browser), ROW), listedAs(await toConnections(browser, { origin: QUILLBROOK }), ROW)],
    [[{ id: 'client-2', rights: 'propose', alone: true }], []],
  );
});

test('AC5: an owner is told so of somebody else’s client as well', async () => {
  const { browser, store } = await letInAtAcme();
  givenIn(store, 'workspace-1', makeOmar());
  assert.deepEqual(listedAs(await toConnections(browser), ROW), [{ id: 'client-2', rights: 'propose', alone: true }]);
});

test('AC3: a client connected at a workspace’s own address is added to no other, and is ended by its person', async () => {
  const made = await letInAtAcme();
  const body = { workspaces: [IN_ACME, IN_QUILLBROOK], was: [IN_ACME] };
  const added = await toConnections(made.browser, { path: '/client-2/places', method: 'PUT', body });
  const stood = [standing(made.store), await made.foundWith('secret-2', ACME)];
  const ended = await toConnections(made.browser, { path: '/client-2/everywhere', method: 'DELETE' });
  const error = 'This client is connected at the address of one workspace and works there alone';
  assert.deepEqual([added.status, added.body, stood], [403, { error }, [['workspace-1 propose Ola'], ['acme']]]);
  assert.deepEqual([ended.status, standing(made.store)], [200, []]);
});
