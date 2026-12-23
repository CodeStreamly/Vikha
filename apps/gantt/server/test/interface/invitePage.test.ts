// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page an invitation's link opens, at `/invite`: the copy's own page, sent to anybody, unframed, with sign-in set up
 * or not.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** `GET /invite` of a copy whose page's folder holds this page; null for a build without it. */
async function opened(page: string | null): Promise<Response> {
  const root = folder();
  if (page !== null) writeFileSync(join(root, 'index.html'), page);
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set() });
  return app.fetch(new Request('http://127.0.0.1/invite', { headers: { Host: '127.0.0.1' } }));
}

test("AC2: an invitation's link opens the copy's page to anybody, and no other site may frame it", async () => {
  const answer = await opened('<main>%VIKHA_ORIGIN%</main>');
  assert.deepEqual(
    [answer.status, answer.headers.get('Content-Type'), answer.headers.get('X-Frame-Options'), await answer.text()],
    [200, 'text/html; charset=utf-8', 'DENY', '<main>http://127.0.0.1</main>'],
  );
});

test("AC2: a build without its page says so instead of the invitation's", async () => {
  const answer = await opened(null);
  assert.deepEqual(
    [answer.status, await answer.json()],
    [404, { error: 'This build holds no page for an invitation' }],
  );
});
