// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server: the plan from the cache and the payments, refresh errors, settings, money received, NBU rates,
 * procurements, the page's files only, and foreign hosts refused.
 */
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'vitest';
import { z } from 'zod';
import { ask, get, PLAN, server } from '../serving.ts';

/** The settings the page keeps. */
const SETTINGS = '{"lang": "en", "theme": "dark", "blockedLimit": 5, "horizonWeeks": 6, "emptyMonths": "hide"}';

/** A settings save: the document and the version it was read at. */
function settingsSave(document: string, version: number | null): string {
  return `{"settings": ${document}, "version": ${String(version)}}`;
}

/** A refusal that names its reason. */
const NOT_CONNECTED = z.object({ error: z.string(), reason: z.string() });

test('the plan comes from the cache, with the payments', async () => {
  const [status, body] = await server((url) => get(`${url}/api/plan`));
  const { plan } = PLAN.parse(body);
  assert.equal(status, 200);
  assert.equal(plan.asOf, '2026-12-03T19:40');
  assert.deepEqual(new Set(plan.payments.map((p) => p.id)), new Set(['PL-1', 'PL-2', 'PL-5']));
  assert.equal(plan.finance.reporting, 'USD');
});

test('a refresh with no tracker connected is a 409 that says why and names the reason, not a failure', async () => {
  const [status, body] = await server((url) => get(`${url}/api/refresh`, { method: 'POST' }));
  assert.deepEqual(
    [status, NOT_CONNECTED.parse(body)],
    [
      409,
      {
        error: 'No tracker account: set its site, project, email and token in the workspace settings',
        reason: 'not-connected',
      },
    ],
  );
});

test('the page and the health with the version and the build', async () => {
  const [page, health] = await server(async (url) => [await ask(`${url}/`), await get(`${url}/health`)] as const);
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
  assert.deepEqual(health, [200, { status: 'ok', version: '1.4.0', build: 'abc1234', jiraAsOf: '2026-12-03T19:40' }]);
});

test('a path with a NUL byte names no file and is a 404', async () => {
  const line = await server(async (url) => {
    const port = Number(new URL(url).port);
    return new Promise<string>((resolve) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.end('GET /a%00b.js HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
      });
      socket.once('data', (chunk: Buffer) => {
        resolve(chunk.toString().split('\r\n')[0] ?? '');
        socket.destroy();
      });
    });
  });
  assert.equal(line.split(' ')[1], '404');
});

test('the settings are kept for every browser, with a version raised on every save', async () => {
  const [before, saved, after] = await server(async (url) => [
    await get(`${url}/api/settings`),
    await get(`${url}/api/settings`, { method: 'PUT', body: settingsSave(SETTINGS, null) }),
    await get(`${url}/api/settings`),
  ]);
  const expected: unknown = JSON.parse(SETTINGS);
  assert.deepEqual(before, [200, { settings: null, version: null }]);
  assert.deepEqual(saved, [200, { settings: expected, version: 1 }]);
  assert.deepEqual(after[1], { settings: expected, version: 1 });
});

test('settings sent over a version no longer kept are refused with what differs, and the kept ones stay', async () => {
  const [late, current, after] = await server(async (url) => {
    const put = (body: string): Promise<[number, Record<string, unknown>]> =>
      get(`${url}/api/settings`, { method: 'PUT', body });
    await put(settingsSave(SETTINGS, null));
    return [
      await put(settingsSave(SETTINGS.replace('"horizonWeeks": 6', '"horizonWeeks": 8'), null)),
      await put(settingsSave(SETTINGS.replace('"horizonWeeks": 6', '"horizonWeeks": 8'), 1)),
      await get(`${url}/api/settings`),
    ];
  });
  assert.deepEqual(late, [
    409,
    {
      error:
        'The settings changed since this page read them; these differ now: horizonWeeks. ' +
        'Reload the page and set yours again.',
    },
  ]);
  assert.deepEqual([current[0], after[1]['version']], [200, 2]);
});

test('the settings refuse what is not a flat document with a version', async () => {
  const statuses = await server(async (url) => {
    const put = async (body: string, headers: Record<string, string> = {}): Promise<number> =>
      (await ask(`${url}/api/settings`, { method: 'PUT', body, headers })).status;
    return [
      await put(settingsSave('[{"lang": "en"}]', null)),
      await put(settingsSave('{"lang": "en"}', 0)),
      await put('{"lang": "en"}'),
      await put('lang=en'),
      await put(settingsSave('{"lang": "en"}', null), { 'Content-Type': 'text/plain' }),
      await put(settingsSave(`{"a": "${'x'.repeat(17000)}"}`, null)),
      (await ask(`${url}/api/plan`, { method: 'PUT', body: '{}' })).status,
      (await get(`${url}/api/settings`))[1]['settings'],
    ];
  });
  assert.deepEqual(statuses, [400, 400, 400, 400, 400, 400, 404, null]);
});

test('a foreign host is refused', async () => {
  const [foreign, local] = await server(async (url) => [
    await ask(`${url}/api/plan`, { headers: { Host: 'attacker.example:63200' } }),
    await ask(`${url}/health`, { headers: { Host: 'localhost:63200' } }),
  ]);
  assert.deepEqual([foreign.status, local.status], [403, 200]);
});

test('a write from another site is refused', async () => {
  const [foreign, local] = await server(async (url) => [
    await ask(`${url}/api/settings`, { method: 'PUT', body: '{}', headers: { Origin: 'https://attacker.example' } }),
    await ask(`${url}/api/refresh`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:63200' } }),
  ]);
  assert.equal(foreign.status, 403);
  assert.notEqual(local.status, 403);
});
