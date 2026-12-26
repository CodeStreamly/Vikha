// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The browser's sign-ins at every address of the copy (#385): one cookie for all, what one host kept before moved, no
 * session renewed on the way lost, and the workspace open only the copy's own address's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import { hostsOf } from '../../src/copySignIn.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { openLine } from '../../src/interface/signIns.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import {
  ACME,
  enterAt,
  HOME,
  hostBrowser,
  LUMEN,
  openAt,
  pickAt,
  QUILLBROOK,
  said,
  type HostBrowser,
} from '../hostBrowser.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeEntered, makeKeptSignIn, makeMembership } from '../switching.ts';
import { signInAt, visitingAsOmar } from '../visiting.ts';

/** The slot Dana's account is kept in, and Omar's, which comes first. */
const [DANA, OMAR] = ['a5123456789abcdef0123', 'a0123456789abcdef0123'];

/** Acme as the browser entered it. */
const IN_ACME = makeEntered({ id: 'workspace-1' });

/** An account's sign-in in this slot with this session. */
function makeAccount(slot: string, n: string, entered = [IN_ACME]): KeptSignIn {
  const session = makeSession({ access: `access-${n}`, refresh: `refresh-${n}` });
  return makeKeptSignIn({ slot, way: { kind: 'account', session, email: makeEmail() }, entered });
}

/** The sign-in server: Dana's session 1 renews to 2, Omar's 8 to 9, and who is live now. */
class TwoIdentities extends MemoryIdentities {
  /** Each renewed for its own person. */
  override async renew(refresh: string): ReturnType<MemoryIdentities['renew']> {
    const renewed = await super.renew(refresh);
    if (renewed?.access === 'access-9') this.live.set('access-9', makeOmar());
    return renewed;
  }
}

/** Omar's account. */
function makeOmar(): ReturnType<typeof makeSignedIn> {
  return makeSignedIn({ id: 'person-9', email: makeEmail('omar'), name: 'Omar' });
}

/** A browser on a copy with Google where Dana is in Acme and Quillbrook, and Omar in Acme; both sessions ran out unless live. */
async function accountsBrowser({ areLive = false } = {}): Promise<HostBrowser> {
  const identities = new TwoIdentities();
  if (areLive) identities.live.set('access-1', makeSignedIn()).set('access-8', makeOmar());
  identities.renewals.set('refresh-8', makeSession({ access: 'access-9', refresh: 'refresh-9' }));
  const { belonging, door } = await openKeptCopy();
  for (const name of ['dana', 'omar']) belonging.theirs.set(makeEmail(name), ['workspace-1']);
  const acme = makeMembership({ id: 'workspace-1' });
  const others = {
    [makeEmail()]: [acme, makeMembership({ id: 'quill-1', name: 'Quillbrook', address: 'quillbrook' })],
    [makeEmail('omar')]: [acme],
  };
  return hostBrowser({ signIn: new SignInService(identities, new CountingSecrets(), door) }, { others });
}

/** What the copy's own address answers for its session, and Quillbrook's. */
async function statusesOf(browser: HostBrowser): Promise<number[]> {
  const asked: number[] = [];
  for (const origin of [HOME, QUILLBROOK]) asked.push((await browser.ask(`${origin}/api/session`)).status);
  return asked;
}

test('AC2: a sign-in is one cookie, closed to scripts, for the copy’s own name and all under it; what is open stays its own', async () => {
  const browser = await hostBrowser({}, { others: { [nameEmail('Ola')]: [makeMembership({ id: 'workspace-1' })] } });
  await enterAt(browser, HOME);
  assert.deepEqual(
    browser.set.map((line) => line.replace(/=[^;]*/u, '').replace(/[0-9a-f]{20}_\d+/u, 'X')),
    [
      'vikha_on_nX; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax; Domain=vikha.local',
      'vikha_workspace; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax',
    ],
  );
});

test('AC1: entering at a workspace’s address says nothing of what is open at the copy’s own', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, QUILLBROOK);
  assert.deepEqual(
    browser.set.map((line) => line.slice(0, 10)),
    ['vikha_on_n'],
  );
});

test('AC6: who signed in before addresses stays signed in, and the switcher’s list takes them to every address', async () => {
  const browser = await accountsBrowser();
  browser.keep('vikha.local', [signInLine(makeAccount(DANA, '1')), openLine('workspace-1')]);
  const before = (await browser.ask(`${HOME}/api/session`)).status;
  await openAt(browser, HOME);
  assert.deepEqual(
    [before, await statusesOf(browser), browser.names('vikha.local')],
    [200, [200, 200], ['vikha_workspace', `vikha_on_${DANA}`, 'vikha_last']],
  );
  assert.ok(browser.set.includes(`vikha_in_${DANA}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`));
});

