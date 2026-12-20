// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete on a local copy without sign-in: its owner, entered by name, deletes it by its name and is
 * forgotten after; nobody entered deletes nothing.
 *
 * @remarks
 * Called without a socket, as the router answers, on `localhost`. The copy's workspace is in memory
 * (`test/copying.ts`): an empty copy gets the demo, named Demo, as its owner enters.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { EntryService } from '../../src/application/entry.ts';
import { makeApp } from '../../src/interface/http.ts';
import { openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeNameCookie } from '../switching.ts';

/** The cookie the browser holds once Ola entered. */
const ENTERED = makeNameCookie();

/** A delete of the workspace named `name`, sent with this Cookie header: its status, its body, its Set-Cookie lines. */
async function deleted(memory: MemoryCopy, name: string, cookie: string): Promise<[number, unknown, string[]]> {
  const root = folder();
  const over = { workspace: memory.copy, entry: new EntryService(memory.copy) };
  const app = makeApp({ ...(await services(root, new KeptReports())), ...over }, { static: root, hosts: new Set() });
  const text = JSON.stringify({ name });
  const headers = {
    Host: 'localhost',
    'Content-Type': 'application/json',
    'Content-Length': String(text.length),
    Cookie: cookie,
  };
  const url = 'http://localhost/api/workspace/delete';
  const answer = await app.fetch(new Request(url, { method: 'POST', body: text, headers }));
  const read = await answer.text();
  return [answer.status, read === '' ? null : JSON.parse(read), answer.headers.getSetCookie()];
}

test('the owner entered by name deletes the workspace by its name, and the browser drops the name after', async () => {
  const memory = await openCopy();
  await new EntryService(memory.copy).enter('Ola');
  const wrong = await deleted(memory, 'Other', ENTERED);
  const right = await deleted(memory, 'Demo', ENTERED);
  assert.deepEqual(
    [wrong, right, memory.copy.isEmpty()],
    [
      [422, { error: "Type the workspace's name, Demo, to delete it" }, []],
      [
        204,
        null,
        [
          'vikha_in_n914029106ccb977bde0e=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
          'vikha_workspace=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
          'vikha_who=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
        ],
      ],
      true,
    ],
  );
});

test('nobody entered by name may delete the workspace, and it stays', async () => {
  const memory = await openKeptCopy();
  assert.deepEqual(
    [await deleted(memory, 'Acme', ''), memory.copy.isEmpty()],
    [[401, { error: 'Enter first' }, []], false],
  );
});
