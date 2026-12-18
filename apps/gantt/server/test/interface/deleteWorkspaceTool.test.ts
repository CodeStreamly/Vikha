// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's `delete_workspace`: with the copy's own key, which only its owner issues, it deletes the workspace
 * named and the copy is empty; a client let in by a grant, or a wrong name, deletes nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { app, CALLED, result, tool } from '../agent.ts';
import { allowedOver, authorizingApp, callWith, exchangeFields, readCall, tokenRequest } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';

test("the copy's key deletes the workspace by its name, and the copy is empty", async () => {
  const { copy, store } = await openKeptCopy();
  const answer = await tool(await app(undefined, { workspace: copy }), 'delete_workspace', { name: 'Acme' });
  assert.deepEqual([answer, copy.isEmpty(), store.wipes], ['{"deleted":"Acme"}', true, 1]);
});

test('another name is refused with the reason, and nothing is deleted', async () => {
  const { copy } = await openKeptCopy();
  const called = CALLED.parse(
    await result(await app(undefined, { workspace: copy }), 'tools/call', {
      name: 'delete_workspace',
      arguments: { name: 'Lumen Works' },
    }),
  );
  assert.deepEqual(
    [called.content, copy.isEmpty()],
    [[{ type: 'text', text: "Type the workspace's name, Acme, to delete it" }], false],
  );
});

test('a client let in by a grant, even one that may propose, may not delete the workspace', async () => {
  const { fetch } = await authorizingApp();
  await allowedOver(fetch, 'propose');
  await fetch(tokenRequest(exchangeFields()));
  const [status, answer] = await readCall(await fetch(callWith('secret-2', 'delete_workspace', { name: 'Acme' })));
  assert.deepEqual(
    [status, answer],
    [
      200,
      {
        jsonrpc: '2.0',
        id: 1,
        result: {
          content: [{ type: 'text', text: "Only the copy's owner may do this: connect with the copy's agent key" }],
          isError: true,
        },
      },
    ],
  );
});
