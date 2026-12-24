// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP, from Settings to the provider and back: who begins and finishes
 * it, where the browser ends, what a pass changes and what a failure leaves as it was.
 *
 * @remarks
 * Called without a socket, each browser keeping its cookies (`test/hostBrowser.ts`). The copy is on its own machine,
 * opened at `https://vikha.local`; Ola entered it by her name and owns Acme. The provider is in memory: it sends Ola's
 * own account back unless a test says who comes.
 */
import assert from 'node:assert/strict';
import type { TrialFailure } from '@vikha/domain';
import { test } from 'vitest';
import type { CameBack, ClientInUse } from '../../src/application/signInTrialPorts.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { openChangingCopy } from '../changingSignIn.ts';
import { makeEmail } from '../factories.ts';
import { enterAt, HOME, HostBrowser, said, type AnswerAt } from '../hostBrowser.ts';
import { makeCopyClient, stopTheClock } from '../ownSignIn.ts';
import { AT, makePassing } from '../signInClients.ts';

stopTheClock();

/** The page of Settings a trial is begun from and ends on. */
const PAGE = '/#/settings?tab=sign-in';

/** Ola's own Google account, of no company. */
const OLAS = makePassing({ name: 'Ola Berg', email: makeEmail('ola', 'gmail.com'), domain: null });

/** The client saved: `client-2`, for anyone's account. */
const SAVE = { clientId: 'client-2', secret: 'client-secret-2', audience: 'anyone' };

/** A copy on its own machine and Ola's browser on it. */
type Olas = Awaited<ReturnType<typeof openChangingCopy>> & { readonly browser: HostBrowser };

/** The copy using this client (none by default), entered by Ola by her name, `client-2` on trial, her account to come. */
async function openOlas(client: ClientInUse | null = null): Promise<Olas> {
  const copy = await openChangingCopy(client);
  const browser = new HostBrowser(copy.app);
  await enterAt(browser, HOME);
  await browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE });
  copy.provider.back = { account: OLAS, unvouched: null };
  copy.signs.claims = { sub: 'sub-ola', name: OLAS.name, email: OLAS.email, hd: undefined };
  return { ...copy, browser };
}

/** The trial begun in this browser from Settings: the answer, and its query at the provider. */
async function begun(browser: HostBrowser, page = PAGE): Promise<{ answer: AnswerAt; query: URLSearchParams }> {
  const answer = await browser.ask(`${HOME}/auth/trial?page=${encodeURIComponent(page)}`);
  return { answer, query: new URL(answer.to ?? HOME).searchParams };
}

/** What the cookie set last keeps, as text. */
function keptIn(browser: HostBrowser): string {
  const line = browser.set.at(-1) ?? '';
  return Buffer.from(line.slice(line.indexOf('=') + 1, line.indexOf(';')), 'base64url').toString();
}

/** The address the provider sends the browser to with this answer: the one the trial began at. */
function backWith(query: URLSearchParams, came: Readonly<Record<string, string>> = { code: 'code-1' }): string {
  const answered = new URLSearchParams({ ...came, state: query.get('state') ?? '' });
  return `${HOME}/auth/back?${answered.toString()}`;
}

/** The trial begun and answered in this browser: where it ends. */
async function tried(browser: HostBrowser, came?: Readonly<Record<string, string>>): Promise<AnswerAt> {
  const { query } = await begun(browser);
  return browser.ask(backWith(query, came));
}

/** These fields of how the sign-in stands, as this browser reads it. */
async function standing(browser: HostBrowser, ...names: readonly string[]): Promise<unknown[]> {
  const { body } = await browser.ask(`${HOME}/api/copy/sign-in`);
  const read = new Map<string, unknown>(Object.entries(body ?? {}));
  return names.map((name) => read.get(name));
}

test('a trial goes to the provider with the client on trial, the proof kept in the browser and the secret nowhere', async () => {
  const { browser, own } = await openOlas(makeCopyClient());
  const { answer, query } = await begun(browser);
  assert.deepEqual(
    [answer.status, query.get('client_id'), own.inUse()?.id, keptIn(browser).includes('"trial"')],
    [302, 'client-2', 'client-1', true],
  );
  assert.equal(`${answer.to ?? ''} ${keptIn(browser)}`.includes('client-secret'), false);
});

test('a trial that passes turns the sign-in on from the next request, says who passed, and begins no session', async () => {
  const { browser, sessions, trials } = await openOlas();
  const before = await browser.ask(`${HOME}/auth/start/google`);
  const ended = await tried(browser);
  const started = await browser.ask(`${HOME}/auth/start/google`);
  const passed = { name: OLAS.name, email: OLAS.email, domain: null, at: AT };
  assert.deepEqual([before.status, ended.status, ended.to, started.status], [404, 302, PAGE, 302]);
  assert.deepEqual(
    [await standing(browser, 'state', 'tested', 'failure'), trials.trial, sessions.begun],
    [['on', passed, null], null, 0],
  );
});

