// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace moved to another address over HTTP (#387): the save that moves it, what its refusals say, and what the
 * address it left answers.
 *
 * @remarks
 * Called without a socket. Ola, entered by name, owns Acme, which had the address `old-acme` before.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { z } from 'zod';
import type { WorkspaceChange } from '@vikha/domain';
import { ACME, type AnswerAt, enterAt, HOME, hostBrowser, HostBrowser, pickAt, said } from '../hostBrowser.ts';
import { switcherApp } from '../switcherApp.ts';
import { makeWorkspaceChange } from '../workspaces.ts';

/** The address Acme left. */
const OLD = 'https://old-acme.vikha.local';

/** What a browser accepts when it opens a page. */
const PAGE = 'text/html,application/xhtml+xml,*/*;q=0.8';

/** The answer to Ola's save of Acme's settings at this address. */
async function savedAt(origin: string, over: Partial<WorkspaceChange>): Promise<AnswerAt> {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await pickAt(browser, HOME, 'workspace-1');
  const workspace = makeWorkspaceChange({ token: 'token-2', ...over });
  const body = { workspace, why: { comment: '', summary: 'Address: acme to lumen-works' } };
  return browser.ask(`${origin}/api/workspace`, { method: 'PUT', body });
}

test('AC4: the save that gives a new address answers with it, from the old address and the copy’s own too', async () => {
  const saved: unknown[] = [];
  for (const origin of [ACME, HOME, OLD]) saved.push((await savedAt(origin, { address: 'lumen-works' })).body);
  const addresses = z.array(z.object({ workspace: z.object({ address: z.string() }) })).parse(saved);
  assert.deepEqual(
    addresses.map(({ workspace }) => workspace.address),
    ['lumen-works', 'lumen-works', 'lumen-works'],
  );
});

test('AC2, AC3: an address that may not be one names the rule, and one not available names its field', async () => {
  const [bad, kept] = [await savedAt(ACME, { address: 'Lumen!' }), await savedAt(ACME, { address: 'admin' })];
  const rule =
    'An address is 1 to 63 lowercase Latin letters, digits and dashes, with a letter in it and no dash at an end';
  const taken = { error: 'This address is not available: choose another', field: 'address' };
  assert.deepEqual([bad.status, bad.body, kept.status, kept.body], [422, { error: rule }, 409, taken]);
});

test('AC5: a page at an address its workspace left goes to the same page at the one it has now, signed in or not', async () => {
  const browser = await hostBrowser();
  const moved: AnswerAt[] = [];
  for (const path of ['/', '/?view=people&person=dev-1', '//lumen.example/join?token=t-1', '/charts/api']) {
    moved.push(await browser.ask(`${OLD}${path}`, { accept: PAGE }));
  }
  assert.deepEqual(
    moved.map(({ status, to }) => [status, to]),
    [
      [302, `${ACME}/`],
      [302, `${ACME}/?view=people&person=dev-1`],
      [302, `${ACME}//lumen.example/join?token=t-1`],
      [302, `${ACME}/charts/api`],
    ],
  );
});

test('AC5: no cache keeps where an old address leads, since another workspace may take it', async () => {
  const { app } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'] });
  const headers = { Host: 'old-acme.vikha.local', Accept: PAGE };
  const answer = await app.fetch(new Request(OLD, { headers }));
  assert.deepEqual([answer.status, answer.headers.get('cache-control')], [302, 'no-store']);
});

test('AC5: only a page a browser asks for goes on to the new address, not another request to the old one', async () => {
  const { app, root } = await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'] });
  writeFileSync(join(root, 'index.html'), '<p>page</p>');
  const browser = new HostBrowser(app);
  const part = await browser.ask(`${OLD}/`);
  const sent = await browser.ask(`${OLD}/`, { method: 'POST', body: {}, accept: PAGE });
  const silent = await app.fetch(new Request(OLD, { headers: { Host: 'old-acme.vikha.local' } }));
  assert.deepEqual(
    [part.status, part.to, sent.status, sent.to, silent.status, silent.headers.get('location')],
    [200, null, 404, null, 200, null],
  );
});

test('AC5: a page open at the old address, and a tool that keeps it, go on being served its workspace', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const read = await browser.ask(`${OLD}/api/workspace`);
  assert.deepEqual([read.status, said(read).workspace], [200, { name: 'Acme' }]);
});

test('AC5: at an address its workspace has now, or no workspace had, the page itself is answered', async () => {
  const browser = new HostBrowser((await switcherApp({}, { hosts: ['vikha.local', '*.vikha.local'] })).app);
  const statuses: unknown[] = [];
  for (const origin of [ACME, HOME, 'https://nobody.vikha.local']) {
    const { to } = await browser.ask(`${origin}/`, { accept: PAGE });
    statuses.push(to);
  }
  assert.deepEqual(statuses, [null, null, null]);
});
