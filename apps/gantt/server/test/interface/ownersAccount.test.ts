// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's owner signed in with the account beside their name: told who they are as by the name, and deleting the
 * workspace as its owner, the name let go with it.
 *
 * @remarks
 * Called without a socket, as the router answers. Ola entered Acme by her name; Dana's account (`access-1`) is hers.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { ownersAccount } from '../../src/domain/ownersAccount.ts';
import { withMatch } from '../../src/domain/trackerMatch.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeEntry, MemoryEnteredNames } from '../naming.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { makeOwnerSession, makePersonNamed } from '../signingIn.ts';

/** The address Ola is known by, as she entered by her name. */
const OLA = nameEmail('Ola');

/** Ola's Acme, the account beside her name and matched to Pat, the names it keeps, and a request by the account. */
async function openOlas() {
  const names = new MemoryEnteredNames();
  await names.keep('ola', { name: 'Ola', email: OLA });
  const entry = makeEntry((await openKeptCopy()).copy, names);
  const { app, memory } = await makeSignedInApp(OLA, undefined, { swapped: { entry } });
  const by = { by: OLA, comment: '', summary: 'Set up' };
  await memory.copy.edit((held) => withMatch(ownersAccount(makeEmail())(held, {}), OLA, 'pm-1'), by);
  const send = (path: string, body: string | null = null): Promise<Response> => {
    const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', Cookie: 'vikha_access=access-1' };
    const sent = { method: body === null ? 'GET' : 'POST', body };
    const length = { 'Content-Length': String(body?.length ?? 0) };
    return Promise.resolve(
      app.fetch(new Request(`http://127.0.0.1${path}`, { ...sent, headers: { ...headers, ...length } })),
    );
  };
  return { names, memory, send };
}

test('the session names the account the owner, and the person of the chart its name was matched to', async () => {
  const { send } = await openOlas();
  const [status, told] = makeOwnerSession();
  const answer = await send('/api/session');
  assert.deepEqual(
    [answer.status, await answer.json()],
    [status, { ...Object(told), names: ['Ola'], person: makePersonNamed({ member: 'pm-1' }) }],
  );
});

test('the account deletes the workspace as its owner, and the owner’s name is on the list no more', async () => {
  const { names, memory, send } = await openOlas();
  const answer = await send('/api/workspace/delete', JSON.stringify({ name: 'Acme' }));
  assert.deepEqual([answer.status, memory.copy.isEmpty(), await names.all()], [204, true, []]);
});