test('the provider answers at the registered address, which sends the answer on to where the trial began', async () => {
  const { browser } = await openOlas();
  const { query } = await begun(browser);
  const registered = backWith(query).replace(HOME, 'http://127.0.0.1:63300');
  const sentOn = await browser.ask(registered);
  const states = [await standing(browser, 'state')];
  const ended = await browser.ask(sentOn.to ?? '');
  assert.deepEqual([sentOn.to, ended.to], [backWith(query), PAGE]);
  assert.deepEqual([...states, await standing(browser, 'state')], [['saved'], ['on']]);
});

test('the account that passed comes into the same workspace as its owner, and the name still does', async () => {
  const { browser, app, memory } = await openOlas();
  await tried(browser);
  const other = new HostBrowser(app);
  const start = await other.ask(`${HOME}/auth/start/google`);
  const came = await other.ask(backWith(new URL(start.to ?? HOME).searchParams));
  const sessions = await Promise.all([other, browser].map((one) => one.ask(`${HOME}/api/session`)));
  const roles = await Promise.all([other, browser].map((one) => one.ask(`${HOME}/api/copy/sign-in`)));
  assert.deepEqual([came.to, memory.store.beside.length], ['/', 0]);
  assert.deepEqual(
    sessions.map((session) => said(session).person?.name),
    [OLAS.name, 'Ola'],
  );
  assert.deepEqual(
    roles.map(({ status }) => status),
    [200, 200],
  );
});

test('a pass is one line in the history of the workspace it began from, with the owner’s account kept there', async () => {
  const { browser, memory } = await openOlas();
  const lines = memory.store.log.length;
  await tried(browser);
  const { owner, ownerAccount } = memory.store.kept?.settings ?? {};
  assert.deepEqual(memory.store.log.slice(lines), [
    { by: nameEmail('Ola'), comment: '', summary: 'Google sign-in: switched on' },
  ]);
  assert.deepEqual([owner, ownerAccount], [nameEmail('Ola'), OLAS.email]);
});

test('the client removed later leaves the owner’s account where it is', async () => {
  const { browser, memory } = await openOlas();
  await tried(browser);
  await browser.ask(`${HOME}/api/copy/sign-in`, { method: 'DELETE' });
  assert.deepEqual(
    [await standing(browser, 'state'), memory.store.kept?.settings.ownerAccount],
    [['none'], OLAS.email],
  );
});

test('the workspace’s settings as read, and its export, name the owner’s account no more than the owner', async () => {
  const { browser } = await openOlas();
  await tried(browser);
  const read = await Promise.all(['workspace', 'export'].map((what) => browser.ask(`${HOME}/api/${what}`)));
  const texts = read.map(({ status, body }) => [status, JSON.stringify(body)] as const);
  const named = texts.map(([status, text]) => [status, text.includes(OLAS.email), text.includes(nameEmail('Ola'))]);
  assert.deepEqual(named, [
    [200, false, false],
    [200, false, false],
  ]);
});

test('an account the team names already becomes the owner’s account all the same, and comes in as the owner', async () => {
  const { browser, app, memory, provider, signs } = await openOlas();
  const account = makePassing();
  provider.back = { account, unvouched: null };
  signs.claims = { sub: 'sub-dana', name: account.name, email: account.email, hd: account.domain ?? undefined };
  await tried(browser);
  const other = new HostBrowser(app);
  const start = await other.ask(`${HOME}/auth/start/google`);
  await other.ask(backWith(new URL(start.to ?? HOME).searchParams));
  const asked = await other.ask(`${HOME}/api/copy/sign-in`);
  const { owner, ownerAccount } = memory.store.kept?.settings ?? {};
  assert.deepEqual([owner, ownerAccount, asked.status], [nameEmail('Ola'), account.email, 200]);
  assert.equal(memory.store.log.at(-1)?.summary, 'Google sign-in: switched on');
});

