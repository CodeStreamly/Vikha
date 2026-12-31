// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A save whose body is not what the page sends is answered 400, by what it was meant to be. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeEmail } from '../factories.ts';
import { asDana } from '../signedIn.ts';

test('a malformed save says what it is not, of whatever is saved', async () => {
  const send = await asDana(makeEmail());
  const paths = [
    '/api/payments',
    '/api/payments/PL-1',
    '/api/costs',
    '/api/projects/acmewebsite',
    '/api/projects',
    '/api/people/dev-1/card',
    '/api/problems',
    '/api/problems/checks',
    '/api/problems/marks',
  ];
  const answers = await Promise.all(paths.map((path) => send(path, 'POST', '{}')));
  assert.deepEqual(
    answers.map(([status, body]) => [status, z.object({ error: z.string() }).parse(body).error.split(': ')[0]]),
    [
      [400, 'not a new payment the chart sends'],
      [400, 'not a receipt or payment change the chart sends'],
      [400, 'Vikha could not read this cost'],
      [400, 'not a project change the chart sends'],
      [400, 'not a new project the chart sends'],
      [400, 'not a card the chart sends'],
      [400, 'not a decision about a problem the chart sends'],
      [400, 'not a decision about a check the chart sends'],
      [400, 'not a mark on a task the chart sends'],
    ],
  );
});
