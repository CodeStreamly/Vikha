// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a move of a connected AI client is refused for: a body that is no such change, and what changed between the
 * page's list and the move.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { AnswerAt } from '../hostBrowser.ts';
import {
  IN_ACME,
  IN_QUILLBROOK,
  letIntoBoth,
  makePlaceRow,
  makeQuillbrookRow,
  quillbrookRanOut,
  reachIn,
  rowsIn,
  standing,
  toConnections,
  type LettingIn,
} from '../lettingIn.ts';

/** Where the client stood when it was let into both. */
const WAS = [IN_ACME, IN_QUILLBROOK];

/** Ask to move the client let into both to these workspaces, with this beside them in the body. */
function moved({ browser }: LettingIn, workspaces: unknown, beside: object = {}): Promise<AnswerAt> {
  const body = { workspaces, was: WAS, ...beside };
  return toConnections(browser, { path: '/client-2/places', method: 'PUT', body });
}

/** A choice of this many workspaces, none of which there is. */
function makeChoice(length: number): unknown[] {
  return Array.from({ length }, (_, at) => ({ id: `lumen-${String(at)}`, rights: 'read' }));
}

test.each([
  ['a workspace without an id', [{ id: '', rights: 'read' }], 400],
  ['an id of 101 characters', [{ id: 'x'.repeat(101), rights: 'read' }], 400],
  ['an id of 100 characters, of no workspace', [{ id: 'x'.repeat(100), rights: 'read' }], 409],
  ['101 workspaces', makeChoice(101), 400],
  ['100 workspaces that are not there', makeChoice(100), 409],
  ['a workspace with a field nobody knows', [{ ...IN_ACME, name: 'Acme' }], 400],
])('a move to %s changes nothing', async (_, workspaces, status) => {
  const made = await letIntoBoth();
  assert.deepEqual([(await moved(made, workspaces)).status, standing(made.store).length], [status, 2]);
});

test('a move with a field nobody knows is malformed, and one that names a workspace twice is told so', async () => {
  const made = await letIntoBoth();
  const [unknown, twice] = [await moved(made, WAS, { more: 1 }), await moved(made, [IN_ACME, IN_ACME])];
  assert.deepEqual(
    [unknown.status, twice.status, JSON.stringify(twice.body).includes('A workspace is named twice')],
    [400, 400, true],
  );
});

test('AC2: a client changed while it was being moved is told as it is by then', async () => {
  const made = await letIntoBoth();
  made.store.move = async () => {
    await made.store.revokeGrant('client-2-quill-1');
    return false;
  };
  const answer = await moved(made, [IN_ACME]);
  assert.deepEqual(
    [answer.status, rowsIn(answer, 'places')],
    [409, [makePlaceRow({ rights: 'propose' }), makeQuillbrookRow()]],
  );
});

test('a client disconnected while it was being moved is not connected any more', async () => {
  const made = await letIntoBoth();
  made.store.beside = () => Promise.resolve([]);
  const { status, body } = await moved(made, [IN_ACME]);
  assert.deepEqual([status, body], [404, { error: 'This client is not connected any more' }]);
});

test('whose the clients are is asked by the live sign-ins alone, never by one that ran out', async () => {
  const { browser, store } = await quillbrookRanOut('read');
  const asked: unknown[] = [];
  store.letInBy = (people) => {
    asked.push(people);
    return Promise.resolve([]);
  };
  assert.deepEqual(reachIn(await toConnections(browser)), [{ places: undefined, elsewhere: undefined }]);
  assert.deepEqual(asked, [[{ workspace: 'workspace-1', email: nameEmail('Ola') }]]);
});
