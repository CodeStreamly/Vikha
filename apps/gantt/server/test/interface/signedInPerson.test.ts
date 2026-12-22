// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A route that needs what a guard finds (the signed-in person, the request's workspace, its sign-in) and is left outside that
 * guard fails loudly, naming its path and the guard.
 */
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { test } from 'vitest';
import type { Bound, Ctx } from '../../src/interface/answering.ts';
import { servicesIn } from '../../src/interface/requestWorkspace.ts';
import { signedInPerson } from '../../src/interface/signIn.ts';
import { nowOf, signInOf } from '../../src/interface/signIns.ts';

test.each([
  ['the person', (c: Ctx): unknown => signedInPerson(c), '/api/open is not behind the session guard'],
  [
    'the workspace',
    (c: Ctx): unknown => servicesIn(c).version,
    "/api/open is not behind the guard that finds the request's workspace",
  ],
  ['the second it came at', (c: Ctx): unknown => nowOf(c), '/api/open is not behind the sign-in kept at its start'],
  ['the sign-in', (c: Ctx): unknown => signInOf(c) === null, '/api/open is not behind the sign-in kept at its start'],
])('a route reading %s outside its guard throws, naming the path that is left open', async (_what, read, said) => {
  const app = new Hono<Bound>();
  app.get('/api/open', (c) => c.json(read(c)));
  app.onError((error) => new Response(error.message, { status: 500 }));
  const answer = await app.request('/api/open');
  assert.deepEqual([answer.status, await answer.text()], [500, said]);
});