test('AC6: a sign-in kept before addresses is moved by the list or a switch, once, and by nothing else', async () => {
  const names: number[] = [];
  for (const [path, method] of [
    ['/api/workspaces', 'GET'],
    ['/api/session', 'PUT'],
    ['/api/plan', 'GET'],
    ['/api/session', 'GET'],
  ] as const) {
    const [browser, older] = [await hostBrowser(), await hostBrowser({}, { hosts: ['vikha.local'] })];
    await enterAt(older, HOME);
    await pickAt(older, HOME, 'workspace-1');
    browser.keep('vikha.local', older.set);
    const body = method === 'PUT' ? { body: { workspace: 'quill-1' } } : {};
    await browser.ask(`${HOME}${path}`, { method, ...body });
    names.push(browser.names('acme.vikha.local').length, browser.names('vikha.local').length);
  }
  assert.deepEqual(names, [1, 2, 1, 2, 0, 2, 0, 2]);
});

test('AC6: a stale sign-in one host kept never stands in for the one every address has, nor replaces it', async () => {
  const browser = await accountsBrowser();
  const stale = signInLine(makeAccount(DANA, '7'));
  browser.keep('vikha.local', [stale]);
  const wide = signInLine(makeAccount(DANA, '1')).replace('vikha_in_', 'vikha_on_');
  browser.keep('vikha.local', [`${wide}; Domain=vikha.local`]);
  const session = (await browser.ask(`${HOME}/api/session`)).status;
  await openAt(browser, HOME);
  assert.deepEqual([session, await statusesOf(browser)], [200, [200, 200]]);
});

test('AC6: a live sign-in of every address is left alone by the list, a stale one the host kept beside it not moved', async () => {
  const browser = await bothBrowser([IN_ACME], { areLive: true });
  browser.keep('vikha.local', [signInLine(makeAccount(DANA, '7'))]);
  await openAt(browser, HOME);
  assert.deepEqual(sessionsSet(browser), []);
});

test('AC6: a switch moves every sign-in one host kept, not only the one it opens the workspace with', async () => {
  const browser = await accountsBrowser({ areLive: true });
  browser.keep('vikha.local', [signInLine(makeAccount(OMAR, '8')), signInLine(makeAccount(DANA, '1'))]);
  await browser.ask(`${HOME}/api/session`, { method: 'PUT', body: { workspace: 'quill-1' } });
  assert.deepEqual(sessionsSet(browser), ['access-1', 'access-8']);
});

test('a workspace’s address reads no sign-in, open workspace or older session written for one host', async () => {
  const browser = await accountsBrowser();
  const older = ['vikha_access=access-1; Path=/', 'vikha_refresh=refresh-1; Path=/'];
  browser.keep('acme.vikha.local', [signInLine(makeAccount(DANA, '1')), openLine('quill-1'), ...older]);
  assert.equal((await browser.ask(`${ACME}/api/session`)).status, 401);
});

/** What a sign-in kept for an address holds of its session. */
const KEPT = z.object({ way: z.object({ session: z.object({ access: z.string() }) }) });

/** The access tokens of the sessions the browser was sent for every address, sorted. */
function sessionsSet(browser: HostBrowser): string[] {
  return browser.set
    .filter((line) => line.startsWith('vikha_on_'))
    .map((line) => Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString())
    .map((text) => KEPT.parse(JSON.parse(text)).way.session.access)
    .toSorted();
}

/** A browser holding Omar's sign-in and Dana's for every address, both sessions run out unless live, Dana's with these entered. */
async function bothBrowser(danas = [IN_ACME], how = { areLive: false }): Promise<HostBrowser> {
  const browser = await accountsBrowser(how);
  for (const line of [signInLine(makeAccount(OMAR, '8')), signInLine(makeAccount(DANA, '1', danas))]) {
    browser.keep('vikha.local', [`${line.replace('vikha_in_', 'vikha_on_')}; Domain=vikha.local`]);
  }
  return browser;
}

test('AC1: a session renewed on the way to another’s sign-in is kept, so neither is asked to sign in again', async () => {
  const browser = await bothBrowser();
  const first = await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual([first.status, sessionsSet(browser)], [200, ['access-2', 'access-9']]);
});

test('AC1: a sign-in that ran out for good is passed over, and the next one opens the workspace', async () => {
  const browser = await accountsBrowser();
  for (const line of [signInLine(makeAccount(OMAR, '7')), signInLine(makeAccount(DANA, '1'))]) {
    browser.keep('vikha.local', [`${line.replace('vikha_in_', 'vikha_on_')}; Domain=vikha.local`]);
  }
  const { status } = await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual([status, sessionsSet(browser)], [200, ['access-2']]);
});

