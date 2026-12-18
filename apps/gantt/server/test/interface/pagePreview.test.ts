// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The link preview a page names by the copy's own address: the server writes it into every HTML page it sends, as the
 * request reached the copy (https for a name, http on this machine), and leaves every other file as it is.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** A page whose preview image is named by the copy's address, beside a script that names the same mark. */
const PAGE = '<meta property="og:image" content="%VIKHA_ORIGIN%/icons/preview.png" />';

/** What the copy at vikha.local sends for this path, reached at this address. */
async function sentAt(address: string, path: string): Promise<string> {
  const root = folder();
  writeFileSync(join(root, 'index.html'), PAGE);
  writeFileSync(join(root, 'host.js'), '"%VIKHA_ORIGIN%"');
  const app = makeApp(await services(root, new KeptReports()), { static: root, hosts: new Set(['vikha.local']) });
  const { host } = new URL(address);
  return (await app.fetch(new Request(`${address}${path}`, { headers: { Host: host } }))).text();
}

test("the page names its preview image by the copy's own address, https for a name and http on this machine", async () => {
  assert.deepEqual(
    [await sentAt('https://vikha.local', '/'), await sentAt('http://127.0.0.1:63200', '/index.html')],
    [
      '<meta property="og:image" content="https://vikha.local/icons/preview.png" />',
      '<meta property="og:image" content="http://127.0.0.1:63200/icons/preview.png" />',
    ],
  );
});

test('a file that is not a page is sent as it is', async () => {
  assert.equal(await sentAt('https://vikha.local', '/host.js'), '"%VIKHA_ORIGIN%"');
});
