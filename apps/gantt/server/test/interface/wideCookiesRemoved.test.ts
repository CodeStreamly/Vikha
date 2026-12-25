// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-ins kept for every name under a copy's own, at a copy that gives no names under it: each is removed with
 * the answer and an account's session ended, at most eight with one answer; anywhere else they stay as they are.
 *
 * @remarks
 * The sign-in server is in memory (`test/signingIn.ts`); every account's session is live unless a test says it ran out.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import type { Services } from '../../src/interface/services.ts';
import { signInLine } from '../../src/interface/signInCookies.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { HOME, hostBrowser, type HostBrowser } from '../hostBrowser.ts';
import { KeptReports } from '../serving.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { makeEntered, makeKeptSignIn, makeMembership } from '../switching.ts';
import { signInAt, visitingAsOmar } from '../visiting.ts';

/** The slot every sign-in here is kept in, told apart by the second it was made at. */
const DIGITS = '0123456789abcdef0123';

/** Two names a copy lists, one under the other, with no pattern; and the lower one's address. */
const [NESTED, OLD] = [['vikha.local', 'old.vikha.local'], 'https://old.vikha.local'];

/** An account's sign-in made at this second, with the session of that number. */
function makeAccount(at: number): KeptSignIn {
  const session = makeSession({ access: `access-${String(at)}`, refresh: `refresh-${String(at)}` });
  const way = { kind: 'account', session, email: makeEmail() } as const;
  return makeKeptSignIn({ slot: `a${DIGITS}`, at, way, entered: [makeEntered({ id: 'workspace-1' })] });
}

/** Accounts' sign-ins made at the seconds from one to another. */
function makeAccounts(from: number, to: number): KeptSignIn[] {
  return Array.from({ length: to - from + 1 }, (_, place) => makeAccount(from + place));
}

/** The line that kept this sign-in for every name under this one, `vikha.local` when none is said. */
function wideLine(signIn: KeptSignIn, base = 'vikha.local'): string {
  return `${signInLine(signIn).replace('vikha_in_', 'vikha_on_')}; Domain=${base}`;
}

/** The names of the wide cookies of the sign-ins made at these seconds. */
function wideNames(...seconds: readonly number[]): string[] {
  return seconds.map((at) => `vikha_on_a${DIGITS}_${String(at)}`);
}

/** The names of the cookies the browser was sent, in order. */
function namesSet(browser: HostBrowser): string[] {
  return browser.set.map((line) => line.slice(0, line.indexOf('=')));
}

/** What a copy differs in: the hosts it answers (`vikha.local` alone by default), its services. */
interface CopyWith {
  readonly hosts?: readonly string[];
  readonly over?: Partial<Services>;
}

/** A browser that keeps these cookies of `vikha.local`, on a copy with sign-in over a server where each session lives. */
async function browserKeeping(
  lines: readonly string[],
  { hosts = ['vikha.local'], over = {} }: CopyWith = {},
): Promise<{ readonly browser: HostBrowser; readonly identities: MemoryIdentities }> {
  const identities = new MemoryIdentities();
  for (let at = 1; at <= 20; at += 1) identities.live.set(`access-${String(at)}`, makeSignedIn());
  const signIn = new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
  const others = { [makeEmail()]: [makeMembership({ id: 'workspace-1' })] };
  const browser = await hostBrowser({ signIn, ...over }, { hosts, others });
  browser.keep('vikha.local', lines);
  return { browser, identities };
}

test('a sign-in kept for every name is not read, is removed for all of them and its session ended, at any port', async () => {
  const seen: unknown[] = [];
  for (const origin of [HOME, `${HOME}:8443`]) {
    const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))]);
    const { status } = await browser.ask(`${origin}/api/session`);
    seen.push([status, browser.set, identities.ended, browser.names('acme.vikha.local')]);
  }
  const removed = `vikha_on_a${DIGITS}_1=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Domain=vikha.local`;
  const expected = [401, [removed], ['access-1'], []];
  assert.deepEqual(seen, [expected, expected]);
});

test('one whose access ran out is renewed to end, so nothing renews it after', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))]);
  identities.live.clear();
  await browser.ask(`${HOME}/health`);
  assert.deepEqual([identities.ended, [...identities.live.keys()], identities.renewals.size], [['access-2'], [], 0]);
});

test('a name entered is only removed, with nothing asked of the sign-in server', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeKeptSignIn({ slot: `n${DIGITS}` }))]);
  await browser.ask(`${HOME}/api/session`);
  assert.deepEqual(
    [namesSet(browser), browser.names('vikha.local'), identities.checked, identities.ended],
    [[`vikha_on_n${DIGITS}`], [], [], []],
  );
});

