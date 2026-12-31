// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A new workspace over HTTP (#385): whether an address is free, asked by a person signed in or entered, and a workspace
 * made with a name, an address and a start.
 *
 * @remarks
 * The app is the switcher's (`test/switcherApp.ts`): Ola, entered by name, owns Acme and is in Quillbrook.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { WorkspaceSwitcher } from '../../src/application/switcher.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeApp } from '../../src/interface/http.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { browserOn } from '../switcherApp.ts';
import { browsing, makeAskedWorkspace, MemorySwitcherWorkspaces, type Browser } from '../switching.ts';

/** What asking whether this address is free answers. */
async function askedAbout(browser: Browser, query: string): Promise<readonly [number, unknown]> {
  const [status, answer] = await browser({ path: `/api/workspaces/address${query}` });
  return [status, answer];
}

/** The app's browser with Ola entered, and the workspaces its switcher makes. */
async function olaMaking(): Promise<{ readonly browser: Browser; readonly workspaces: MemorySwitcherWorkspaces }> {
  const [root, workspaces] = [folder(), new MemorySwitcherWorkspaces()];
  const base = await services(root, new KeptReports());
  const served = { ...oneWorkspace(base), switcher: new WorkspaceSwitcher(workspaces) };
  const browser = browsing(makeApp(base, { static: root, hosts: new Set() }, served));
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  return { browser, workspaces };
}

test('AC6: a person entered is told whether an address is free, and nothing about whose it is', async () => {
  const browser = await browserOn();
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual(
    [await askedAbout(browser, '?address=studio'), await askedAbout(browser, '?address=quillbrook')],
    [
      [200, { ok: true }],
      [200, { ok: false }],
    ],
  );
});

test('AC6: asking about no address is 400, and nobody entered is 401 whatever the address', async () => {
  const browser = await browserOn();
  const stranger = await askedAbout(browser, '?address=studio');
  await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual(
    [stranger, await askedAbout(browser, '')],
    [
      [401, { error: 'Enter first' }],
      [400, { error: 'Say which address: ?address=acme' }],
    ],
  );
});

test('AC6: a workspace is made with the name, the address and the start asked for, and opened', async () => {
  const { browser, workspaces } = await olaMaking();
  const body = makeAskedWorkspace({ address: 'our-studio', start: 'example' });
  const [status, answer, cookies] = await browser({ method: 'POST', path: '/api/workspaces', body });
  assert.deepEqual(
    [status, answer, cookies.includes('vikha_workspace'), workspaces.made],
    [
      201,
      { workspace: { id: 'made-1', name: 'Studio', address: 'our-studio' } },
      true,
      [[nameEmail('Ola'), { name: 'Studio', address: 'our-studio', start: 'example' }]],
    ],
  );
});

test('AC6: a body with the name only still makes an empty workspace, its address left to its name', async () => {
  const { browser, workspaces } = await olaMaking();
  const [status] = await browser({ method: 'POST', path: '/api/workspaces', body: { name: 'Studio' } });
  assert.deepEqual(
    [status, workspaces.made],
    [201, [[nameEmail('Ola'), { name: 'Studio', address: null, start: 'empty' }]]],
  );
});

test('AC6: an address taken since it was asked about is 409 naming the field, and no workspace is opened', async () => {
  const { browser, workspaces } = await olaMaking();
  workspaces.raced = 'studio';
  const asked = await askedAbout(browser, '?address=studio');
  const refused = await browser({
    method: 'POST',
    path: '/api/workspaces',
    body: makeAskedWorkspace({ address: 'studio' }),
  });
  assert.deepEqual(
    [asked, refused],
    [
      [200, { ok: true }],
      [409, { error: 'This address is not available: choose another', field: 'address' }, []],
    ],
  );
});

test('a start that is neither the example nor empty, or a field nobody knows, is 400 and makes nothing', async () => {
  const { browser, workspaces } = await olaMaking();
  const [start] = await browser({ method: 'POST', path: '/api/workspaces', body: { name: 'Studio', start: 'copy' } });
  const [extra] = await browser({
    method: 'POST',
    path: '/api/workspaces',
    body: { ...makeAskedWorkspace(), owner: 'Omar' },
  });
  assert.deepEqual([start, extra, workspaces.made], [400, 400, []]);
});
