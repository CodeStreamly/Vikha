// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The stream of changes open while the workspace's agent key changes (#417): its owner's page is told and reads the key
 * again, and nobody else's hears of it, whatever their rights.
 *
 * @remarks
 * The feed is told by hand, as the database tells it with every change of the key.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { keyServed, makeKeySet, MemoryAgentKeys } from '../agentKeys.ts';
import { EventReader, followedOver, halves } from '../changing.ts';
import { openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp, sendingAsDana } from '../signedIn.ts';

/** Acme's key at the server. */
const KEY = '/api/workspaces/workspace-1/agent-key';

/** The app over Acme owned by this email, Dana in it with every area to edit, and what a test reaches into. */
async function makeFollowed(owner: string) {
  const [members, { copy }] = [new MemoryMembers(), await openKeptCopy()];
  await copy.enter(owner);
  const access = { areas: { settings: 'edit', people: 'edit', money: 'edit' } } as const;
  const member = workspaceMember({ email: makeEmail(), person: 'dev-1', role: 'manager', access });
  await members.keep('workspace-1', { member, by: owner, note: '' });
  const served = keyServed(copy, new MemoryAgentKeys());
  const over = { ...(await services(folder(), new KeptReports())), ...served, workspace: copy };
  const { changes, feed } = followedOver(over);
  const made = await makeSignedInApp(owner, members, { swapped: { ...served, changes } });
  const headers = { Host: '127.0.0.1', Cookie: 'vikha_access=access-1' };
  const connect = async (): Promise<EventReader> =>
    new EventReader(await made.app.fetch(new Request('http://127.0.0.1/api/changes', { headers })));
  return { connect, feed, ask: sendingAsDana(made), keys: served.agentKeys, settings: over.settings };
}

test('a key issued while its owner’s page is open is told to it: another mark of what they see, the same access', async () => {
  const { connect, feed, ask } = await makeFollowed(makeEmail());
  const events = await connect();
  const before = halves(await events.next());
  const [status] = await ask(KEY, 'POST');
  feed.tell('workspace-1');
  const told = await events.next();
  await events.leave();
  const [access, seen] = halves(told);
  assert.deepEqual([status, told?.['event'], access === before[0], seen === before[1]], [200, 'changed', true, false]);
});

test('a key changed by its owner tells a manager with every area nothing; the next thing they hear is a setting', async () => {
  const { connect, feed, keys, settings } = await makeFollowed(makeEmail('nadia'));
  const events = await connect();
  const first = await events.next();
  await keys.add('sha:1', makeKeySet());
  feed.tell('workspace-1');
  const after = await (await connect()).next();
  await settings.keep('{"motto": "Ship it"}', null);
  feed.tell('workspace-1');
  const [next, now] = [await events.next(), await (await connect()).next()];
  feed.end();
  assert.deepEqual([after?.['id'], next?.['id']], [first?.['id'], now?.['id']]);
  assert.notEqual(next?.['id'], first?.['id']);
});