test('with no such cookie, or one that keeps no sign-in, nothing is set and nothing ended', async () => {
  const [named, other] = [`${wideNames(1).join('')}=none; Path=/; Domain=vikha.local`, 'vikha_on_=1; Path=/'];
  const { browser, identities } = await browserKeeping([named, other]);
  const { browser: bare } = await browserKeeping([]);
  for (const one of [browser, bare]) await one.ask(`${HOME}/api/session`);
  assert.deepEqual([browser.set, bare.set, identities.ended], [[], [], []]);
});

test('no more than eight are removed and ended with one answer, and the rest with the next', async () => {
  const { browser, identities } = await browserKeeping(makeAccounts(1, 10).map((one) => wideLine(one)));
  const left: string[][] = [];
  for (let asked = 0; asked < 3; asked += 1) {
    await browser.ask(`${HOME}/api/session`);
    left.push(browser.names('vikha.local'));
  }
  assert.deepEqual([left, namesSet(browser)], [[wideNames(9, 10), [], []], wideNames(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)]);
  assert.equal(identities.ended.length, 10);
});

test('the eight that leave with one answer count the host’s own that a later one took the place of', async () => {
  const own = makeAccounts(1, 4).map((one) => signInLine(one));
  const wide = makeAccounts(12, 18).map((one) => wideLine(one));
  const { browser, identities } = await browserKeeping([...own, ...wide]);
  await browser.ask(`${HOME}/health`);
  const first = [...identities.ended];
  await browser.ask(`${HOME}/health`);
  const numbers = (ended: readonly string[]): number[] => ended.map((access) => Number(access.slice(7)));
  assert.deepEqual(
    [numbers(first), numbers(identities.ended.slice(first.length))],
    [
      [1, 2, 3, 12, 13, 14, 15, 16],
      [17, 18],
    ],
  );
});

test('where signing out drops one more than eight of the host’s own, those of every name wait for the next answer', async () => {
  const own = makeAccounts(1, 12).map((one) => signInLine(one));
  const { browser } = await browserKeeping([...own, ...makeAccounts(13, 15).map((one) => wideLine(one))]);
  const { status } = await browser.ask(`${HOME}/api/sign-out`, { method: 'POST' });
  const dropped = browser.set.filter((line) => line.startsWith('vikha_in_') && line.includes('Max-Age=0')).length;
  assert.deepEqual([status, dropped, browser.names('acme.vikha.local')], [204, 9, wideNames(13, 14, 15)]);
});

test('a sign-in the answer keeps, and another cookie it drops, are not counted among the eight', async () => {
  const { browser } = await browserKeeping([]);
  await browser.ask(`${HOME}/auth/start/google`);
  browser.keep(
    'vikha.local',
    makeAccounts(1, 8).map((one) => wideLine(one)),
  );
  await browser.ask(`${HOME}/auth/back?code=code-1&state=secret-1`);
  const names = browser.names('vikha.local').map((name) => name.slice(0, 10));
  const verifiers = browser.set.filter((line) => line.startsWith('vikha_verifier=;')).length;
  assert.deepEqual([names, verifiers], [['vikha_in_a', 'vikha_work'], 1]);
});

test('the host’s own sign-in beside it stays, and its person stays signed in', async () => {
  const { browser, identities } = await browserKeeping([signInLine(makeAccount(2)), wideLine(makeAccount(1))]);
  const asked: number[] = [];
  for (let time = 0; time < 2; time += 1) asked.push((await browser.ask(`${HOME}/api/session`)).status);
  assert.deepEqual(
    [asked, identities.ended, browser.names('vikha.local').filter((name) => name !== 'vikha_workspace')],
    [[200, 200], ['access-1'], [`vikha_in_a${DIGITS}_2`]],
  );
});

test('a session the server fails to end is reported, and the sign-in is removed all the same', async () => {
  const [reporter, failure] = [new KeptReports(), new Error('The sign-in server is away')];
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))], { over: { reporter } });
  identities.end = () => Promise.reject(failure);
  const { status } = await browser.ask(`${HOME}/health`);
  const told = reporter.reports.map(([error, { path }]) => [error, path]);
  assert.deepEqual([status, told, browser.names('vikha.local')], [200, [[failure, '/health']], []]);
});

test('an answer that is an error removes it and ends its session too', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))]);
  identities.ways = () => {
    throw new Error('The ways are not known');
  };
  const { status } = await browser.ask(`${HOME}/api/session`);
  assert.deepEqual([status, browser.names('vikha.local'), identities.ended], [500, [], ['access-1']]);
});

