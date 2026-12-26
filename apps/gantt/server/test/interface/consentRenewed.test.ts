// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The consent window opened by an account whose session has run out: renewed once on the way in, it is the sign-in the
 * client is let in by.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import { CountingSecrets, makeAccess } from '../access.ts';
import { authorizeQuery } from '../authorizing.ts';
import { openKeptCopy } from '../copying.ts';
import { CALLBACK, makeEmail } from '../factories.ts';
import { makeSession, MemoryIdentities } from '../signingIn.ts';
import { browserOn } from '../switcherApp.ts';
import { keptCookie, makeKeptSignIn, makeMembership } from '../switching.ts';

test('AC2: an account whose session is renewed by the answer itself lets the client in', async () => {
  const { belonging, door } = await openKeptCopy();
  belonging.theirs.set(makeEmail(), ['workspace-1']);
  const signIn = new SignInService(new MemoryIdentities(), new CountingSecrets(), door);
  const way = { kind: 'account', session: makeSession(), email: makeEmail() } as const;
  const [name, value] = keptCookie(makeKeptSignIn({ slot: 'a0123456789abcdef0123', way }));
  const others = { [makeEmail()]: [makeMembership({ id: 'workspace-1' })] };
  const { access, tokens, connections, store } = makeAccess();
  const browser = await browserOn({ signIn, access, tokens, connections }, { [name]: value }, { others });
  const client = { client_name: 'Acme Agent', redirect_uris: [CALLBACK] };
  await browser({ method: 'POST', path: '/mcp/register', body: client });
  const workspaces = [{ id: 'workspace-1', rights: 'read' }];
  const body = { request: authorizeQuery(), answer: 'allow', workspaces };
  const [status] = await browser({ method: 'POST', path: '/mcp/consent', body });
  assert.deepEqual([status, store.codes.size], [200, 1]);
});
