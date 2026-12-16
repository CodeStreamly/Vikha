// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server: the plan from the cache and the payments, refresh errors, settings, money received, NBU rates,
 * procurements, the page's files only, and foreign hosts refused.
 */
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'vitest';
import { ask, ERROR, get, PLAN, server } from '../serving.ts';

/** The settings the page keeps. */
const SETTINGS = '{"lang": "en", "theme": "dark", "blockedLimit": 5, "horizonWeeks": 6, "emptyMonths": "hide"}';

test('the plan comes from the cache, with the payments', async () => {
  const [status, body] = await server((url) => get(`${url}/api/plan`));
  const { plan } = PLAN.parse(body);
  assert.equal(status, 200);
  assert.equal(plan.asOf, '2026-12-03T19:40');
  assert.deepEqual(new Set(plan.payments.map((p) => p.id)), new Set(['PL-1', 'PL-2', 'PL-5']));
  assert.equal(plan.finance.reporting, 'USD');
});

test('a refresh without credentials says why', async () => {
  const [status, body] = await server((url) => get(`${url}/api/refresh`, { method: 'POST' }));
  assert.equal(status, 502);
  assert.match(ERROR.parse(body).error, /ATLASSIAN_EMAIL/u);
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

test('the settings are kept for every browser', async () => {
  const [before, saved, after] = await server(async (url) => [
    await get(`${url}/api/settings`),
    await get(`${url}/api/settings`, { method: 'PUT', body: SETTINGS }),
    await get(`${url}/api/settings`),
  ]);
  assert.deepEqual(before, [200, { settings: null }]);
  assert.equal(saved[0], 200);
  const expected: unknown = JSON.parse(SETTINGS);
  assert.deepEqual(after[1], { settings: expected });
});

test('the settings refuse what is not a flat document', async () => {
  const statuses = await server(async (url) => {
    const put = async (body: string, headers: Record<string, string> = {}): Promise<number> =>
      (await ask(`${url}/api/settings`, { method: 'PUT', body, headers })).status;
    return [
      await put('[{"lang": "en"}]'),
      await put('lang=en'),
      await put('{"lang": "en"}', { 'Content-Type': 'text/plain' }),
      await put(`{"a": "${'x'.repeat(17000)}"}`),
      (await ask(`${url}/api/plan`, { method: 'PUT', body: '{}' })).status,
      (await get(`${url}/api/settings`))[1]['settings'],
    ];
  });
  assert.deepEqual(statuses, [400, 400, 400, 400, 404, null]);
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
