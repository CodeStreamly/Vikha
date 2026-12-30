// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the copy's own address leads on the copy's own machine (#766): to the workspace this browser opened last,
 * signed in or out, else to the one anybody came into last; nowhere from a copy that holds none, nor on a server.
 *
 * @remarks
 * Called without a socket. Ola, entered by name, is in Acme and Quillbrook; Omar in Lumen Works alone.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { ACME, enterAt, HOME, hostBrowser, LUMEN, openAt, QUILLBROOK, said, type HostBrowser } from '../hostBrowser.ts';
import { makeMembership } from '../switching.ts';
import { signInAt, visitingAsOmar } from '../visiting.ts';
import { madeMember, NET, waitingCopy } from '../waiting.ts';

/** Open the page at each of these addresses in turn, as far as the server is asked who is there. */
async function openedAt(browser: HostBrowser, ...origins: readonly string[]): Promise<number[]> {
  const statuses: number[] = [];
  for (const origin of origins) statuses.push((await browser.ask(`${origin}/api/session`)).status);
  return statuses;
}

/** What the session at this address, the copy's own unless said, answers: its status, and where it leads. */
async function ledFrom(browser: HostBrowser, origin = HOME): Promise<(number | string | undefined)[]> {
  const answer = await browser.ask(`${origin}/api/session`);
  return [answer.status, said(answer).lead];
}

/** A browser Omar and then Ola entered, he in Lumen Works alone. */
async function sharedBrowser(): Promise<HostBrowser> {
  const lumen = makeMembership({ id: 'lumen-1', name: 'Lumen Works', address: 'lumen' });
  const browser = await hostBrowser({}, { others: { [nameEmail('Omar')]: [lumen] } });
  await enterAt(browser, HOME, 'Omar');
  await enterAt(browser, QUILLBROOK, 'Ola');
  return browser;
}

test('AC1: a person of several workspaces is led to the one they opened last, and nowhere from a workspace’s own', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, ACME);
  const led: unknown[] = [];
  for (const origin of [QUILLBROOK, ACME]) {
    await openedAt(browser, origin);
    led.push(await ledFrom(browser), await ledFrom(browser, origin));
  }
  assert.deepEqual(led, [
    [200, QUILLBROOK],
    [200, undefined],
    [200, ACME],
    [200, undefined],
  ]);
});

test('AC1: of several people in one browser, whoever opened a workspace last is the one it leads for', async () => {
  const browser = await sharedBrowser();
  const led: unknown[] = [];
  for (const origin of [LUMEN, QUILLBROOK, LUMEN]) {
    await openedAt(browser, origin);
    led.push((await ledFrom(browser))[1]);
  }
  assert.deepEqual(led, [LUMEN, QUILLBROOK, LUMEN]);
});

test('AC1: one who is not in the workspace opened last, or finds it deleted, is led to one of theirs', async () => {
  const led: unknown[] = [];
  for (const last of ['lumen', 'gone', '']) {
    const browser = await hostBrowser();
    await enterAt(browser, ACME);
    browser.keep('vikha.local', [`vikha_last=${last}; Domain=vikha.local; Path=/`]);
    led.push(await ledFrom(browser));
  }
  assert.deepEqual(led, [
    [200, ACME],
    [200, ACME],
    [200, ACME],
  ]);
});

test('AC1: one whose last workspace is gone is led to the one open at the copy’s own address before their first', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const led: unknown[] = [];
  for (const workspace of ['quill-1', 'workspace-1']) {
    await browser.ask(`${HOME}/api/session`, { method: 'PUT', body: { workspace } });
    browser.keep('vikha.local', ['vikha_last=gone; Domain=vikha.local; Path=/']);
    led.push(await ledFrom(browser));
  }
  assert.deepEqual(led, [
    [200, QUILLBROOK],
    [200, ACME],
  ]);
});

test('AC1: the workspace opened last is remembered once, for every address of the copy', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, ACME);
  await openedAt(browser, ACME, ACME, QUILLBROOK, QUILLBROOK);
  assert.deepEqual(
    browser.set.filter((line) => line.startsWith('vikha_last')),
    ['acme', 'quillbrook'].map(
      (address) => `vikha_last=${address}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax; Domain=vikha.local`,
    ),
  );
});

test('AC2: one signed out is led to the workspace this browser opened last, by the address it has now', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, QUILLBROOK);
  await openedAt(browser, QUILLBROOK);
  await browser.ask(`${QUILLBROOK}/api/sign-out`, { method: 'POST' });
  const led = await ledFrom(browser);
  browser.keep('vikha.local', ['vikha_last=old-acme; Domain=vikha.local; Path=/']);
  assert.deepEqual(
    [led, await ledFrom(browser)],
    [
      [401, QUILLBROOK],
      [401, ACME],
    ],
  );
});

test('AC2: a browser that opened none yet is led to the workspace anybody came into last', async () => {
  assert.deepEqual(await ledFrom(await hostBrowser()), [401, ACME]);
});

test('AC4: a copy that holds no workspace leads nowhere, whatever was opened last', async () => {
  const { browser } = await waitingCopy({ on: 'machine', isEmpty: true });
  browser.keep('vikha.local', ['vikha_last=acme; Domain=vikha.local; Path=/']);
  assert.deepEqual(await ledFrom(browser), [401, undefined]);
});

test('AC5: what is open at the copy’s own address for its API stays as it was, whichever was opened last', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  await browser.ask(`${HOME}/api/session`, { method: 'PUT', body: { workspace: 'workspace-1' } });
  await openedAt(browser, QUILLBROOK);
  assert.deepEqual([await openAt(browser, HOME), await ledFrom(browser)], ['Acme', [200, QUILLBROOK]]);
});

test('AC6: a copy whose workspaces have no addresses, and one on a server, lead nowhere and remember nothing', async () => {
  const alone = await hostBrowser({}, { hosts: ['vikha.local'] });
  await enterAt(alone, HOME);
  const net = new URL(NET).hostname;
  const { browser } = await visitingAsOmar([makeMembership({ id: 'workspace-1' })], { hosts: [net, `*.${net}`] });
  const signedOut = await ledFrom(browser, NET);
  await signInAt(browser, NET);
  assert.deepEqual(
    [await ledFrom(alone), signedOut, await ledFrom(browser, `https://acme.${net}`), await ledFrom(browser, NET)],
    [
      [200, undefined],
      [401, undefined],
      [200, undefined],
      [200, undefined],
    ],
  );
  assert.deepEqual(
    [alone, browser].flatMap(({ set }) => set.filter((line) => line.startsWith('vikha_last'))),
    [],
  );
});

test('somebody in no workspace is led nowhere: what is theirs is shown at the copy’s own address', async () => {
  const { browser } = await waitingCopy({ on: 'machine' });
  await signInAt(browser, HOME);
  assert.deepEqual(await ledFrom(browser), [403, undefined]);
});

test('AC1: a person signed in with an account is led to the workspace opened last too, before their first', async () => {
  const copy = await waitingCopy({ on: 'machine' });
  await madeMember(copy, 'workspace-1');
  await madeMember(copy, 'quill-1');
  await signInAt(copy.browser, HOME);
  copy.browser.keep('vikha.local', ['vikha_last=quillbrook; Domain=vikha.local; Path=/']);
  assert.deepEqual(await ledFrom(copy.browser), [200, QUILLBROOK]);
});
