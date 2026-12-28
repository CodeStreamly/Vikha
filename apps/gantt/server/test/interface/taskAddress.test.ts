// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The short address of a task (#818): its key, alone after the workspace's address, leads a browser to the task's page,
 * the same for any key, since only the page's own plan tells which tasks there are.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** Where the copy at acme.vikha.local leads each of these paths, and with what status; the page's folder holds `kit-2`. */
async function ledFrom(...paths: readonly string[]): Promise<unknown[]> {
  const root = folder();
  writeFileSync(join(root, 'kit-2'), 'a file');
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set(['acme.vikha.local']) });
  const headers = { Host: 'acme.vikha.local' };
  const answers = paths.map(async (path) => app.fetch(new Request(`https://acme.vikha.local${path}`, { headers })));
  return (await Promise.all(answers)).map((answer) => [answer.status, answer.headers.get('Location')]);
}

test('AC1: a task’s key after the workspace’s address opens the task as a page', async () => {
  assert.deepEqual(await ledFrom('/VH-1', '/A_2B-120'), [
    [302, '/#/tasks?item=VH-1&page=1'],
    [302, '/#/tasks?item=A_2B-120&page=1'],
  ]);
});

test('AC6: a key written in small letters opens the same task', async () => {
  assert.deepEqual(await ledFrom('/vh-1'), [[302, '/#/tasks?item=VH-1&page=1']]);
});

test('an address that is no key alone leads nowhere, and a file of the page is sent as itself', async () => {
  const none = ['/VH', '/VH-', '/VH-1x', '/2B-1', '/-1', '/x/VH-1', '/VH-1/x', '/V%20H-1'];
  assert.deepEqual(await ledFrom(...none, '/kit-2'), [...none.map(() => [404, null]), [200, null]]);
});

test('a browser asks for a task’s address anew each time, so a later way of opening it is not missed', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: folder(), hosts: new Set() });
  const led = await app.fetch(new Request('http://127.0.0.1/VH-1', { headers: { Host: '127.0.0.1' } }));
  assert.deepEqual([led.status, led.headers.get('Cache-Control')], [302, 'no-store']);
});
