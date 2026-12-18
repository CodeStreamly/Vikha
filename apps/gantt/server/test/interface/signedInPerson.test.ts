// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A route that needs the signed-in person and is left outside the session guard fails loudly, naming its path. */
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { test } from 'vitest';
import type { Bound } from '../../src/interface/answering.ts';
import { signedInPerson } from '../../src/interface/signIn.ts';

test('a route reading the person outside the session guard throws, naming the path that is left open', async () => {
  const app = new Hono<Bound>();
  app.get('/api/open', (c) => c.json(signedInPerson(c)));
  app.onError((error) => new Response(error.message, { status: 500 }));
  const answer = await app.request('/api/open');
  assert.deepEqual([answer.status, await answer.text()], [500, '/api/open is not behind the session guard']);
});
