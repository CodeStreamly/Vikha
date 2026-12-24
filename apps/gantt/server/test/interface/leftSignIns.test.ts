// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A session that leaves the browser when another sign-in enters is ended at the sign-in server too: the one an
 * account signed in with before, and the one of an account left with no workspace; a sign-in that fails ends none.
 *
 * @remarks
 * Called without a socket, as the router answers. The sign-in server is in memory (`test/signingIn.ts`): Dana signs in
 * with `access-1`; the browser kept her account's `access-0` before, live or run out. She enters Acme (`workspace-1`),
 * the one workspace of Ola's too, so a sign-in opens it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SignInService } from '../../src/application/signIn.ts';
import type { KeptSignIn } from '../../src/application/switcher.ts';
import type { Membership } from '../../src/application/workspacePorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { Services } from '../../src/interface/services.ts';
import { slotFor } from '../../src/interface/signIns.ts';
import { CountingSecrets } from '../access.ts';
import { openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { KeptReports } from '../serving.ts';
import { makeSession, makeSignedIn, MemoryIdentities } from '../signingIn.ts';
import { browserOn } from '../switcherApp.ts';
import { keptCookie, makeEntered, makeKeptSignIn, makeMembership, type Answer, type Browser } from '../switching.ts';

/** An account's sign-in kept with this session, Acme entered with it: Dana's own by default. */
function makeAccount(over: Partial<KeptSignIn> = {}, session = makeSession({ access: 'access-0' })): KeptSignIn {
  const way = { kind: 'account', session, email: makeEmail() } as const;
  const entered = [makeEntered({ id: 'workspace-1' })];
  return makeKeptSignIn({ slot: slotFor('account', 'person-1'), way, entered, ...over });
}

/** What the copy differs in, and the workspaces Dana is in (Acme alone by default). */
interface CopyWith {
  readonly over?: Partial<Services>;
  readonly danaIn?: readonly Membership[];
}

/** A browser on a copy with sign-in over these identities that keeps these sign-ins, and what the copy reported. */
async function browserKeeping(
  identities: MemoryIdentities,
  kept: readonly KeptSignIn[],
  { over = {}, danaIn = [makeMembership({ id: 'workspace-1' })] }: CopyWith = {},
): Promise<{ readonly browser: Browser; readonly reports: KeptReports }> {
  const reports = new KeptReports();
  const signIn = new SignInService(identities, new CountingSecrets(), (await openKeptCopy()).door);
  const cookies = Object.fromEntries(kept.map((one) => keptCookie(one)));
  const others = { [nameEmail('Ola')]: [makeMembership({ id: 'workspace-1' })], [makeEmail()]: danaIn };
  return { browser: await browserOn({ signIn, reporter: reports, ...over }, cookies, { others }), reports };
}

/** Dana signs in with this code: where she is sent is the page either way; her answer. */
async function signIn(browser: Browser, code = 'code-1'): Promise<Answer> {
  await browser({ path: '/auth/start/google' });
  return browser({ path: `/auth/back?code=${code}` });
}

/** The sign-in server where `access-0` is Dana's live session. */
function makeLive(): MemoryIdentities {
  const identities = new MemoryIdentities();
  identities.live.set('access-0', makeSignedIn());
  return identities;
}

/** The cookie Dana's account was kept in, from before a sign-in's second was told. */
const DANA = 'vikha_in_a7fd12a9bcb204ffd22cd';

/** The cookie Ola's name is kept in, entered at the stopped clock's second. */
const OLA = 'vikha_in_n914029106ccb977bde0e_1800000000';

/** What signing in again sets: the account's cookie before dropped, its cookie now, the workspace opened, the begun sign-in dropped. */
const SIGNED_IN = [DANA, `${DANA}_1800000000`, 'vikha_workspace', 'vikha_verifier'];

test('signing in again with an account ends the session it had, and the one just made opens the copy', async () => {
  const identities = makeLive();
  const { browser } = await browserKeeping(identities, [makeAccount()]);
  const answer = await signIn(browser);
  const [status] = await browser({ path: '/api/session' });
  assert.deepEqual([answer, identities.ended, status], [[302, null, SIGNED_IN], ['access-0'], 200]);
});

test('#388: signing in again to choose a workspace ends the session it had and drops its cookie, and opens none', async () => {
  const identities = makeLive();
  const danaIn = ['workspace-1', 'quill-1'].map((id) => makeMembership({ id }));
  const { browser } = await browserKeeping(identities, [makeAccount()], { danaIn });
  const opensNone = SIGNED_IN.filter((name) => name !== 'vikha_workspace');
  assert.deepEqual([await signIn(browser), identities.ended], [[302, null, opensNone], ['access-0']]);
});

test('a session replaced after its access token ran out is renewed to be ended, so its refresh token works no more', async () => {
  const identities = new MemoryIdentities();
  const { browser } = await browserKeeping(identities, [makeAccount()]);
  await signIn(browser);
  assert.deepEqual([identities.ended, [...identities.live.keys()]], [['access-2'], ['access-1']]);
});

test('a session the server knows no more is replaced with nothing to end and nothing to report', async () => {
  const identities = new MemoryIdentities();
  const gone = makeSession({ access: 'access-0', refresh: 'refresh-0' });
  const { browser, reports } = await browserKeeping(identities, [makeAccount({}, gone)]);
  const [status] = await signIn(browser);
  assert.deepEqual([status, identities.ended, reports.reports], [302, [], []]);
});

test('a session the server fails to end is reported, and the new sign-in is kept all the same', async () => {
  const [identities, failure] = [makeLive(), new Error('The sign-in server is away')];
  identities.end = () => Promise.reject(failure);
  const { browser, reports } = await browserKeeping(identities, [makeAccount()]);
  const answer = await signIn(browser);
  const [status] = await browser({ path: '/api/session' });
  const told = reports.reports.map(([error, { method, path }]) => [error, method, path]);
  assert.deepEqual([answer, status, told], [[302, null, SIGNED_IN], 200, [[failure, 'GET', '/auth/back']]]);
});

test('a sign-in that fails ends nothing: the browser goes on with the session it has', async () => {
  const identities = makeLive();
  const { browser } = await browserKeeping(identities, [makeAccount()]);
  const [, , set] = await signIn(browser, 'code-9');
  const [status] = await browser({ path: '/api/session' });
  assert.deepEqual([set, identities.ended, status], [['vikha_verifier'], [], 200]);
});

test('two sign-ins with one account at the same moment end the session before them, never each other’s', async () => {
  const identities = makeLive();
  const { browser } = await browserKeeping(identities, [makeAccount()]);
  await browser({ path: '/auth/start/google' });
  const back = { path: '/auth/back?code=code-1' };
  await Promise.all([browser(back), browser(back)]);
  const [status] = await browser({ path: '/api/session' });
  assert.deepEqual([[...new Set(identities.ended)], status], [['access-0'], 200]);
});

test('another account that keeps a workspace of its own keeps its session', async () => {
  const identities = makeLive();
  const omar = makeAccount({
    slot: slotFor('account', 'person-9'),
    entered: [makeEntered({ id: 'workspace-1' }), makeEntered({ id: 'quill-1' })],
  });
  const { browser } = await browserKeeping(identities, [omar]);
  await signIn(browser);
  assert.deepEqual([identities.ended, identities.live.has('access-0')], [[], true]);
});

test('an account left with no workspace, since a name entered its only one, leaves the browser and is ended', async () => {
  const identities = makeLive();
  const { browser } = await browserKeeping(identities, [makeAccount()]);
  const [status, , set] = await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual([status, set, identities.ended], [200, [OLA, DANA, 'vikha_workspace'], ['access-0']]);
});

test('a name entered again in the same second is kept in the same cookie, with no session to end', async () => {
  const identities = makeLive();
  const { browser, reports } = await browserKeeping(identities, []);
  const ola = { method: 'POST', path: '/api/who', body: { name: 'Ola' } } as const;
  await browser(ola);
  const [status, , set] = await browser(ola);
  assert.deepEqual([status, set, identities.ended, reports.reports], [200, [OLA, 'vikha_workspace'], [], []]);
});

test('on a copy whose sign-in was taken away, an account left with no workspace only leaves the browser', async () => {
  const { browser, reports } = await browserKeeping(makeLive(), [makeAccount()], { over: { signIn: null } });
  const [status, , set] = await browser({ method: 'POST', path: '/api/who', body: { name: 'Ola' } });
  assert.deepEqual([status, set, reports.reports], [200, [OLA, DANA, 'vikha_workspace'], []]);
});
