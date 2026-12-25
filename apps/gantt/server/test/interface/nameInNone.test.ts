// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A name in no workspace of the copy is refused all that is not its own (#386): on a copy without sign-in, where a
 * request that names nobody is the owner's, and on a server, where no name is anybody.
 *
 * @remarks
 * Called without a socket. Acme is Dana’s; Ola and Quill are names the copy keeps, in no workspace.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { ACME, HOME, hostBrowser, HostBrowser } from '../hostBrowser.ts';
import { openNamedCopy, servedOver } from '../naming.ts';
import { folder, KeptReports, namedCopyApp, services } from '../serving.ts';
import { browsing, makeKeptSignIn, makeNameWay, type Browser } from '../switching.ts';
import { holding, NET, waitingCopy } from '../waiting.ts';

test('AC1: with no sign-in a name in none is refused the plan and the settings, which nobody entered may read', async () => {
  const memory = await openKeptCopy();
  await memory.copy.enter(makeEmail());
  const app = await namedCopyApp(memory);
  const [entered, stranger] = [browsing(app), browsing(app)];
  await entered({ path: '/api/who', method: 'POST', body: { name: 'Quill' } });
  const statuses = async (browser: Browser): Promise<number[]> => [
    (await browser({ path: '/api/session' }))[0],
    (await browser({ path: '/api/plan' }))[0],
    (await browser({ path: '/api/workspace' }))[0],
  ];
  assert.deepEqual(
    [await statuses(entered), await statuses(stranger)],
    [
      [403, 401, 401],
      [401, 200, 200],
    ],
  );
});

test('with no sign-in nobody is let in at a workspace’s own address', async () => {
  const browser = await hostBrowser({ signIn: null });
  assert.equal((await browser.ask(`${ACME}/api/plan`)).status, 401);
});

test('a name the copy keeps, marked by it, is somebody on its own machine and nobody on a server', async () => {
  const statuses: number[] = [];
  for (const [on, origin] of [['machine', HOME] as const, ['net', NET] as const]) {
    const copy = await waitingCopy({ on });
    await copy.named.entryIn(copy.named.first.copy).enter('Ola');
    const kept = makeKeptSignIn({ slot: slotFor('name', 'Ola'), way: makeNameWay('Ola'), entered: [] });
    holding(copy, origin, [kept]);
    statuses.push((await copy.browser.ask(`${origin}/api/session`)).status);
  }
  assert.deepEqual(statuses, [403, 401]);
});

test('on a server with no sign-in nobody makes the first workspace of an empty copy', async () => {
  const [named, root] = [await openNamedCopy(), folder()];
  const served = servedOver({ ...(await services(root, new KeptReports())), signIn: null }, named);
  const app = makeApp(served.first(), { static: root, hosts: new Set(['vikha.acme.example']) }, served);
  const made = await new HostBrowser(app).ask(`${NET}/api/workspaces`, { method: 'POST', body: { name: 'Studio' } });
  assert.deepEqual([made.status, await named.workspaces.holdsNone()], [403, true]);
});
