// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the pages the server sends carry beside their code: the link the page's own code finds
 * (`web/src/presentation/browserFiles.ts`), and the window's height, which what the design draws stands in the middle of.
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { REPOSITORY } from '../support.ts';

/** The page's own files, as they are before a build. */
const PAGE = fileURLToPath(new URL('apps/gantt/web/src/', REPOSITORY));

/** The text of the page the server sends at this path. */
async function sentAt(path: string): Promise<string> {
  const app = makeApp(await services(folder(), new KeptReports()), { static: PAGE, hosts: new Set(['vikha.local']) });
  const sent = await app.fetch(new Request(`https://vikha.local${path}`, { headers: { Host: 'vikha.local' } }));
  return sent.text();
}

test('the page the server sends has the link it downloads a file by, out of sight', async () => {
  assert.match(await sentAt('/'), /<a id="download" href="\/" download hidden><\/a>/u);
});

test('every page drawn as a card gives it the whole height of the window to stand in', async () => {
  const pages = ['/', '/consent.html', '/workspaceDelete.html'];
  const sent = await Promise.all(pages.map(async (path) => [path, /<div id="root".*/u.exec(await sentAt(path))?.[0]]));
  assert.deepEqual(sent, [
    ['/', '<div id="root" style="height: 100dvh"></div>'],
    ['/consent.html', '<div id="root" style="height: 100dvh"></div>'],
    ['/workspaceDelete.html', '<div id="root" style="height: 100dvh"></div>'],
  ]);
});
