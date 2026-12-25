// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the consent window says is signed in on a copy on its own machine: the name typed, with no email, since the
 * address the copy keeps the name by is nobody's mailbox.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { authorizeQuery, posted, read, toCopy } from '../authorizing.ts';
import { openCopy } from '../copying.ts';
import { CALLBACK } from '../factories.ts';
import { enteredStarting } from '../naming.ts';
import { namedCopyApp } from '../serving.ts';
import { makeNameCookie } from '../switching.ts';

test('the window names a person entered by name without an email', async () => {
  const memory = await openCopy();
  await enteredStarting(memory, 'Ola');
  const app = await namedCopyApp(memory);
  await app.fetch(posted('/mcp/register', { client_name: 'Acme Agent', redirect_uris: [CALLBACK] }));
  const asked = toCopy(`/mcp/consent?${authorizeQuery()}`, { headers: { Cookie: makeNameCookie() } });
  const [status, body] = await read(await app.fetch(asked));
  assert.deepEqual([status, Reflect.get(Object(body), 'person')], [200, { name: 'Ola', email: null }]);
});
