// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What every answer shares: no caching, the refusals' words, the body read only within its limit, one log line per
 * answer and none for /health.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'vitest';
import { MAX_BODY } from '../../src/interface/bodies.ts';
import { LOG } from '../../src/interface/log.ts';
import { makeApp } from '../../src/interface/http.ts';
import { ask, folder, get, KeptReports, server, services } from '../serving.ts';

/** The settings the page keeps. */
const SETTINGS =
  '{"settings": {"lang": "en", "theme": "dark", "blockedLimit": 5, "horizonWeeks": 6, "emptyMonths": "hide"}, "version": null}';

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

/** The status and JSON body the routes give this request, asked of the app directly, with no port. */
async function answered(path: string, init: RequestInit = {}): Promise<[number, unknown]> {
  const root = folder();
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, init));
  return [answer.status, await answer.json()];
}

test('a request that names no host is refused', async () => {
  assert.deepEqual(await answered('/api/settings'), [403, { error: 'This server answers only on this machine' }]);
});

test('a body without a length, with a length that is no number, or without a type is not read', async () => {
  const put = (headers: Record<string, string>): Promise<[number, unknown]> =>
    answered('/api/settings', { method: 'PUT', body: SETTINGS, headers: { Host: '127.0.0.1', ...headers } });
  const length = String(SETTINGS.length);
  assert.deepEqual(
    [
      await put({ 'Content-Type': 'application/json' }),
      await put({ 'Content-Type': 'application/json', 'Content-Length': `x${length}` }),
      await put({ 'Content-Length': length }),
    ],
    [
      [400, NO_BODY],
      [400, NO_BODY],
      [400, NO_BODY],
    ],
  );
});

test('a failure that is no Error is reported, logged as an Error and answered with the request id', async () => {
  const [root, reporter, lines] = [folder(), new KeptReports(), new Array<string>()];
  const served = await services(root, reporter);
  served.plan.refresh = () => {
    const failing = Promise.withResolvers<never>();
    failing.reject('jira is down');
    return failing.promise;
  };
  LOG.sink = { write: (text: string) => lines.push(text) };
  const app = makeApp(served, { static: root, hosts: new Set() });
  const headers = { Host: '127.0.0.1', 'X-Request-Id': 'req-00000042' };
  const answer = await app.fetch(new Request('http://127.0.0.1/api/refresh', { method: 'POST', headers }));
  assert.deepEqual(
    [answer.status, await answer.json(), reporter.reports],
    [
      502,
      { error: 'The refresh failed: jira is down', code: 'req-00000042' },
      [['jira is down', { request_id: 'req-00000042', method: 'POST', path: '/api/refresh' }]],
    ],
  );
  assert.match(lines[0] ?? '', /"message":"Error answered 502"/u);
});

test('the page and its code are never kept by the browser, so a reload after an upgrade runs the new version', async () => {
  const root = folder();
  writeFileSync(join(root, 'index.html'), '<!doctype html>');
  writeFileSync(join(root, 'host.js'), 'void 0;');
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  const cached = async (path: string): Promise<[number, string | null]> => {
    const answer = await app.fetch(new Request(`http://127.0.0.1${path}`, { headers: { Host: '127.0.0.1' } }));
    return [answer.status, answer.headers.get('Cache-Control')];
  };
  assert.deepEqual(
    [await cached('/'), await cached('/host.js')],
    [
      [200, 'no-store'],
      [200, 'no-store'],
    ],
  );
});
