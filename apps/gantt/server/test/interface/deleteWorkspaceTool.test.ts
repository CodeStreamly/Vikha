// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's `delete_workspace` deletes nothing, whoever calls: the owner does it on the copy's page
 * (`agentAsks.test.ts`); a client let in by a grant is refused the tool outright, and one let in to read only is
 * refused `start_update`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, CALLED, tool } from '../agent.ts';
import { allowedOver, authorizingApp, callWith, exchangeFields, readCall, tokenRequest } from '../authorizing.ts';
import { openCopy, openKeptCopy } from '../copying.ts';

test("an agent never deletes the workspace, even with the workspace's key and its name", async () => {
  const { copy, store } = await openKeptCopy();
  const answer = await tool(await app(undefined, { workspace: copy }), 'delete_workspace', { name: 'Acme' });
  assert.deepEqual(
    [answer, copy.isEmpty(), store.wipes],
    [
      `Nothing was deleted here. The owner deletes the workspace "Acme" on the copy's page by typing its name: ` +
        'http://127.0.0.1/workspace/delete?workspace=workspace-1',
      false,
      0,
    ],
  );
});

test('an agent asking to delete a workspace already deleted is told there is none, and gets no link', async () => {
  const { copy } = await openCopy();
  assert.equal(
    await tool(await app(undefined, { workspace: copy }), 'delete_workspace'),
    'There is no workspace to delete: it was deleted already.',
  );
});

/** A tool's answer to a client let in by a grant of these rights: the status, its text and whether it is an error. */
async function calledOver(
  rights: 'read' | 'propose',
  name: string,
  args: Readonly<Record<string, unknown>>,
): Promise<[number, string | undefined, boolean]> {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, rights);
  await fetch(tokenRequest(exchangeFields()));
  const [status, answer] = await readCall(await fetch(callWith('secret-2', name, args)));
  const { result } = z.object({ result: CALLED.extend({ isError: z.boolean() }) }).parse(answer);
  return [status, result.content[0]?.text, result.isError];
}

test('a client let in by a grant, even one that may propose, may not delete the workspace', async () => {
  assert.deepEqual(await calledOver('propose', 'delete_workspace', { name: 'Acme' }), [
    200,
    "Only the workspace's owner may do this: connect with the workspace's agent key",
    true,
  ]);
});

test('a client let in to read only may not ask for an update', async () => {
  assert.deepEqual(await calledOver('read', 'start_update', { version: '1.5.0' }), [
    200,
    'This client may only read: the person who connected it can let it propose changes in Settings → Connections',
    true,
  ]);
});
