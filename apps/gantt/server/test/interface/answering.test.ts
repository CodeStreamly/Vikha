// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What every answer shares: no caching, the refusals' words, the body read only within its limit, one log line per
 * answer and none for /health.
 */
import assert from 'node:assert/strict';
import { afterEach, test } from 'vitest';
import { MAX_BODY } from '../../src/interface/bodies.ts';
import { LOG } from '../../src/interface/log.ts';
import { ask, get, server } from '../serving.ts';

/** The settings the page keeps. */
const SETTINGS = '{"lang": "en", "theme": "dark", "blockedLimit": 5, "horizonWeeks": 6, "emptyMonths": "hide"}';

/** What the server says when a body is missing, not JSON or too large. */
const NO_BODY = { error: 'a JSON body of at most 64 KB is expected' };

afterEach(() => {
  LOG.sink = process.stderr;
});

test('a refusal says why and nothing is cached', async () => {
  const [method, host, read] = await server(async (url) => [
    await ask(`${url}/api/plan`, { method: 'DELETE' }),
    await ask(`${url}/api/plan`, { headers: { Host: 'attacker.example' } }),
    await ask(`${url}/api/settings`, { headers: { Origin: 'https://attacker.example' } }),
  ]);
  assert.deepEqual(JSON.parse(method.body), { error: "Unsupported method ('DELETE')" });
  assert.deepEqual(JSON.parse(host.body), { error: 'This server answers only on this machine' });
  assert.equal(read.status, 200);
  assert.deepEqual(
    [method, host, read].map((answer) => answer.headers['cache-control']),
    ['no-store', 'no-store', 'no-store'],
  );
});

test('a body is read only when it is JSON of a known length within the limit', async () => {
  const full = SETTINGS.padEnd(MAX_BODY, ' ');
  const answers = await server(async (url) => {
    const put = (body: string, headers: Record<string, string> = {}): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/settings`, { method: 'PUT', body, headers });
    return [
      await put(full),
      await put(`${full} `),
      await put(SETTINGS, { 'Content-Type': 'text/plain; charset=application/json' }),
      await get(`${url}/api/settings`, { method: 'PUT' }),
    ];
  });
  assert.equal(answers[0]?.[0], 200);
  assert.deepEqual(answers.slice(1), [
    [400, NO_BODY],
    [400, NO_BODY],
    [400, NO_BODY],
  ]);
});

test('each answer is logged once with its status and size, the health never', async () => {
  const lines: string[] = [];
  LOG.sink = { write: (text: string) => lines.push(text) };
  const answer = await server(async (url) => {
    await ask(`${url}/health`);
    return ask(`${url}/api/settings`, { headers: { 'X-Request-Id': 'req-00000042' } });
  });
  const logged = lines.map((line): unknown => JSON.parse(line));
  assert.equal(logged.length, 1);
  assert.deepEqual(
    { ...(logged[0] ?? {}), time: '' },
    {
      time: '',
      level: 'info',
      message: `answered 200, ${answer.headers['content-length'] ?? ''} bytes`,
      request_id: 'req-00000042',
      method: 'GET',
      path: '/api/settings',
      status: '200',
    },
  );
});
