// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deleting the example over HTTP (`DELETE /api/workspace/example`): its owner gets the workspace's settings after it
 * and stays signed in; anyone else, and a workspace without an example, is refused and nothing is deleted.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeNewcomer, openCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { asDana, makeSignedInApp } from '../signedIn.ts';

/** The route. */
const EXAMPLE = '/api/workspace/example';

/** The example's workspace, owned by this person, and how Dana, signed in, asks the copy over it. */
async function exampleOf(owner: string): Promise<{
  readonly memory: MemoryCopy;
  readonly send: (method: string, path: string, cookie?: string) => Promise<readonly [number, unknown]>;
}> {
  const memory = await openCopy();
  await memory.copy.welcome(makeNewcomer({ email: owner }));
  const { app } = await makeSignedInApp(owner, memory.members, { swapped: { workspace: memory.copy } });
  const send = async (method: string, path: string, cookie = 'vikha_access=access-1') => {
    const headers = { Host: '127.0.0.1', Cookie: cookie };
    const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { method, headers }));
    return [answer.status, await answer.json()] as const;
  };
  return { memory, send };
}

test('AC5: its owner deletes the example: 200 with the settings after it, which say it holds none', async () => {
  const { memory, send } = await exampleOf(makeEmail());
  const [, before] = await send('GET', '/api/workspace');
  const [status, after] = await send('DELETE', EXAMPLE);
  const [read, again] = await send('GET', '/api/workspace');
  assert.partialDeepStrictEqual([before, after], [{ workspace: { example: true } }, { workspace: { example: false } }]);
  assert.deepEqual([status, read, again, memory.store.kept?.settings.origin], [200, 200, after, 'made']);
});

test('AC5: someone who is not its owner is refused with 403, and the example stays', async () => {
  const { memory, send } = await exampleOf(makeEmail('omar'));
  assert.deepEqual(
    [await send('DELETE', EXAMPLE), memory.store.kept?.settings.origin],
    [[403, { error: "Only the workspace's owner may delete its example" }], 'demo'],
  );
});

test('AC5: a workspace that holds no example is refused with 422', async () => {
  const send = await asDana(makeEmail());
  assert.deepEqual(await send(EXAMPLE, 'DELETE'), [422, { error: 'This workspace holds no example' }]);
});

test('AC5: with nobody signed in the example is not deleted: 401', async () => {
  const { memory, send } = await exampleOf(makeEmail());
  assert.deepEqual([(await send('DELETE', EXAMPLE, ''))[0], memory.store.kept?.settings.origin], [401, 'demo']);
});

test('AC5: on a copy without sign-in one who entered by no name is told to enter first: 401', async () => {
  const { app, memory } = await makeSignedInApp(makeEmail(), undefined, { swapped: { signIn: null } });
  const request = new Request(`http://127.0.0.1${EXAMPLE}`, { method: 'DELETE', headers: { Host: '127.0.0.1' } });
  const answer = await app.fetch(request);
  assert.deepEqual([answer.status, await answer.json(), memory.store.log], [401, { error: 'Enter first' }, []]);
});
