// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tokens of a client let into two workspaces: one token works in both with the rights of each, is renewed for those it
 * still works in, and ends in both when it is sent again.
 *
 * @remarks
 * The counting secrets make the code `secret-1`, the access token `secret-2` and the refresh token `secret-3`; the grants
 * are `client-2` and `client-2-quill-1`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeAccess, makeCodePlace, refreshing, refusedAs } from '../access.ts';
import { makeAuthorizationAsk, makeRegistration, makeTokenAsk, RESOURCE } from '../factories.ts';

/** The client let into the first workspace to read and into Quillbrook to propose, its code exchanged. */
async function inTwo(): Promise<ReturnType<typeof makeAccess>> {
  const made = makeAccess();
  await made.access.register(makeRegistration());
  const places = [makeCodePlace(), makeCodePlace({ workspace: 'quill-1', rights: 'propose' })];
  await made.access.allow(await made.access.check(makeAuthorizationAsk(), RESOURCE), places);
  await made.tokens.exchange(makeTokenAsk());
  return made;
}

test('AC2: one access token carries each workspace’s own rights, its scope the widest of them', async () => {
  const { tokens } = await inTwo();
  const verified = await tokens.verify('secret-2', RESOURCE);
  const refreshed = await tokens.refresh(refreshing('secret-3'));
  assert.deepEqual(
    [verified?.rights, verified?.grants.map(({ rights }) => rights), refreshed.scope],
    ['propose', ['read', 'propose'], 'read propose'],
  );
});

test('AC2: the scope told is the widest whichever workspace has it', async () => {
  const { access, tokens } = makeAccess();
  await access.register(makeRegistration());
  const places = [makeCodePlace({ rights: 'propose' }), makeCodePlace({ workspace: 'quill-1' })];
  await access.allow(await access.check(makeAuthorizationAsk(), RESOURCE), places);
  assert.equal((await tokens.exchange(makeTokenAsk())).scope, 'read propose');
});

test('AC6: a client disconnected in one workspace renews its tokens for the other alone, with the rights it has there', async () => {
  const { tokens, store } = await inTwo();
  await store.revokeGrant('client-2-quill-1');
  const { access, scope } = await tokens.refresh(refreshing('secret-3'));
  const verified = await tokens.verify(access, RESOURCE);
  assert.deepEqual([scope, verified?.grants.map(({ workspace }) => workspace)], ['read', ['workspace-1']]);
});

test('a used refresh token sent again ends the connection in every workspace', async () => {
  const { tokens, store } = await inTwo();
  await tokens.refresh(refreshing('secret-3'));
  const refused = await refusedAs(tokens.refresh(refreshing('secret-3')));
  assert.deepEqual(
    [refused[0], [...store.grants.values()].map(({ isRevoked }) => isRevoked)],
    ['invalid_grant', [true, true]],
  );
});

test('a used refresh token sent again ends the connection after its own time ran out too', async () => {
  const { tokens, store, moment } = await inTwo();
  moment.at += 86_400;
  await tokens.refresh(refreshing('secret-3'));
  moment.at = store.tokens.get('sha:secret-3')?.expiresAt ?? 0;
  const [, why] = await refusedAs(tokens.refresh(refreshing('secret-3')));
  assert.deepEqual([why, (await store.ofClient('client-1')).length], ['The refresh token was used or revoked', 0]);
});

test('a client that works in no workspace any more is given no new token', async () => {
  const { tokens, store } = await inTwo();
  await store.revokeGrant('client-2');
  await store.revokeGrant('client-2-quill-1');
  const refused = await refusedAs(tokens.refresh(refreshing('secret-3')));
  assert.deepEqual([refused[0], await tokens.verify('secret-2', RESOURCE)], ['invalid_grant', null]);
});