test('at a listed name under another one it is removed for both, its session ended once, and nothing asked after', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))], { hosts: NESTED });
  await browser.ask(`${OLD}/health`);
  const [set, checked] = [[...browser.set], [...identities.checked]];
  await browser.ask(`${OLD}/health`);
  const removed = `vikha_on_a${DIGITS}_1=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Domain=`;
  assert.deepEqual(
    [set, checked, identities.ended],
    [[`${removed}vikha.local`, `${removed}old.vikha.local`], ['access-1'], ['access-1']],
  );
  assert.deepEqual([browser.set, identities.checked], [set, checked]);
});

test('of two cookies with one name each session is ended, and one that keeps no sign-in hides none', async () => {
  const lower = wideLine({ ...makeAccount(1), way: makeAccount(2).way }, 'old.vikha.local');
  const seen: unknown[] = [];
  for (const upper of [wideLine(makeAccount(1)), `${wideNames(1).join('')}=none; Path=/; Domain=vikha.local`]) {
    const { browser, identities } = await browserKeeping([upper, lower], { hosts: NESTED });
    await browser.ask(`${OLD}/health`);
    seen.push([identities.ended, browser.set.length, browser.names('old.vikha.local')]);
  }
  assert.deepEqual(seen, [
    [['access-1', 'access-2'], 2, []],
    [['access-2'], 2, []],
  ]);
});

test('a name whose cookies are more than the eight leave room for stays until the last of its sessions is ended', async () => {
  const upper = makeAccounts(1, 6).map((one) => wideLine(one));
  const lower = makeAccounts(2, 6).map((one) =>
    wideLine({ ...one, way: makeAccount(one.at + 10).way }, 'old.vikha.local'),
  );
  const { browser, identities } = await browserKeeping([...upper, ...lower], { hosts: NESTED });
  await browser.ask(`${OLD}/health`);
  const [first, stay] = [[...identities.ended], browser.names('old.vikha.local')];
  await browser.ask(`${OLD}/health`);
  const numbers = (ended: readonly string[]): number[] => ended.map((access) => Number(access.slice(7)));
  assert.deepEqual(
    [numbers(first), stay, numbers(identities.ended.slice(8)), browser.names('old.vikha.local')],
    [[1, 2, 12, 3, 13, 4, 14, 5], wideNames(5, 6, 5, 6), [15, 6, 16], []],
  );
});

test('on a copy with no sign-in it is only removed', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))], { over: { signIn: null } });
  await browser.ask(`${HOME}/health`);
  assert.deepEqual([namesSet(browser), identities.checked], [wideNames(1), []]);
});

test('while the copy gives names under its own, nothing is removed or ended there, at a name under it or a foreign one', async () => {
  const hosts = ['vikha.local', '*.vikha.local', 'old.vikha.local', 'a.b.vikha.local'];
  const asked = ['vikha.local', 'acme.vikha.local', 'old.vikha.local', 'a.b.vikha.local', 'c.d.vikha.local'];
  const seen: unknown[] = [];
  for (const host of asked) {
    const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))], { hosts });
    const { status } = await browser.ask(`https://${host}/health`);
    seen.push([host, status, browser.set, identities.ended]);
  }
  assert.deepEqual(
    seen,
    asked.map((host) => [host, host === 'c.d.vikha.local' ? 403 : 200, [], []]),
  );
});

test('a host name that is not the copy’s is refused, with nothing removed or ended', async () => {
  const { browser, identities } = await browserKeeping([wideLine(makeAccount(1))]);
  const { status } = await browser.ask('https://acme.vikha.local/health');
  assert.deepEqual([status, browser.set, identities.ended], [403, [], []]);
});

test('once the copy gives names again, a browser it was removed from signs in for every name as before', async () => {
  const memberships = [makeMembership({ id: 'workspace-1' })];
  const kept = [wideLine(makeAccount(1))];
  const { browser: without } = await browserKeeping(kept);
  await without.ask(`${HOME}/api/session`);
  const { browser } = await visitingAsOmar(memberships);
  browser.keep('vikha.local', [...kept, ...without.set]);
  const before = browser.names('acme.vikha.local');
  await signInAt(browser, HOME);
  const names = browser.names('acme.vikha.local').map((name) => name.slice(0, 10));
  const { status } = await browser.ask('https://acme.vikha.local/api/session');
  assert.deepEqual([before, names, status], [[], ['vikha_on_a'], 200]);
});
