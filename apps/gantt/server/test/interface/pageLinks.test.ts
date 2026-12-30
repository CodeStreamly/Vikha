// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the page the server sends carries for its own code to find (`web/src/presentation/browserFiles.ts`). */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { REPOSITORY } from '../support.ts';

/** The page's own files, as they are before a build. */
const PAGE = fileURLToPath(new URL('apps/gantt/web/src/', REPOSITORY));

test('the page the server sends has the link it downloads a file by, out of sight', async () => {
  const app = makeApp(await services(folder(), new KeptReports()), { static: PAGE, hosts: new Set(['vikha.local']) });
  const sent = await app.fetch(new Request('https://vikha.local/', { headers: { Host: 'vikha.local' } }));
  assert.match(await sent.text(), /<a id="download" href="\/" download hidden><\/a>/u);
});
