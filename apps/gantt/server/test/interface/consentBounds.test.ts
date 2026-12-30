// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the consent window's answer is held to: its size, the length of the request it carries, and one form at a time.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { app } from '../agent.ts';
import { makeAccess } from '../access.ts';
import { authorizeQuery, authorizingApp, posted, read, toCopy } from '../authorizing.ts';
import { openCopy } from '../copying.ts';
import { makeRegistration } from '../factories.ts';

/** Allow in the copy's workspace to read, with this request. */
function makeAllowed(request = authorizeQuery()): Record<string, unknown> {
  return { request, answer: 'allow', workspaces: [{ id: 'workspace-1', rights: 'read' }] };
}

/** What the copy answers, the Acme Agent registered, and how many codes it issued. */
async function answeredTo(request: Request): Promise<[number, number]> {
  const { fetch, access, store } = await authorizingApp();
  await access.register(makeRegistration());
  return [(await fetch(request)).status, store.codes.size];
}

/** The answer as a post of this many bytes, spaces after it. */
function postedIn(bytes: number): Request {
  const body = JSON.stringify(makeAllowed()).padEnd(bytes);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(bytes) };
  return toCopy('/mcp/consent', { method: 'POST', body, headers });
}

/** The request made this long by its state. */
function requestOf(length: number): string {
  const rest = authorizeQuery({ state: '' }).length;
  return authorizeQuery({ state: 's'.repeat(length - rest) });
}

test.each([
  ['an answer of 16 KB is read', postedIn(16 * 1024), [200, 1]],
  ['one of a byte more is not', postedIn(16 * 1024 + 1), [400, 0]],
  ['a request of 4096 characters is read', posted('/mcp/consent', makeAllowed(requestOf(4096))), [200, 1]],
  ['one of a character more is not', posted('/mcp/consent', makeAllowed(requestOf(4097))), [400, 0]],
  [
    'an Allow that names one workspace and several is neither',
    posted('/mcp/consent', { ...makeAllowed(), workspace: 'workspace-1' }),
    [400, 0],
  ],
  [
    'a Cancel that names workspaces is neither',
    posted('/mcp/consent', { ...makeAllowed(), answer: 'cancel' }),
    [400, 0],
  ],
])('%s', async (_, request, expected) => {
  assert.deepEqual(await answeredTo(request), expected);
});

test('a copy without sign-in that holds no workspace offers none', async () => {
  const [{ access, tokens }, { copy }] = [makeAccess(), await openCopy()];
  await access.register(makeRegistration());
  const fetch = await app(null, { access, tokens, workspace: copy });
  const [status, body] = await read(await fetch(toCopy(`/mcp/consent?${authorizeQuery()}`)));
  assert.deepEqual(
    [status, body],
    [
      200,
      {
        client: { name: 'Acme Agent', host: 'localhost:4100' },
        person: null,
        workspaces: [],
        workspace: null,
        places: [],
      },
    ],
  );
});
