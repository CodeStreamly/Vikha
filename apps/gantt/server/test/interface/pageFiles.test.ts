// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the browser keeps of the page: its code, styles and fonts, each asked about at every opening by the mark it was
 * sent with, so an unchanged one is not sent again and a reload after an upgrade runs the new version; the page itself
 * is never kept.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Hono } from 'hono';
import { test } from 'vitest';
import type { Bound } from '../../src/interface/answering.ts';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** A copy whose page is one HTML file and one script, and the folder they lie in. */
async function copyWithPage(): Promise<{ readonly app: Hono<Bound>; readonly root: string }> {
  const root = folder();
  writeFileSync(join(root, 'index.html'), '<!doctype html>');
  writeFileSync(join(root, 'host.js'), 'void 0;');
  return { app: makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() }), root };
}

/** The answer for this path to a browser that holds the file with this mark, or holds none. */
async function askedFor(app: Hono<Bound>, path: string, mark?: string): Promise<Response> {
  const held = mark === undefined ? {} : { 'If-None-Match': mark };
  const headers = { Host: '127.0.0.1', 'X-Request-Id': 'req-00000042', ...held };
  return app.fetch(new Request(`http://127.0.0.1${path}`, { headers }));
}

test('the page itself is never kept, and its code is kept but asked about each time', async () => {
  const { app } = await copyWithPage();
  const kept = [await askedFor(app, '/'), await askedFor(app, '/host.js')].map((answer) => [
    answer.status,
    answer.headers.get('Cache-Control'),
  ]);
  assert.deepEqual(kept, [
    [200, 'no-store'],
    [200, 'private, no-cache'],
  ]);
});

test('a script the browser holds already is not sent again', async () => {
  const { app } = await copyWithPage();
  const mark = (await askedFor(app, '/host.js')).headers.get('ETag') ?? 'none';
  const again = await askedFor(app, '/host.js', mark);
  assert.deepEqual(
    [again.status, await again.text(), again.headers.get('ETag'), again.headers.get('X-Request-Id')],
    [304, '', mark, 'req-00000042'],
  );
});

test('after an upgrade the script the browser holds is another, and the new one is sent whole', async () => {
  const { app, root } = await copyWithPage();
  const mark = (await askedFor(app, '/host.js')).headers.get('ETag') ?? 'none';
  writeFileSync(join(root, 'host.js'), 'void 1;');
  const again = await askedFor(app, '/host.js', mark);
  assert.deepEqual([again.status, await again.text()], [200, 'void 1;']);
});

test('the mark holds for the script packed on its way to the browser too', async () => {
  const { app } = await copyWithPage();
  assert.match((await askedFor(app, '/host.js')).headers.get('ETag') ?? 'none', /^W\/"[0-9a-f]{40}"$/u);
});