test('AC1: the sign-in that entered the workspace is asked first, and no other’s session is touched once it is in', async () => {
  const browser = await bothBrowser([makeEntered({ id: 'quill-1' })]);
  await browser.ask(`${QUILLBROOK}/api/session`);
  assert.deepEqual(sessionsSet(browser), ['access-2']);
});

test('AC1: with both sessions live nothing is set where the workspace is listed already, else the one line that lists it', async () => {
  const [listed, unlisted] = [
    await bothBrowser([makeEntered({ id: 'quill-1' })], { areLive: true }),
    await bothBrowser([IN_ACME], { areLive: true }),
  ];
  const signIns: number[] = [];
  for (const browser of [listed, unlisted]) {
    await browser.ask(`${QUILLBROOK}/api/session`);
    signIns.push(browser.set.filter((line) => !line.startsWith('vikha_last=')).length);
  }
  assert.deepEqual([signIns, sessionsSet(unlisted)], [[0, 1], ['access-1']]);
});

test('AC1: a person refused at an address keeps the session renewed on the way, so they stay signed in elsewhere', async () => {
  const browser = await accountsBrowser();
  const line = signInLine(makeAccount(DANA, '1')).replace('vikha_in_', 'vikha_on_');
  browser.keep('vikha.local', [`${line}; Domain=vikha.local`]);
  const { status } = await browser.ask(`${LUMEN}/api/session`);
  assert.deepEqual([status, sessionsSet(browser)], [403, ['access-2']]);
});

test('AC6: signing out at an address drops the sign-in whose session was renewed on the way', async () => {
  const browser = await bothBrowser([makeEntered({ id: 'quill-1' })]);
  const { status } = await browser.ask(`${QUILLBROOK}/api/sign-out`, { method: 'POST' });
  assert.deepEqual([status, browser.names('vikha.local')], [204, [`vikha_on_${OMAR}`]]);
});

test('AC6: a browser with only a lone session is offered no address, and stays signed in', async () => {
  const browser = await accountsBrowser();
  browser.keep('vikha.local', ['vikha_access=access-1; Path=/', 'vikha_refresh=refresh-1; Path=/']);
  const rows = said(await browser.ask(`${HOME}/api/workspaces`)).workspaces;
  assert.deepEqual(
    [rows.map((row) => 'url' in row), (await browser.ask(`${HOME}/api/session`)).status],
    [[false, false], 200],
  );
});

test('a sign-in for every address is no longer than a browser stores, its host name counted, the open one never forgotten', async () => {
  const many = Array.from({ length: 45 }, (_, n) =>
    makeEntered({ id: `own-${String(n)}-`.padEnd(36, '0'), name: n === 44 ? 'n'.repeat(67) : 'Studio' }),
  );
  const older = signInLine(makeAccount(DANA, '1', [IN_ACME, ...many]), 'workspace-1');
  const browser = await accountsBrowser();
  browser.keep('vikha.local', [older, openLine('workspace-1')]);
  await openAt(browser, HOME);
  const [line = ''] = browser.set.filter((one) => one.startsWith(`vikha_on_${DANA}`));
  const text = Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString();
  const kept = ['workspace-1', 'own-0-', 'own-1-'].map((id) => text.includes(`"${id}`));
  assert.deepEqual([older.length, line.length, kept], [4096, 4034, [true, false, true]]);
});

test('AC6: signing out at one address leaves that sign-in at every address', async () => {
  const browser = await hostBrowser();
  await enterAt(browser, HOME);
  const out = await browser.ask(`${QUILLBROOK}/api/sign-out`, { method: 'POST' });
  assert.deepEqual([out.status, await statusesOf(browser)], [204, [401, 401]]);
});

test('a copy at a public name answers no name under it and sends its sign-ins to none, unless its operator says all', async () => {
  const seen: unknown[] = [];
  for (const mode of ['local', 'all']) {
    const hosts = hostsOf({ ALLOWED_HOSTS: 'plan.acme.example,*.plan.acme.example', WORKSPACE_ADDRESSES: mode });
    const { browser } = await visitingAsOmar([makeMembership({ id: 'workspace-1' })], { hosts });
    const under = await browser.ask('https://acme.plan.acme.example/api/session');
    const unknown = await browser.ask('https://evil.example/api/session');
    await signInAt(browser, 'https://plan.acme.example');
    const signIns = browser.set.filter((line) => /^vikha_(?:in|on)_/u.test(line));
    const reach = signIns.map((line) => [line.slice(0, 9), /; Domain=.*/u.exec(line)?.[0] ?? '']);
    seen.push([under.status, unknown.status, reach]);
  }
  assert.deepEqual(seen, [
    [403, 403, [['vikha_in_', '']]],
    [401, 403, [['vikha_on_', '; Domain=plan.acme.example']]],
  ]);
});
