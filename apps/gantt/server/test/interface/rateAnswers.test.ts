// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** `GET /api/rates` asked for half of what it needs, and with the bank down in a way that says nothing. */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { z } from 'zod';
import { app, type Fetch } from '../agent.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What a refusal says. */
const ERROR = z.object({ error: z.string() });

/** The answer to this query of the rate: its status and its body. */
async function rateOf(fetch: Fetch, query: string): Promise<[number, unknown]> {
  const answer = await fetch(new Request(`http://127.0.0.1/api/rates${query}`, { headers: { Host: '127.0.0.1' } }));
  return [answer.status, await answer.json()];
}

test('a rate asked without its day, its currency or either is refused with what is expected', async () => {
  const fetch = await app();
  const refused = [400, { error: 'date=YYYY-MM-DD and currency=EUR are expected' }];
  assert.deepEqual(await Promise.all(['?currency=EUR', '?date=2026-12-01', ''].map((query) => rateOf(fetch, query))), [
    refused,
    refused,
    refused,
  ]);
});

test('a bank that fails with no error of its own is told as not having answered', async () => {
  const { rates } = await services(folder(), new KeptReports());
  vi.spyOn(rates, 'usdPer').mockRejectedValue('down');
  const [status, body] = await rateOf(await app(undefined, { rates }), '?date=2026-12-01&currency=EUR');
  assert.deepEqual([status, ERROR.parse(body).error], [502, 'the NBU rates did not come: Error']);
});