/** What the provider does in each trial that fails: who comes back or how it fails there, and what the browser brings. */
const FAILURES: readonly [string, CameBack | TrialFailure, Readonly<Record<string, string>>, TrialFailure][] = [
  [
    'cancelled there',
    { account: OLAS, unvouched: null },
    { error: 'access_denied' },
    { kind: 'cancelled', reason: '' },
  ],
  [
    'with a wrong secret',
    { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' },
    { code: 'code-1' },
    { kind: 'wrongSecret', reason: 'The provided client secret is invalid.' },
  ],
  [
    'by an account nobody vouches for',
    { account: OLAS, unvouched: 'Nobody vouches for it' },
    { code: 'code-1' },
    { kind: 'unaccepted', reason: 'Nobody vouches for it' },
  ],
  [
    'with an error of the provider',
    { account: OLAS, unvouched: null },
    { error: 'server_error', error_description: 'Try again later' },
    { kind: 'failed', reason: 'Try again later' },
  ],
];

for (const [how, back, came, failure] of FAILURES) {
  test(`a trial ${how} ends on its page with nothing added, says why there, and leaves the sign-in as it was`, async () => {
    const { browser, provider, own, sessions, memory } = await openOlas(makeCopyClient());
    provider.back = back;
    sessions.accounts.set(makeEmail(), 'sub-dana');
    const [held, lines] = [own.identities(), memory.store.log.length];
    const ended = await tried(browser, came);
    assert.deepEqual([ended.status, ended.to], [302, PAGE]);
    assert.deepEqual(await standing(browser, 'state', 'clientId', 'failure', 'inUse'), [
      ...['failed', 'client-2', failure],
      { clientId: 'client-1', audience: 'company' },
    ]);
    assert.deepEqual([own.identities() === held, memory.store.log.length - lines], [true, 0]);
    assert.equal(memory.store.kept?.settings.ownerAccount, undefined);
  });
}

test('a trial ends on the start when it names a page of another site, or none a sign-in may end on', async () => {
  const { browser } = await openOlas();
  const ends = [];
  const kept = [];
  for (const page of ['https://evil.example/', '/api/plan', '//evil.example/#/settings']) {
    const { query } = await begun(browser, page);
    kept.push(keptIn(browser).includes('"page"'));
    ends.push((await browser.ask(backWith(query, { error: 'access_denied' }))).to);
  }
  assert.deepEqual(
    [ends, kept],
    [
      ['/', '/', '/'],
      [false, false, false],
    ],
  );
});

/** What came of an answer that is nobody's: the trial still on, untouched, the client in use as it was. */
async function assertUntouched({ browser, provider, own }: Olas): Promise<void> {
  assert.deepEqual(
    [await standing(browser, 'state', 'failure'), provider.exchanged, own.inUse()?.id],
    [['saved', null], [], 'client-1'],
  );
}

test('an answer brought by a browser that did not begin the trial, one entered by the same name too, changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  const other = new HostBrowser(olas.app);
  await enterAt(other, HOME);
  const ended = await other.ask(backWith(query));
  assert.equal(ended.to, '/?signIn=The%20sign-in%20expired%3B%20start%20it%20again');
  await assertUntouched(olas);
});

test('an answer to another sign-in than the browser’s trial, or to none, changes nothing and ends on its page', async () => {
  const olas = await openOlas(makeCopyClient());
  const first = await begun(olas.browser);
  await begun(olas.browser);
  const other = await olas.browser.ask(backWith(first.query));
  await begun(olas.browser);
  const none = await olas.browser.ask(`${HOME}/auth/back?code=code-1&state=made-up`);
  assert.deepEqual([other.to, none.to], [PAGE, PAGE]);
  await assertUntouched(olas);
});

test('a trial is finished only by the person who began it: another one entered since in the same browser is not', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  const omars = new HostBrowser(olas.app);
  await enterAt(omars, HOME, 'Omar');
  omars.keep('vikha.local', olas.browser.set.slice(-1));
  assert.equal((await omars.ask(backWith(query))).to, PAGE);
  await assertUntouched(olas);
});

test('an answer that comes once its client was dropped, or saved again, changes nothing', async () => {
  const olas = await openOlas(makeCopyClient());
  const { query } = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in`, { method: 'PUT', body: SAVE });
  const replaced = await olas.browser.ask(backWith(query));
  await assertUntouched(olas);
  const again = await begun(olas.browser);
  await olas.browser.ask(`${HOME}/api/copy/sign-in/trial`, { method: 'DELETE' });
  const dropped = await olas.browser.ask(backWith(again.query));
  assert.deepEqual([replaced.to, dropped.to, await standing(olas.browser, 'state')], [PAGE, PAGE, ['on']]);
});

test('nothing on trial, or a client whose secret does not open, begins no trial', async () => {
  const { browser, trials } = await openOlas();
  if (trials.trial !== null) trials.trial = { ...trials.trial, secret: () => null };
  const closed = await browser.ask(`${HOME}/auth/trial`);
  await trials.drop();
  const none = await browser.ask(`${HOME}/auth/trial`);
  const refused = { error: 'There is no client to try: save its id and its secret first' };
  assert.deepEqual([closed.status, closed.body, none.status, none.body], [409, refused, 409, refused]);
});
